import { marquerArchives } from '../services/archives';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { h, ErreurMetier } from '../middleware/errors';
import { autoriser } from '../middleware/auth';
import { aCompte, validerInventaire } from '../services/mouvements';

export const inventaireRoutes = Router();
const id = (v: unknown) => z.coerce.number().int().positive().parse(v);
const lecture = autoriser('ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER');
const justification = z.string().trim().min(3).max(500);
const magasin = autoriser('GESTIONNAIRE_STOCK', 'MAGASINIER');

inventaireRoutes.get('/inventaires', lecture, h(async (_req, res) => {
  res.json(await marquerArchives('Inventaire', await prisma.inventaire.findMany({ orderBy: { id: 'desc' }, include: { createur: { select: { nom: true } } } })));
}));

inventaireRoutes.get('/inventaires/:id', lecture, h(async (req, res) => {
  const inv = await prisma.inventaire.findUniqueOrThrow({
    where: { id: id(req.params.id) },
    include: { lignes: { orderBy: { id: 'asc' }, include: { stock: { include: { emplacement: true, conditionnement: true, lot: { include: { produit: true } } } } } } },
  });
  res.json({
    a_compte: inv.statut === 'SOUMIS' && await aCompte(prisma, inv.id, req.user.id),
    id: inv.id, libelle: inv.libelle, statut: inv.statut,
    lignes: inv.lignes.map((l) => ({
      id: l.id, emplacement: l.stock.emplacement.code, code: l.stock.lot.produit.code,
      designation: l.stock.lot.produit.designation, numero_lot: l.stock.lot.numero_lot,
      unite: l.stock.lot.produit.unite_base, conditionnement: l.stock.conditionnement.libelle,
      contenance: Number(l.stock.conditionnement.contenance), vrac: l.stock.conditionnement.vrac,
      theorique_pleins: l.theorique_pleins, theorique_entame: Number(l.theorique_entame),
      compte_pleins: l.compte_pleins, compte_entame: l.compte_entame === null ? null : Number(l.compte_entame),
    })),
  });
}));

// Creates a counting sheet: snapshot of the theoretical stock.
inventaireRoutes.post('/inventaires', magasin, h(async (req, res) => {
  const { libelle, zone } = z.object({ libelle: z.string().trim().min(2), zone: z.string().optional() }).parse(req.body);
  const stocks = await prisma.stock.findMany({
    where: { OR: [{ nb_pleins: { gt: 0 } }, { quantite_entamee: { gt: 0 } }], ...(zone ? { emplacement: { zone } } : {}) },
    orderBy: [{ emplacement_id: 'asc' }, { id: 'asc' }],
  });
  if (!stocks.length) throw new ErreurMetier('Aucun stock à compter');
  res.status(201).json(await operation(req.user.id, tx => tx.inventaire.create({ data: {
    libelle, createur_id: req.user.id,
    lignes: { create: stocks.map((s) => ({ stock_id: s.id, version_stock: s.version, theorique_pleins: s.nb_pleins, theorique_entame: s.quantite_entamee })) },
  } })));
}));

// Saves counted values; with soumettre=true, sends the sheet for approval.
inventaireRoutes.put('/inventaires/:id/comptage', magasin, h(async (req, res) => {
  const inventaireId = id(req.params.id);
  const d = z.object({
    soumettre: z.boolean(),
    lignes: z.array(z.object({ id: z.number().int(), compte_pleins: z.number().int().min(0).max(10_000_000).nullable(), compte_entame: z.number().min(0).max(10_000_000).multipleOf(0.001).nullable() })),
  }).parse(req.body);
  const motif = req.user.role === 'GESTIONNAIRE_STOCK' ? justification.parse(req.body.motif) : null;
  await operation(req.user.id, async (tx) => {
    const ouvert = await tx.inventaire.updateMany({
      where: { id: inventaireId, statut: 'BROUILLON' }, data: { statut: d.soumettre ? 'SOUMIS' : 'BROUILLON' },
    });
    if (ouvert.count !== 1) throw new ErreurMetier("Cet inventaire n'est plus modifiable", 409);
    if (motif) await tx.journal.create({ data: {
      acteur_id: req.user.id, acteur: req.user.nom, role: req.user.role,
      domaine: 'Inventaire', action: 'Comptage exceptionnel', cible_id: inventaireId,
      cible: 'Inventaire n°' + inventaireId, apres: { motif },
    } });
    const vrac = await tx.ligneInventaire.findMany({
      where: { inventaire_id: inventaireId, stock: { conditionnement: { vrac: true } } }, select: { id: true },
    });
    const idsVrac = new Set(vrac.map((l) => l.id));
    if (d.lignes.some((l) => idsVrac.has(l.id) && l.compte_pleins))
      throw new ErreurMetier('Saisissez uniquement la quantité pour le vrac.');
    for (const { id: ligneId, ...valeurs } of d.lignes)
      await tx.ligneInventaire.update({ where: { id: ligneId, inventaire_id: inventaireId }, data: valeurs });
    if (d.soumettre) {
      const manquantes = await tx.ligneInventaire.count({ where: { inventaire_id: inventaireId, OR: [{ compte_pleins: null }, { compte_entame: null }] } });
      if (manquantes) throw new ErreurMetier(`${manquantes} ligne(s) non comptée(s)`);
    }
  });
  res.json({ ok: true });
}));

inventaireRoutes.post('/inventaires/:id/valider', autoriser('ADMIN', 'GESTIONNAIRE_STOCK'), h(async (req, res) => {
  const motif = req.user.role === 'ADMIN' ? justification.parse(req.body?.motif) : undefined;
  res.json(await validerInventaire(id(req.params.id), { userId: req.user.id, motif }));
}));

inventaireRoutes.post('/inventaires/:id/rouvrir', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  const r = await operation(req.user.id, tx => tx.inventaire.updateMany({ where: { id: id(req.params.id), statut: 'SOUMIS' }, data: { statut: 'BROUILLON' } }));
  if (!r.count) throw new ErreurMetier('Seuls les inventaires soumis peuvent être corrigés.', 409);
  res.json({ ok: true });
}));

inventaireRoutes.post('/inventaires/:id/annuler', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  const r = await operation(req.user.id, tx => tx.inventaire.updateMany({ where: { id: id(req.params.id), statut: { in: ['BROUILLON', 'SOUMIS'] } }, data: { statut: 'ANNULE' } }));
  if (r.count !== 1) throw new ErreurMetier('Annulation impossible', 409);
  res.json({ ok: true });
}));
