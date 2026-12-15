import { aujourdHui, JOUR, jourDepot } from '../domain/calendrier';
import { verrouiller } from '../services/mouvements';
import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { autoriser } from '../middleware/auth';
import { h, ErreurMetier } from '../middleware/errors';
import { commandeOuverte, detailCommande, resumeCommande } from '../services/commandes';

export const commandeRoutes = Router();
const gestion = autoriser('GESTIONNAIRE_STOCK');
const id = z.coerce.number().int().positive().max(2147483647);
const ligne = z.object({
  produit_id: id,
  fournisseur_id: id,
  quantite: z.coerce.number().positive().max(10_000_000).multipleOf(0.001),
  prix_unitaire: z.coerce.number().min(0).max(999_999_999.999).multipleOf(0.001),
});
const date = z.iso.date().transform((v) => new Date(v));
async function verifierProduit(tx: Prisma.TransactionClient, produitId: number) {
  await verrouiller(tx, produitId);
  const produit = await tx.produit.findUniqueOrThrow({ where: { id: produitId } });
  if (!produit.actif) throw new ErreurMetier('Produit désactivé.');
}
const echeance = (jours: number) => new Date(aujourdHui().getTime() + jours * JOUR);

commandeRoutes.get(
  '/commandes',
  autoriser('GESTIONNAIRE_STOCK', 'MAGASINIER'),
  h(async (_req, res) => {
    const commandes = await prisma.commande.findMany({ include: detailCommande, orderBy: { id: 'desc' } });
    res.json(commandes.map(resumeCommande));
  }),
);

commandeRoutes.post(
  '/commandes',
  gestion,
  h(async (req, res) => {
    const d = ligne.extend({ livraison_prevue: date.optional() }).strict().parse(req.body);
    const commande = await operation(req.user.id, async (tx) => {
      await verifierProduit(tx, d.produit_id);
      const f = await tx.fournisseur.findUniqueOrThrow({ where: { id: d.fournisseur_id } });
      const livraison_prevue = d.livraison_prevue ?? echeance(f.delai_livraison_jours);
      if (!Number.isFinite(livraison_prevue.getTime()) || livraison_prevue < aujourdHui())
        throw new ErreurMetier('Vérifiez la date de livraison.');
      return tx.commande.create({
        data: { ...d, livraison_prevue, createur_id: req.user.id },
        include: detailCommande,
      });
    });
    res.status(201).json(resumeCommande(commande));
  }),
);

commandeRoutes.post(
  '/commandes/:id/annuler',
  gestion,
  h(async (req, res) => {
    await operation(req.user.id, async (tx) => {
      const c = await commandeOuverte(tx, id.parse(req.params.id));
      await tx.commande.update({
        where: { id: c.id },
        data: { annule_at: new Date(), annule_par: req.user.id },
      });
    });
    res.json({ ok: true });
  }),
);

const devis = ligne
  .extend({
    reference: z.string().trim().min(1).max(60).toUpperCase(),
    delai_jours: z.coerce.number().int().min(0).max(3650),
    validite: date,
  })
  .strict();

commandeRoutes.get(
  '/devis',
  gestion,
  h(async (_req, res) => {
    const offres = await prisma.devis.findMany({
      orderBy: { id: 'desc' },
      include: {
        commande: { select: { id: true } },
        createur: { select: { nom: true } },
        decideur: { select: { nom: true } },
      },
    });
    const jour = aujourdHui();
    res.json(
      offres.map((d) => ({
        ...d,
        quantite: Number(d.quantite),
        prix_unitaire: Number(d.prix_unitaire),
        statut: d.commande ? 'ACCEPTE' : d.motif_refus ? 'REFUSE' : d.validite < jour ? 'EXPIRE' : 'OUVERT',
      })),
    );
  }),
);

commandeRoutes.post(
  '/devis',
  gestion,
  h(async (req, res) => {
    const d = devis.parse(req.body);
    if (d.validite < aujourdHui()) throw new ErreurMetier('Le devis est déjà expiré.');
    const offre = await operation(req.user.id, async (tx) => {
      await verifierProduit(tx, d.produit_id);
      return tx.devis.create({ data: { ...d, createur_id: req.user.id } });
    });
    res.status(201).json({ id: offre.id });
  }),
);

commandeRoutes.post(
  '/devis/:id/decision',
  gestion,
  h(async (req, res) => {
    const cle = id.parse(req.params.id);
    const choix = z
      .discriminatedUnion('action', [
        z.object({ action: z.literal('valider') }).strict(),
        z.object({ action: z.literal('refuser'), motif: z.string().trim().min(3).max(300) }).strict(),
      ])
      .parse(req.body);
    const resultat = await operation(req.user.id, async (tx) => {
      // Deux validations concurrentes ne doivent créer qu'un bon.
      const maj = await tx.devis.updateMany({
        where: { id: cle, decision_at: null, validite: { gte: aujourdHui() } },
        data: {
          decision_at: new Date(),
          decideur_id: req.user.id,
          motif_refus: choix.action === 'refuser' ? choix.motif : null,
        },
      });
      if (maj.count !== 1) throw new ErreurMetier('Devis expiré ou déjà traité. Actualisez la liste.', 409);
      if (choix.action === 'refuser') return { commande_id: null };
      const d = await tx.devis.findUniqueOrThrow({ where: { id: cle } });
      await verifierProduit(tx, d.produit_id);
      const bon = await tx.commande.create({
        data: {
          produit_id: d.produit_id,
          fournisseur_id: d.fournisseur_id,
          quantite: d.quantite,
          prix_unitaire: d.prix_unitaire,
          livraison_prevue: echeance(d.delai_jours),
          devis_id: cle,
          createur_id: req.user.id,
        },
      });
      return { commande_id: bon.id };
    });
    res.json(resultat);
  }),
);

// Les achats sont mesurés à la réception, y compris les entrées sans bon.
// Le prix inscrit au mouvement ne varie pas avec les réévaluations du lot.
commandeRoutes.get(
  '/achats',
  gestion,
  h(async (req, res) => {
    const jours = z.coerce
      .number()
      .int()
      .refine((n) => [30, 90, 365].includes(n))
      .default(90)
      .parse(req.query.jours);
    const fin = jourDepot(new Date());
    const lignes = await prisma.mouvement.findMany({
      where: {
        type: 'ENTREE',
        created_at: {
          gte: new Date((fin - jours + 1) * JOUR - 3600000),
          lt: new Date((fin + 1) * JOUR - 3600000),
        },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: {
        created_at: true,
        reference: true,
        produit_id: true,
        commande_id: true,
        quantite: true,
        prix_unitaire: true,
        lot: { select: { fournisseur_id: true } },
      },
    });
    res.json(
      lignes.map((m) => ({
        date: m.created_at,
        reference: m.reference,
        produit_id: m.produit_id,
        commande_id: m.commande_id,
        fournisseur_id: m.lot.fournisseur_id,
        quantite: Number(m.quantite),
        prix: Number(m.prix_unitaire),
        montant: Number(m.prix_unitaire.mul(m.quantite)),
      })),
    );
  }),
);
