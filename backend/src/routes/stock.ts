import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { plageDuJour } from '../domain/calendrier';
import { depuisMilli, versMilli } from '../domain/stock';
import { h, ErreurMetier } from '../middleware/errors';
import { autoriser } from '../middleware/auth';
import { peutVoirMontants } from '../services/visibilite';
import * as svc from '../services/mouvements';

export const stockRoutes = Router();
const entier = z.coerce.number().int().positive();
const quantite = z.coerce.number().positive().max(10_000_000).multipleOf(0.001);
const requis = z.string().trim().min(1);
const date = z.preprocess((v) => v || undefined, z.coerce.date().optional());
const motifException = z.string().trim().min(3, 'Précisez le motif de cette opération exceptionnelle.').max(500);
const magasin = autoriser('GESTIONNAIRE_STOCK', 'MAGASINIER');

stockRoutes.post('/mouvements/reception', magasin, h(async (req, res) => {
  const d = z.object({
    produit_id: entier, fournisseur_id: entier, bon_livraison: requis, numero_lot: requis,
    date_fabrication: date, dluo: date, conditionnement_id: entier, emplacement_id: entier,
    nombre: entier.max(10_000_000).optional(), quantite: quantite.optional(), commande_id: entier.optional(), motif: z.string().optional(),
    prix_unitaire: z.coerce.number().min(0).max(999_999_999.999).multipleOf(0.001).optional(),
  }).parse(req.body);
  if (req.user.role === 'MAGASINIER' && d.prix_unitaire !== undefined)
    throw new ErreurMetier('Action non autorisée pour votre rôle', 403);
  if (!d.commande_id || req.user.role === 'GESTIONNAIRE_STOCK') d.motif = motifException.parse(d.motif);
  res.status(201).json(await svc.receptionner(d, { userId: req.user.id }));
}));

stockRoutes.get('/mouvements/fefo', magasin, h(async (req, res) => {
  const d = z.object({ produit_id: entier, quantite }).parse(req.query);
  res.json(await svc.proposerSortie(d.produit_id, d.quantite));
}));

stockRoutes.post('/mouvements/sortie', magasin, h(async (req, res) => {
  const d = z.object({
    produit_id: entier, quantite, equipement_id: entier, demandeur: requis, motif: motifException,
    lignes: z.array(z.object({ stock_id: entier, quantite })).optional(), motif_derogation: z.string().optional(),
    confirmer_fefo: z.boolean().optional(),
  }).parse(req.body);
  const peutDeroger = req.user.role === 'GESTIONNAIRE_STOCK';
  res.status(201).json(await svc.sortir(d, { userId: req.user.id, peutDeroger }));
}));

stockRoutes.post('/mouvements/transfert', magasin, h(async (req, res) => {
  const d = z.object({ stock_id: entier, destination_id: entier, quantite, motif: z.string().optional() }).parse(req.body);
  if (req.user.role === 'GESTIONNAIRE_STOCK') d.motif = motifException.parse(d.motif);
  res.status(201).json(await svc.transfererStock(d, { userId: req.user.id }));
}));

stockRoutes.post('/mouvements/retour', magasin, h(async (req, res) => {
  const d = z.object({ mouvement_id: entier, emplacement_id: entier, quantite, motif: z.string().optional() }).parse(req.body);
  if (req.user.role === 'GESTIONNAIRE_STOCK') d.motif = motifException.parse(d.motif);
  res.status(201).json(await svc.retourner(d, { userId: req.user.id }));
}));

stockRoutes.post('/mouvements/rebut', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  const d = z.object({ stock_id: entier, quantite, motif: requis }).parse(req.body);
  res.status(201).json(await svc.rebuter(d, { userId: req.user.id }));
}));

// Recherche sur tout l'historique, avec le solde retournable de chaque ligne du bon.
stockRoutes.get('/sorties', magasin, h(async (req, res) => {
  const { recherche, page } = z.object({
    recherche: z.string().trim().max(80).default(''), page: entier.max(1000000).default(1),
  }).parse(req.query);
  const taille = 25;
  const rows = await prisma.mouvement.findMany({
    where: { type: 'SORTIE', reference: { contains: recherche, mode: 'insensitive' } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }], skip: (page - 1) * taille, take: taille + 1,
    include: { lot: true, produit: true, source: true },
  });
  const lien = (m: { reference: string; id: number }) => `${m.reference}/${m.id}`;
  const retours = await prisma.mouvement.groupBy({
    by: ['document_ref'], where: { type: 'RETOUR', document_ref: { in: rows.map(lien) } }, _sum: { quantite: true },
  });
  const rendus = new Map(retours.map((r) => [r.document_ref, versMilli(r._sum.quantite ?? 0)]));
  res.json({ suite: rows.length > taille, lignes: rows.slice(0, taille).map((m) => ({
    id: m.id, reference: m.reference, code: m.produit.code, numero_lot: m.lot.numero_lot,
    source: m.source?.code, unite: m.produit.unite_base, date: m.created_at,
    reste: depuisMilli(versMilli(m.quantite) - (rendus.get(lien(m)) ?? 0)),
  })) });
}));

// L'identité d'un lot reste stable après un transfert ou un épuisement.
stockRoutes.get('/lots', h(async (_req,res) => {
  res.json(await prisma.lot.findMany({
    orderBy: [{date_reception:'desc'},{id:'desc'}],
    select:{
      id:true, numero_lot:true, date_reception:true, date_fabrication:true, dluo:true,
      fournisseur:{select:{nom:true}},
      produit:{select:{id:true,code:true,designation:true,unite_base:true,marque:true,
        fds_url:true,ft_url:true,fds_revision:true}},
    }
  }));
}));

// Movement ledger (also used for the "Fiche de Stock" and exit slips).
stockRoutes.get('/mouvements', h(async (req, res) => {
  const { aujourd_hui, ...q } = z.object({
    aujourd_hui: z.literal('1').optional(),
    produit_id: entier.optional(), lot_id: entier.max(2147483647).optional(), reference: z.string().optional(),
    type: z.enum(['ENTREE', 'SORTIE', 'TRANSFERT', 'RETOUR', 'AJUSTEMENT_INVENTAIRE']).optional(),
  }).parse(req.query);
  const rows = await prisma.mouvement.findMany({
    where: { ...q, ...(aujourd_hui && { created_at: plageDuJour() }) }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: aujourd_hui || q.produit_id || q.lot_id || q.reference ? undefined : 500,
    include: {
      produit:{select:{code:true,designation:true,unite_base:true}},
      lot:{select:{numero_lot:true,dluo:true,fournisseur:{select:{nom:true}}}},
      conditionnement:{select:{libelle:true}}, source:{select:{code:true}}, destination:{select:{code:true}},
      equipement:{select:{nom:true}}, utilisateur:{select:{nom:true}},
    },
  });
  res.json(rows.map((m) => ({
    id: m.id, date: m.created_at, reference: m.reference, type: m.type, produit_id: m.produit_id,
    lot_id:m.lot_id, fournisseur:m.lot.fournisseur?.nom??null, conditionnement:m.conditionnement.libelle, dluo:m.lot.dluo,
    code: m.produit.code, designation: m.produit.designation, unite: m.produit.unite_base, numero_lot: m.lot.numero_lot,
    quantite: Number(m.quantite), source: m.source?.code ?? null, destination: m.destination?.code ?? null,
    equipement: m.equipement?.nom ?? null, demandeur: m.demandeur, document_ref: m.document_ref,
    motif: m.motif, derogation_fefo: m.derogation_fefo, utilisateur: m.utilisateur.nom,
    ...(peutVoirMontants(req.user.role) && { prix_unitaire: Number(m.prix_unitaire) }),
    commande_id: m.commande_id,
  })));
}));
