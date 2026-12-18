import { marquerArchives } from '../services/archives';
import { transactionNotifications } from '../services/notifications';
import { Router } from 'express';
import { prisma } from '../db';
import { z } from 'zod';
import { autoriser } from '../middleware/auth';
import { h } from '../middleware/errors';
import { creerDemande, demandesVisibles, traiterDemande } from '../services/demandes';

export const demandeRoutes = Router();
const maintenance = autoriser('MAINTENANCE');
const gestion = autoriser('GESTIONNAIRE_STOCK');
const magasin = autoriser('MAGASINIER');
const entier = z.coerce.number().int().positive().max(2147483647);
const motif = z.string().trim().min(3).max(500);
const besoin = z
  .object({
    produit_id: entier,
    equipement_id: entier,
    quantite: z.coerce.number().positive().max(10000000).multipleOf(0.001),
    motif,
  })
  .strict();
const revision = z.object({ version: entier }).strict();

demandeRoutes.get(
  '/demandes/suivi',
  h(async (req, res) => {
    const { role, id } = req.user;
    const compte = await prisma.demande.groupBy({
      by: ['statut'],
      _count: true,
      where:
        role === 'MAINTENANCE'
          ? { demandeur_id: id, OR: [{ statut: 'PRETE' }, { vue_par_demandeur: false }] }
          : role === 'GESTIONNAIRE_STOCK'
            ? { statut: 'EN_ATTENTE' }
            : {
                statut: {
                  in: role === 'MAGASINIER' ? ['APPROUVEE', 'PRETE'] : ['EN_ATTENTE', 'APPROUVEE', 'PRETE'],
                },
              },
    });
    res.json(Object.fromEntries(compte.map((c) => [c.statut, c._count])));
  }),
);

// Acquitter seulement la version affichée, sans masquer une décision plus récente.
demandeRoutes.post(
  '/demandes/:id/lire',
  maintenance,
  h(async (req, res) => {
    const { version } = revision.parse(req.body);
    const id = entier.parse(req.params.id);
    await transactionNotifications(async tx => {
      const { count } = await tx.demande.updateMany({
        where: { id, demandeur_id: req.user.id, version }, data: { vue_par_demandeur: true },
      });
      if (!count) return;
      const where = { destinataire_id: req.user.id, categorie: 'DEMANDE' as const, source_id: id, version, vue_le: null };
      const data = { vue_le: new Date() };
      await tx.notification.updateMany({ where, data });
      await tx.notificationArchive.updateMany({ where: { ...where, motif: 'MASQUEE' }, data });
    });
    res.json({ ok: true });
  }),
);
demandeRoutes.get(
  '/demandes',
  h(async (req, res) => {
    res.json(await marquerArchives('Demande', await demandesVisibles(req.user)));
  }),
);
demandeRoutes.post(
  '/demandes',
  maintenance,
  h(async (req, res) => {
    const d = besoin.extend({ intervention_id: entier.optional() }).parse(req.body);
    res.status(201).json(await creerDemande(req.user, d));
  }),
);
demandeRoutes.put(
  '/demandes/:id',
  maintenance,
  h(async (req, res) => {
    const { version, ...valeurs } = besoin.extend({ version: entier }).parse(req.body);
    res.json(
      await traiterDemande(req.user, entier.parse(req.params.id), version, {
        action: 'modifier',
        besoin: valeurs,
      }),
    );
  }),
);
for (const [action, droit] of [
  ['annuler', maintenance],
  ['approuver', gestion],
  ['preparer', magasin],
  ['remettre', magasin],
] as const) {
  demandeRoutes.post(
    '/demandes/:id/' + action,
    droit,
    h(async (req, res) => {
      const { version } = revision.parse(req.body);
      res.json(await traiterDemande(req.user, entier.parse(req.params.id), version, { action }));
    }),
  );
}
for (const action of ['refuser', 'liberer'] as const) {
  demandeRoutes.post(
    '/demandes/:id/' + action,
    gestion,
    h(async (req, res) => {
      const { version, motif: raison } = revision.extend({ motif }).parse(req.body);
      res.json(await traiterDemande(req.user, entier.parse(req.params.id), version, { action, motif: raison }));
    }),
  );
}
