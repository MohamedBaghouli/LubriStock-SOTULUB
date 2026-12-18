import { Router } from 'express';
import { CategorieNotification, PrioriteNotification } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { autoriser } from '../middleware/auth';
import { ErreurMetier, h } from '../middleware/errors';
import { actualiserNotifications, archiver, transactionNotifications } from '../services/notifications';

export const notificationRoutes = Router();
const id = z.number().int().positive().max(2147483647);
const selection = z.object({ ids: z.array(id).min(1).max(100) }).strict();
const lecture = z.union([
  selection.extend({ vue: z.boolean() }),
  z.object({ toutes: z.literal(true), vue: z.literal(true) }).strict(),
]);
const filtres = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  recherche: z.string().trim().max(100).optional(),
  categorie: z.nativeEnum(CategorieNotification).optional(),
  priorite: z.nativeEnum(PrioriteNotification).optional(),
  etat: z.enum(['vues', 'non-vues']).optional(),
  debut: z.iso.date().optional(), fin: z.iso.date().optional(),
  tri: z.enum(['created_at', 'priorite', 'categorie', 'titre', 'vue_le']).default('created_at'),
  sens: z.enum(['asc', 'desc']).default('desc'),
  masquees: z.literal('1').optional(),
  utilisateur: z.coerce.number().int().positive().max(2147483647).optional(),
}).strict();

notificationRoutes.use('/notifications', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  actualiserNotifications().then(() => next(), next);
});

notificationRoutes.get('/notifications/resume', h(async (req, res) => {
  const where = { destinataire_id: req.user.id, role: req.user.role };
  const [non_vues, lignes, signal] = await prisma.$transaction([
    prisma.notification.count({ where: { ...where, vue_le: null } }),
    prisma.notification.findMany({ where, take: 5, orderBy: [{ created_at: 'desc' }, { id: 'desc' }] }),
    // Inclure les occurrences masquées pour que leur restauration reste silencieuse.
    prisma.notificationSignal.aggregate({ where: { destinataire_id: req.user.id }, _max: { id: true } }),
  ], { isolationLevel: 'RepeatableRead' });
  res.json({ non_vues, lignes, dernier_id: signal._max.id ?? 0 });
}));

notificationRoutes.get(['/notifications', '/notifications/archives'], h(async (req, res) => {
  const archives = req.path.endsWith('/archives');
  const f = filtres.parse(req.query);
  const global = archives && !f.masquees && req.user.role === 'ADMIN';
  if (f.utilisateur && !global) throw new ErreurMetier('Filtre réservé à l’administration.', 403);
  if (f.debut && f.fin && f.debut > f.fin) throw new ErreurMetier('Dates inversées.', 400);
  const terme = f.recherche?.replace(/[\\%_]/g, '\\$&');
  const contient = { contains: terme, mode: 'insensitive' as const };
  const where = {
    destinataire_id: global ? f.utilisateur : req.user.id,
    role: global ? undefined : req.user.role,
    categorie: f.categorie, priorite: f.priorite,
    vue_le: f.etat === 'vues' ? { not: null } : f.etat === 'non-vues' ? null : undefined,
    created_at: {
      gte: f.debut ? new Date(f.debut + 'T00:00:00+01:00') : undefined,
      lt: f.fin ? new Date(+new Date(f.fin + 'T00:00:00+01:00') + 86400000) : undefined,
    },
    OR: terme ? [{ titre: contient }, { message: contient }] : undefined,
  };
  const taille = 10;
  const options = { orderBy: [{ [f.tri]: f.sens }, { id: 'desc' as const }], take: taille, skip: (f.page - 1) * taille };
  const resultat = await prisma.$transaction(async tx => {
    if (!archives) return {
      total: await tx.notification.count({ where }),
      lignes: await tx.notification.findMany({ ...options, where }),
    };
    const filtre = { ...where, motif: f.masquees ? 'MASQUEE' as const : undefined };
    const select = { id: true, nom: true };
    return {
      total: await tx.notificationArchive.count({ where: filtre }),
      lignes: await tx.notificationArchive.findMany({ ...options, where: filtre, include: { destinataire: { select } } }),
      utilisateurs: global ? await tx.utilisateur.findMany({ select, orderBy: { nom: 'asc' } }) : undefined,
    };
  }, { isolationLevel: 'RepeatableRead' });
  res.json({ ...resultat, taille });
}));

function verifier(n: number, ids: number[]) {
  if (n !== ids.length) throw new ErreurMetier('Sélection indisponible. Actualisez les notifications.', 409);
}

notificationRoutes.patch('/notifications/lecture', h(async (req, res) => {
  const f = lecture.parse(req.body);
  const where = { destinataire_id: req.user.id, role: req.user.role,
    ...('ids' in f ? { id: { in: f.ids } } : { vue_le: null }) };
  await transactionNotifications(async tx => {
    const lignes = await tx.notification.findMany({ where });
    if ('ids' in f) verifier(lignes.length, f.ids);
    await tx.notification.updateMany({ where, data: { vue_le: f.vue ? new Date() : null } });
    if (req.user.role === 'MAINTENANCE') {
      const OR = lignes.filter(n => n.categorie === 'DEMANDE').map(n => ({ id: n.source_id, version: n.version! }));
      if (OR.length) await tx.demande.updateMany({
        where: { demandeur_id: req.user.id, OR }, data: { vue_par_demandeur: f.vue },
      });
    }
  });
  res.json({ ok: true });
}));

notificationRoutes.post('/notifications/masquer', h(async (req, res) => {
  const { ids } = selection.parse(req.body);
  await transactionNotifications(async tx => {
    const lignes = await tx.notification.findMany({
      where: { id: { in: ids }, destinataire_id: req.user.id, role: req.user.role },
    });
    verifier(lignes.length, ids);
    await archiver(tx, lignes, 'MASQUEE');
  });
  res.json({ ok: true });
}));

notificationRoutes.post('/notifications/restaurer', h(async (req, res) => {
  const { ids } = selection.parse(req.body);
  await transactionNotifications(async tx => {
    const where = { id: { in: ids }, destinataire_id: req.user.id, role: req.user.role, motif: 'MASQUEE' as const };
    const lignes = await tx.notificationArchive.findMany({ where });
    verifier(lignes.length, ids);
    await tx.notification.createMany({ data: lignes.map(({ motif, archivee_le, ...n }) => n) });
    await tx.notificationArchive.deleteMany({ where });
  });
  res.json({ ok: true });
}));

notificationRoutes.delete('/notifications/archives', autoriser('ADMIN'), h(async (req, res) => {
  const { ids } = selection.parse(req.body);
  await transactionNotifications(async tx => {
    const { count } = await tx.notificationArchive.deleteMany({ where: { id: { in: ids } } });
    verifier(count, ids);
    await tx.journal.create({ data: {
      acteur_id: req.user.id, acteur: req.user.nom, role: req.user.role,
      domaine: 'Notification', action: 'Suppression définitive', cible: count + ' notification(s) archivée(s)',
    } });
  });
  res.json({ ok: true });
}));
