import { Prisma, type Role } from '@prisma/client';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { config } from '../config';
import { h, ErreurMetier } from '../middleware/errors';
import { authentifier, autoriser } from '../middleware/auth';

export const authRoutes = Router();

function connexion(action: string, compte?: { id: number; nom: string; role: Role } | null) {
  return prisma.journal.create({
    data: {
      domaine: 'Connexion',
      action,
      acteur_id: compte?.id,
      acteur: compte?.nom ?? 'Compte inconnu',
      role: compte?.role,
      cible: 'LubriStock',
    },
  });
}

// Simple in-memory brute force protection (single API instance).
const echecs = new Map<string, { n: number; jusqua: number }>();

authRoutes.post(
  '/auth/login',
  h(async (req, res) => {
    const { email, mot_de_passe } = z
      .object({ email: z.string().email(), mot_de_passe: z.string().min(1) })
      .parse(req.body);
    const cle = `${req.ip}|${email.toLowerCase()}`;
    const e = echecs.get(cle);
    if (e && e.n >= 5 && e.jusqua > Date.now())
      throw new ErreurMetier('Trop de tentatives, réessayez dans 15 minutes', 429);
    const u = await prisma.utilisateur.findUnique({ where: { email: email.toLowerCase() } });
    if (!u?.actif || !(await bcrypt.compare(mot_de_passe, u.mot_de_passe_hash))) {
      echecs.set(cle, { n: e && e.jusqua > Date.now() ? e.n + 1 : 1, jusqua: Date.now() + 15 * 60_000 });
      await connexion('Connexion refusée', u);
      throw new ErreurMetier('Identifiants invalides', 401);
    }
    echecs.delete(cle);
    await connexion('Connexion réussie', u);
    const token = jwt.sign({ version: u.session_version }, config.jwtSecret, {
      subject: String(u.id),
      expiresIn: '8h',
    });
    res.json({ token, user: { id: u.id, nom: u.nom, role: u.role, email: u.email, changement_mdp_requis: u.changement_mdp_requis, photo: u.photo } });
  }),
);

authRoutes.get('/auth/me', authentifier, (req, res) => {
  res.json(req.user);
});

authRoutes.post(
  '/auth/logout',
  authentifier,
  h(async (req, res) => {
    await connexion('Déconnexion', req.user);
    res.json({ ok: true });
  }),
);

const select = { id: true, nom: true, email: true, role: true, actif: true };
const role = z.enum(['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE']);

authRoutes.get(
  '/utilisateurs',
  authentifier,
  autoriser('ADMIN'),
  h(async (req, res) => {
    const photos = req.query.photos === '1';
    const [comptes, acces] = await Promise.all([
      prisma.utilisateur.findMany({ select: { ...select, photo: photos }, orderBy: { nom: 'asc' } }),
      prisma.journal.groupBy({
        by: ['acteur_id'],
        where: { domaine: 'Connexion', action: 'Connexion réussie' },
        _max: { date: true },
      }),
    ]);
    const derniers = new Map(acces.map((a) => [a.acteur_id, a._max.date]));
    res.set('Cache-Control', 'no-store').json(comptes.map((c) => ({ ...c, derniere_connexion: derniers.get(c.id) ?? null })));
  }),
);
authRoutes.post(
  '/utilisateurs',
  authentifier,
  autoriser('ADMIN'),
  h(async (req, res) => {
    const d = z
      .object({
        nom: z.string().trim().min(2).max(100),
        email: z.string().email(),
        role,
        mot_de_passe: z.string().min(10).max(72).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Mot de passe limité à 72 octets.'),
      })
      .parse(req.body);
    const hash = await bcrypt.hash(d.mot_de_passe, 12);
    res.status(201).json(
      await operation(req.user.id, (tx) =>
        tx.utilisateur.create({
          data: { nom: d.nom, email: d.email.toLowerCase(), role: d.role, mot_de_passe_hash: hash },
          select,
        }),
      ),
    );
  }),
);
authRoutes.post('/utilisateurs/desactiver', authentifier, autoriser('ADMIN'), h(async (req, res) => {
  const { ids } = z.object({ ids: z.array(z.number().int().positive().max(2147483647)).min(1).max(50) }).strict().parse(req.body);
  if (ids.includes(req.user.id)) throw new ErreurMetier('Vous ne pouvez pas modifier votre propre compte');
  await operation(req.user.id, async tx => {
    await tx.$queryRaw`SELECT id FROM "Utilisateur" WHERE id IN (${Prisma.join([req.user.id, ...ids])}) ORDER BY id FOR UPDATE`;
    const auteur = await tx.utilisateur.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!auteur.actif || auteur.role !== 'ADMIN' || auteur.session_version !== req.authVersion)
      throw new ErreurMetier('Accès révoqué', 403);
    const resultat = await tx.utilisateur.updateMany({
      where: { id: { in: ids }, actif: true }, data: { actif: false, session_version: { increment: 1 } },
    });
    if (resultat.count !== ids.length) throw new ErreurMetier('Sélection indisponible. Actualisez la liste.', 409);
  });
  res.json({ ok: true });
}));

authRoutes.patch(
  '/utilisateurs/:id',
  authentifier,
  autoriser('ADMIN'),
  h(async (req, res) => {
    const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
    const d = z
      .object({
        email: z.string().trim().email().transform(v => v.toLowerCase()).optional(),
        actif: z.boolean().optional(),
        role: role.optional(),
        nom: z.string().trim().min(2).max(100).optional(),
        revoquer: z.literal(true).optional(),
      })
      .strict()
      .parse(req.body);
    if (id === req.user.id) throw new ErreurMetier('Vous ne pouvez pas modifier votre propre compte');
    if (!Object.keys(d).length) throw new ErreurMetier('Aucun changement demandé');
    const compte = await operation(req.user.id, async (tx) => {
      // Sérialiser les changements croisés entre deux administrateurs.
      await tx.$queryRaw`SELECT id FROM "Utilisateur" WHERE id IN (${req.user.id}, ${id}) ORDER BY id FOR UPDATE`;
      const auteur = await tx.utilisateur.findUniqueOrThrow({ where: { id: req.user.id }, select });
      if (!auteur.actif || auteur.role !== 'ADMIN') throw new ErreurMetier('Accès révoqué', 403);
      const actuel = await tx.utilisateur.findUniqueOrThrow({ where: { id }, select });
      const { revoquer, ...modifications } = d;
      const invalider = revoquer || d.actif === false || (d.role && d.role !== actuel.role)
        || (d.email !== undefined && d.email !== actuel.email);
      return tx.utilisateur.update({
        where: { id },
        data: { ...modifications, ...(invalider ? { session_version: { increment: 1 } } : {}) },
        select,
      });
    });
    res.json(compte);
  }),
);
