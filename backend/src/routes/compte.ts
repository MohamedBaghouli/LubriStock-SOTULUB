import { Router, type Request } from 'express';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { autoriser } from '../middleware/auth';
import { h, ErreurMetier } from '../middleware/errors';

export const compteRoutes = Router();
const publicCompte = { id: true, nom: true, email: true, role: true, changement_mdp_requis: true, photo: true } as const;
const secret = z.string().min(10).max(72).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Mot de passe limité à 72 octets.');
// Lock and recheck the session inside the write transaction, including concurrent resets.
async function verrouiller(tx: Parameters<Parameters<typeof operation>[1]>[0], req: Request, id = req.user.id) {
  await tx.$queryRaw`SELECT id FROM "Utilisateur" WHERE id IN (${req.user.id}, ${id}) ORDER BY id FOR UPDATE`;
  const auteur = await tx.utilisateur.findUniqueOrThrow({ where: { id: req.user.id } });
  if (!auteur.actif || auteur.session_version !== req.authVersion) throw new ErreurMetier('Session révoquée', 401);
  return auteur;
}
compteRoutes.get('/compte', h(async (req, res) => {
  res.json(await prisma.utilisateur.findUniqueOrThrow({ where: { id: req.user.id }, select: publicCompte }));
}));
// Le navigateur fournit une miniature PNG carrée. Ne conserver que les pixels réencodés.
async function photoProfil(source: string) {
  try {
    if (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(source)) throw new Error();
    const image = Buffer.from(source.slice('data:image/png;base64,'.length), 'base64');
    const { data, info } = await sharp(image, { limitInputPixels: 160 * 160 })
      .webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
    if (info.width !== 160 || info.height !== 160) throw new Error();
    return 'data:image/webp;base64,' + data.toString('base64');
  } catch {
    throw new ErreurMetier('Photo de profil invalide.');
  }
}
compteRoutes.patch('/compte', h(async (req, res) => {
  const d = z.object({
    nom: z.string().trim().min(2).max(100), email: z.string().trim().email(),
    mot_de_passe_actuel: z.string().optional(), photo: z.string().max(160000).nullable().optional(),
  }).strict().parse(req.body);
  const photo = d.photo == null ? d.photo : await photoProfil(d.photo);
  const compte = await operation(req.user.id, async tx => {
    const actuel = await verrouiller(tx, req);
    const email = d.email.toLowerCase();
    if (email !== actuel.email && !(await bcrypt.compare(d.mot_de_passe_actuel ?? '', actuel.mot_de_passe_hash)))
      throw new ErreurMetier('Mot de passe actuel incorrect.');
    return tx.utilisateur.update({ where: { id: actuel.id }, data: { nom: d.nom, email, photo }, select: publicCompte });
  });
  res.json(compte);
}));
compteRoutes.post('/compte/mot-de-passe', h(async (req, res) => {
  const d = z.object({ mot_de_passe_actuel: z.string().min(1), nouveau_mot_de_passe: secret, confirmation: z.string() }).strict().parse(req.body);
  if (d.nouveau_mot_de_passe !== d.confirmation) throw new ErreurMetier('Les mots de passe ne correspondent pas.');
  await operation(req.user.id, async tx => {
    const actuel = await verrouiller(tx, req);
    if (!(await bcrypt.compare(d.mot_de_passe_actuel, actuel.mot_de_passe_hash))) throw new ErreurMetier('Mot de passe actuel incorrect.');
    if (await bcrypt.compare(d.nouveau_mot_de_passe, actuel.mot_de_passe_hash)) throw new ErreurMetier('Choisissez un mot de passe différent.');
    const hash = await bcrypt.hash(d.nouveau_mot_de_passe, 12);
    await tx.utilisateur.update({ where: { id: actuel.id }, data: { mot_de_passe_hash: hash, changement_mdp_requis: false, session_version: { increment: 1 } } });
    await tx.journal.create({ data: { acteur_id: actuel.id, acteur: actuel.nom, role: actuel.role, domaine: 'Utilisateur', action: 'Mot de passe modifié', cible_id: actuel.id, cible: actuel.nom } });
  });
  res.json({ message: 'Mot de passe modifié. Veuillez vous reconnecter.' });
}));
compteRoutes.post('/utilisateurs/:id/reinitialiser-mot-de-passe', autoriser('ADMIN'), h(async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  if (id === req.user.id) throw new ErreurMetier('Utilisez Mon profil pour modifier votre mot de passe.');
  const d = z.object({ mot_de_passe: secret, confirmation: z.string() }).strict().parse(req.body);
  if (d.mot_de_passe !== d.confirmation) throw new ErreurMetier('Les mots de passe ne correspondent pas.');
  await operation(req.user.id, async tx => {
    const auteur = await verrouiller(tx, req, id);
    if (auteur.role !== 'ADMIN') throw new ErreurMetier('Accès révoqué', 403);
    const cible = await tx.utilisateur.findUnique({ where: { id } });
    if (!cible) throw new ErreurMetier('Compte introuvable', 404);
    if (await bcrypt.compare(d.mot_de_passe, cible.mot_de_passe_hash)) throw new ErreurMetier('Choisissez un mot de passe différent.');
    await tx.utilisateur.update({ where: { id }, data: { mot_de_passe_hash: await bcrypt.hash(d.mot_de_passe, 12), changement_mdp_requis: true, session_version: { increment: 1 } } });
    await tx.journal.create({ data: { acteur_id: auteur.id, acteur: auteur.nom, role: auteur.role, domaine: 'Utilisateur', action: 'Mot de passe réinitialisé', cible_id: id, cible: cible.nom } });
  });
  res.json({ message: 'Mot de passe temporaire enregistré. Transmettez-le à cet utilisateur.' });
}));
