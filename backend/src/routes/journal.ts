import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { autoriser } from '../middleware/auth';
import { h, ErreurMetier } from '../middleware/errors';

export const journalRoutes = Router();
const filtres = z
  .object({
    domaine: z
      .enum([
        'Utilisateur',
        'Connexion',
        'Produit',
        'Fournisseur',
        'Commande',
        'Devis',
        'Mouvement',
        'Inventaire',
        'LigneInventaire',
        'Demande',
        'Intervention',
        'Equipement',
        'Notification',
      ])
      .optional(),
    acteur: z.coerce.number().int().positive().max(2147483647).optional(),
    recherche: z.string().trim().max(100).optional(),
    debut: z.iso.date().optional(),
    fin: z.iso.date().optional(),
    page: z.coerce.number().int().positive().max(10000000).default(1),
    tri: z.enum(['date', 'acteur', 'domaine', 'action', 'cible']).default('date'),
    sens: z.enum(['asc', 'desc']).default('desc'),
    export: z.literal('csv').optional(),
  })
  .strict();

journalRoutes.get(
  '/journal',
  autoriser('ADMIN'),
  h(async (req, res) => {
    const f = filtres.parse(req.query);
    if (f.debut && f.fin && f.debut > f.fin)
      throw new ErreurMetier('La date de début doit précéder la date de fin.');
    const minuit = (jour: string) => new Date(jour + 'T00:00:00+01:00');
    const terme = f.recherche?.replace(/[\\%_]/g, '\\$&');
    const contient = { contains: terme, mode: 'insensitive' as const };
    const where: Prisma.JournalWhereInput = {
      domaine: f.domaine,
      acteur_id: f.acteur,
      date: {
        gte: f.debut ? minuit(f.debut) : undefined,
        lt: f.fin ? new Date(minuit(f.fin).getTime() + 86400000) : undefined,
      },
      OR: terme ? [{ acteur: contient }, { action: contient }, { cible: contient }] : undefined,
    };
    const taille = f.export ? 5000 : 10;
    const skip = f.export ? 0 : (f.page - 1) * taille;
    const [total, lignes] = await prisma.$transaction(
      [
        prisma.journal.count({ where }),
        prisma.journal.findMany({ where, orderBy: [{ [f.tri]: f.sens }, { id: 'desc' }], skip, take: taille }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (f.export && total > taille)
      throw new ErreurMetier('Plus de 5 000 événements. Réduisez la période avant d’exporter.');
    res.set('Cache-Control', 'no-store').json({ total, lignes, taille });
  }),
);
