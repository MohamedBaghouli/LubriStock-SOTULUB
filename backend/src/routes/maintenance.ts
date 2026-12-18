import { exigerActif, marquerArchives } from '../services/archives';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { autoriser } from '../middleware/auth';
import { h, ErreurMetier } from '../middleware/errors';
import { verrouiller } from '../services/mouvements';
import { aujourdHui } from '../domain/calendrier';

export const maintenanceRoutes = Router();
const lecture = autoriser('ADMIN', 'MAINTENANCE', 'GESTIONNAIRE_STOCK');
const edition = autoriser('MAINTENANCE');
const id = z.coerce.number().int().positive().max(2147483647);
const machine = z
  .object({
    code: z.string().trim().min(1).max(40).toUpperCase(),
    nom: z.string().trim().min(2).max(120),
    atelier: z.string().trim().min(2).max(100),
  })
  .strict();
const planning = z
  .object({
    equipement_id: id,
    produit_id: id,
    operation: z.enum(['VIDANGE', 'GRAISSAGE']),
    quantite: z.coerce.number().positive().max(10000000).multipleOf(0.001),
    echeance: z.iso.date().transform((v) => new Date(v)),
    intervalle_jours: z.coerce.number().int().positive().max(3650).optional(),
  })
  .strict();
function verifier(count: number) {
  if (count !== 1) throw new ErreurMetier('Cette fiche a changé. Actualisez la page avant de continuer.', 409);
}
maintenanceRoutes.post(
  '/equipements',
  edition,
  h(async (req, res) => {
    res.status(201).json(await operation(req.user.id, tx => tx.equipement.create({ data: machine.parse(req.body) })));
  }),
);
maintenanceRoutes.put(
  '/equipements/:id',
  edition,
  h(async (req, res) => {
    const { version, ...valeurs } = machine.extend({ version: id }).parse(req.body);
    const r = await operation(req.user.id, tx => tx.equipement.updateMany({
      where: { id: id.parse(req.params.id), version, actif: true },
      data: { ...valeurs, version: { increment: 1 } },
    }));
    verifier(r.count);
    res.json({ ok: true });
  }),
);
maintenanceRoutes.get(
  '/interventions/echeances',
  lecture,
  h(async (_req, res) => {
    const limite = aujourdHui();
    limite.setUTCDate(limite.getUTCDate() + 7);
    const total = await prisma.intervention.count({ where: { statut: 'PLANIFIEE', echeance: { lte: limite } } });
    res.json({ total });
  }),
);
maintenanceRoutes.get(
  '/interventions',
  lecture,
  h(async (_req, res) => {
    const lignes = await prisma.intervention.findMany({
      include: {
        equipement: true,
        demandes: { where: { statut: { notIn: ['REFUSEE', 'ANNULEE'] } }, select: { statut: true } },
        produit: { select: { code: true, designation: true, unite_base: true } },
        createur: { select: { nom: true } },
        cloture: { select: { nom: true } },
      },
      orderBy: [{ echeance: 'asc' }, { id: 'asc' }],
    });
    const jour = aujourdHui().getTime();
    res.json(
      await marquerArchives('Intervention', lignes.map((l) => ({ ...l, quantite: Number(l.quantite), jours: (l.echeance.getTime() - jour) / 86400000 }))),
    );
  }),
);
maintenanceRoutes.post(
  '/interventions',
  edition,
  h(async (req, res) => {
    const d = planning.parse(req.body);
    const ligne = await operation(req.user.id, async (tx) => {
      await verrouiller(tx, d.produit_id);
      await exigerActif(tx, 'Equipement', d.equipement_id);
      const p = await tx.produit.findUniqueOrThrow({ where: { id: d.produit_id } });
      if (!p.actif) throw new ErreurMetier('Produit désactivé.', 409);
      return tx.intervention.create({ data: { ...d, createur_id: req.user.id } });
    });
    res.status(201).json(ligne);
  }),
);
maintenanceRoutes.post(
  '/interventions/:id/reporter',
  edition,
  h(async (req, res) => {
    const { version, echeance } = z
      .object({ version: id, echeance: planning.shape.echeance })
      .strict()
      .parse(req.body);
    const r = await operation(req.user.id, tx => tx.intervention.updateMany({
      where: { id: id.parse(req.params.id), version, statut: 'PLANIFIEE' },
      data: { echeance, version: { increment: 1 } },
    }));
    verifier(r.count);
    res.json({ ok: true });
  }),
);
maintenanceRoutes.post(
  '/interventions/:id/cloturer',
  edition,
  h(async (req, res) => {
    const { version, statut, commentaire } = z
      .object({
        version: id,
        statut: z.enum(['REALISEE', 'ANNULEE']),
        commentaire: z.string().trim().min(3).max(500),
      })
      .strict()
      .parse(req.body);
    const cle = id.parse(req.params.id);
    const suite = await operation(req.user.id, async (tx) => {
      const r = await tx.intervention.updateMany({
        where: { id: cle, version, statut: 'PLANIFIEE' },
        data: { statut, commentaire, cloture_id: req.user.id, cloture_at: new Date(), version: { increment: 1 } },
      });
      verifier(r.count);
      if (
        await tx.demande.count({
          where: { intervention_id: cle, statut: { in: ['EN_ATTENTE', 'APPROUVEE', 'PRETE'] } },
        })
      )
        throw new ErreurMetier(
          'La demande de lubrifiant est encore ouverte. Finalisez la remise ou annulez la demande avant de clôturer.',
          409,
        );
      const l = await tx.intervention.findUniqueOrThrow({ where: { id: cle } });
      if (statut === 'ANNULEE' || !l.intervalle_jours) return null;
      const prochaine = aujourdHui();
      prochaine.setUTCDate(prochaine.getUTCDate() + l.intervalle_jours);
      // Une intervention identique déjà prévue couvre la prochaine échéance.
      const data = {
        equipement_id: l.equipement_id,
        produit_id: l.produit_id,
        operation: l.operation,
        quantite: l.quantite,
        intervalle_jours: l.intervalle_jours,
        createur_id: req.user.id,
        echeance: prochaine,
      };
      await tx.intervention.createMany({ data: [data], skipDuplicates: true });
      return prochaine;
    });
    res.json({ prochaine: suite });
  }),
);
