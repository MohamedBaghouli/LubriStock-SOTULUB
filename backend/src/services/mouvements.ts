import { exigerActif } from './archives';
// Every stock change goes through this file: one transaction, product row locked,
// stock updated and an immutable movement written together.
import { Prisma, TypeMouvement } from '@prisma/client';
import { prisma, operation } from '../db';
import { consommer, transferer, total, versMilli, depuisMilli, Ligne } from '../domain/stock';
import { allouerFefo, derogeFefo, statutDluo, Allocation, Candidat } from '../domain/fefo';
import { ErreurMetier } from '../middleware/errors';
import { reservationsActives, reserveMilli } from './reservations';
import { commandeOuverte } from './commandes';

type Tx = Prisma.TransactionClient;
export type Contexte = { userId: number; date?: Date }; // date: used by the seed only

/** Serialises concurrent stock operations on the same product. */
export const verrouiller = (tx: Tx, produitId: number) =>
  tx.$queryRaw`SELECT id FROM "Produit" WHERE id = ${produitId} FOR UPDATE`;

async function reference(tx: Tx, prefixe: string, date = new Date()) {
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('ref_mouvement_seq') AS n`;
  return `${prefixe}-${date.getFullYear()}-${String(n).padStart(6, '0')}`;
}

const lire = (s: { nb_pleins: number; quantite_entamee: Prisma.Decimal }): Ligne =>
  ({ pleins: s.nb_pleins, entame: versMilli(s.quantite_entamee) });
type StockReserve = { id: number; conditionnement: { contenance: Prisma.Decimal }; reservations: { quantite: Prisma.Decimal }[] };
const ecrire = (tx: Tx, s: StockReserve, l: Ligne) => {
  if (total(l, versMilli(s.conditionnement.contenance)) < reserveMilli(s))
    throw new ErreurMetier('Cette quantité est réservée. Libérez la demande avant de réduire le stock.', 409);
  return tx.stock.update({ where: { id: s.id }, data: { nb_pleins: l.pleins, quantite_entamee: depuisMilli(l.entame) } });
};

type Cle = { lot_id: number; emplacement_id: number; conditionnement_id: number };
const ajouter = (tx: Tx, cle: Cle, pleins: number, entame: number) =>
  tx.stock.upsert({
    where: { lot_id_emplacement_id_conditionnement_id: cle },
    create: { ...cle, nb_pleins: pleins, quantite_entamee: depuisMilli(entame) },
    update: { nb_pleins: { increment: pleins }, quantite_entamee: { increment: depuisMilli(entame) } },
  });

/** Capacity is expressed in L or KG equivalent (1 L counted as 1 KG). */
async function verifierCapacite(tx: Tx, emplacementId: number, ajout: number) {
  // Lock the location too: two different products may target it at the same time.
  await tx.$queryRaw`SELECT id FROM "Emplacement" WHERE id = ${emplacementId} FOR UPDATE`;
  const e = await tx.emplacement.findUniqueOrThrow({
    where: { id: emplacementId }, include: { stocks: { include: { conditionnement: true } } },
  });
  const occupe = e.stocks.reduce((s, x) => s + total(lire(x), versMilli(x.conditionnement.contenance)), 0);
  if (occupe + ajout > versMilli(e.capacite))
    throw new ErreurMetier(`Capacité dépassée pour ${e.code}. Occupation prévue de ${depuisMilli(occupe + ajout)} pour une capacité de ${e.capacite}.`, 409);
}

// Coût moyen mobile du lot, tous emplacements et conditionnements confondus.
// Appeler sous verrou produit, AVANT d'ajouter l'entrée ou le retour au stock.
async function valoriserAjout(tx: Tx, lotId: number, ajoutMilli: number, prix: Prisma.Decimal) {
  const lot = await tx.lot.findUniqueOrThrow({
    where: { id: lotId }, include: { stocks: { include: { conditionnement: true } } },
  });
  if (lot.prix_unitaire.equals(prix)) return;
  const avant = lot.stocks.reduce((n, s) => n + total(lire(s), versMilli(s.conditionnement.contenance)), 0);
  const cout = lot.prix_unitaire.mul(avant).plus(prix.mul(ajoutMilli)).div(avant + ajoutMilli);
  await tx.lot.update({ where: { id: lotId }, data: { prix_unitaire: cout.toDecimalPlaces(12) } });
}

export type Reception = {
  produit_id: number; fournisseur_id: number; bon_livraison: string; numero_lot: string;
  date_fabrication?: Date; dluo?: Date; conditionnement_id: number; emplacement_id: number;
  nombre?: number; quantite?: number; prix_unitaire?: number; commande_id?: number; motif?: string;
};

export const receptionner = (d: Reception, ctx: Contexte) => operation(ctx.userId, async (tx) => {
  await verrouiller(tx, d.produit_id);
  await exigerActif(tx,'Fournisseur',d.fournisseur_id);
  const produit = await tx.produit.findUniqueOrThrow({ where: { id: d.produit_id } });
  if (!produit.actif) throw new ErreurMetier('Produit désactivé');
  const cond = await tx.conditionnement.findUniqueOrThrow({ where: { id: d.conditionnement_id } });
  if (cond.unite_base !== produit.unite_base) throw new ErreurMetier(`Conditionnement incompatible avec l'unité ${produit.unite_base}`);

  // Bulk is entered as a quantity, packaged goods as a number of containers.
  if (cond.vrac ? !d.quantite : !d.nombre) throw new ErreurMetier(cond.vrac ? 'Quantité requise' : 'Nombre de conditionnements requis');
  const contenance = versMilli(cond.contenance);
  const pleins = cond.vrac ? 0 : d.nombre!;
  const entame = cond.vrac ? versMilli(d.quantite!) : 0;
  const quantite = pleins * contenance + entame;

  if (statutDluo(d.dluo ?? null, ctx.date) === 'EXPIRE') throw new ErreurMetier('Impossible de réceptionner un lot expiré');
  if (d.date_fabrication && d.dluo && d.date_fabrication >= d.dluo)
    throw new ErreurMetier('La DLUO doit suivre la date de fabrication.');
  const commande = d.commande_id ? await commandeOuverte(tx, d.commande_id) : null;
  if (commande) {
    if (commande.produit_id !== produit.id || commande.fournisseur_id !== d.fournisseur_id)
      throw new ErreurMetier('Produit ou fournisseur différent du bon de commande.', 409);
    if (quantite > versMilli(commande.reste))
      throw new ErreurMetier(`Il reste ${commande.reste} ${produit.unite_base} à recevoir sur cette commande.`, 409);
  }
  const prix = new Prisma.Decimal(d.prix_unitaire ?? commande?.prix_unitaire ?? produit.prix_unitaire);
  let lot = await tx.lot.findUnique({ where: { produit_id_numero_lot: { produit_id: produit.id, numero_lot: d.numero_lot } } });
  if (lot && (lot.dluo?.getTime() ?? null) !== (d.dluo?.getTime() ?? null))
    throw new ErreurMetier('Ce numéro de lot existe déjà avec une autre DLUO', 409);
  if (lot && lot.fournisseur_id !== d.fournisseur_id)
    throw new ErreurMetier('Ce lot est déjà rattaché à un autre fournisseur.', 409);
  if (lot && d.date_fabrication && lot.date_fabrication && lot.date_fabrication.getTime() !== d.date_fabrication.getTime())
    throw new ErreurMetier('Date de fabrication différente pour ce lot.', 409);
  await verifierCapacite(tx, d.emplacement_id, quantite);
  if (lot) {
    await valoriserAjout(tx, lot.id, quantite, prix);
    if (d.date_fabrication && !lot.date_fabrication)
      await tx.lot.update({ where: { id: lot.id }, data: { date_fabrication: d.date_fabrication } });
  }
  lot ??= await tx.lot.create({ data: {
    produit_id: produit.id, numero_lot: d.numero_lot, dluo: d.dluo, date_fabrication: d.date_fabrication,
    fournisseur_id: d.fournisseur_id, prix_unitaire: prix, date_reception: ctx.date,
  } });

  await ajouter(tx, { lot_id: lot.id, emplacement_id: d.emplacement_id, conditionnement_id: cond.id }, pleins, entame);
  const ref = await reference(tx, 'BR', ctx.date);
  await tx.mouvement.create({ data: {
    reference: ref, type: 'ENTREE', produit_id: produit.id, lot_id: lot.id, conditionnement_id: cond.id,
    quantite: depuisMilli(quantite), destination_id: d.emplacement_id, document_ref: d.bon_livraison, motif: d.motif,
    prix_unitaire: prix, commande_id: d.commande_id, utilisateur_id: ctx.userId, created_at: ctx.date,
  } });
  return { reference: ref };
});

export async function stocksProduit(tx: Tx, produitId: number) {
  const rows = await tx.stock.findMany({
    where: { lot: { produit_id: produitId } }, include: { lot: true, conditionnement: true, emplacement: true, reservations: reservationsActives },
  });
  return rows.map((s) => ({
    ...s, stockId: s.id, dluo: s.lot.dluo, dateReception: s.lot.date_reception,
    disponible: total(lire(s), versMilli(s.conditionnement.contenance)) - reserveMilli(s),
  }));
}

/** FEFO proposal shown to the user before confirming an issue. */
export async function proposerSortie(produitId: number, quantite: number) {
  const stocks = await stocksProduit(prisma, produitId);
  return allouerFefo(stocks as Candidat[], versMilli(quantite)).map((a) => {
    const s = stocks.find((x) => x.id === a.stockId)!;
    return { stock_id: s.id, quantite: depuisMilli(a.quantite), numero_lot: s.lot.numero_lot, dluo: s.dluo, emplacement: s.emplacement.code };
  });
}

export type Sortie = {
  produit_id: number; quantite: number; equipement_id: number; demandeur: string; motif?: string;
  lignes?: { stock_id: number; quantite: number }[]; motif_derogation?: string; confirmer_fefo?: boolean;
};

export const sortir = (d: Sortie, ctx: Contexte & { peutDeroger: boolean }) => operation(ctx.userId, async (tx) => {
  await verrouiller(tx, d.produit_id);
  await exigerActif(tx,'Equipement',d.equipement_id);
  const stocks = await stocksProduit(tx, d.produit_id);
  const quantite = versMilli(d.quantite);

  let allocations: Allocation[];
  let derogation = false;
  if (d.confirmer_fefo) {
    allocations = allouerFefo(stocks, quantite, ctx.date);
    if (allocations.length !== d.lignes?.length || allocations.some((a, i) =>
      a.stockId !== d.lignes![i].stock_id || a.quantite !== versMilli(d.lignes![i].quantite)))
      throw new ErreurMetier('La proposition a changé. Redemandez les lots avant de valider.', 409);
  } else if (d.lignes?.length) {
    allocations = d.lignes.map((l) => ({ stockId: l.stock_id, quantite: versMilli(l.quantite) }));
    if (new Set(allocations.map((a) => a.stockId)).size !== allocations.length) throw new ErreurMetier('Lot sélectionné en double');
    if (allocations.reduce((s, a) => s + a.quantite, 0) !== quantite) throw new ErreurMetier('Le total des lots diffère de la quantité demandée');
    for (const a of allocations) {
      const s = stocks.find((x) => x.id === a.stockId);
      if (!s) throw new ErreurMetier('Lot étranger au produit');
      if (statutDluo(s.dluo, ctx.date) === 'EXPIRE') throw new ErreurMetier(`Lot ${s.lot.numero_lot} expiré : sortie interdite`, 409);
    }
    derogation = derogeFefo(stocks as Candidat[], allocations, ctx.date);
    if (derogation && !ctx.peutDeroger) throw new ErreurMetier('Dérogation FEFO réservée au gestionnaire de stock', 403);
    if (derogation && !d.motif_derogation?.trim()) throw new ErreurMetier('Motif de dérogation FEFO obligatoire');
  } else {
    allocations = allouerFefo(stocks as Candidat[], quantite, ctx.date);
  }

  return enregistrerSortie(tx, d, ctx, stocks, allocations, derogation);
});

// Les sorties directes et les remises utilisent le même journal et le même calcul de coût.
export async function enregistrerSortie(tx: Tx, d: Sortie, ctx: Contexte,
  stocks: Awaited<ReturnType<typeof stocksProduit>>, allocations: Allocation[],
  derogation: boolean, demande?: {id: number; reference: string}) {
  const ref = await reference(tx, 'BS', ctx.date);
  for (const a of allocations) {
    const s = stocks.find((x) => x.id === a.stockId)!;
    await ecrire(tx, s, consommer(lire(s), versMilli(s.conditionnement.contenance), a.quantite));
    await tx.mouvement.create({ data: {
      reference: ref, type: 'SORTIE', produit_id: d.produit_id, lot_id: s.lot_id, conditionnement_id: s.conditionnement_id,
      quantite: depuisMilli(a.quantite), source_id: s.emplacement_id, equipement_id: d.equipement_id, demandeur: d.demandeur,
      demande_id: demande?.id, document_ref: demande?.reference,
      motif: derogation ? [d.motif, d.motif_derogation].filter(Boolean).join(' · ') : d.motif, derogation_fefo: derogation,
      prix_unitaire: s.lot.prix_unitaire, utilisateur_id: ctx.userId, created_at: ctx.date,
    } });
  }
  return { reference: ref };
}

async function chargerStock(tx: Tx, stockId: number) {
  const { lot } = await tx.stock.findUniqueOrThrow({ where: { id: stockId }, include: { lot: true } });
  await verrouiller(tx, lot.produit_id);
  // Read again after the lock so the quantities are current.
  return tx.stock.findUniqueOrThrow({ where: { id: stockId }, include: { lot: true, conditionnement: true, reservations: reservationsActives } });
}

export const transfererStock = (d: { stock_id: number; destination_id: number; quantite: number; motif?: string }, ctx: Contexte) =>
  operation(ctx.userId, async (tx) => {
    const s = await chargerStock(tx, d.stock_id);
    if (s.emplacement_id === d.destination_id) throw new ErreurMetier("La destination doit différer de l'origine");
    const q = versMilli(d.quantite);
    const p = transferer(lire(s), versMilli(s.conditionnement.contenance), q);
    await verifierCapacite(tx, d.destination_id, q);
    await ecrire(tx, s, p.reste);
    await ajouter(tx, { lot_id: s.lot_id, emplacement_id: d.destination_id, conditionnement_id: s.conditionnement_id }, p.pleins, p.entame);
    const ref = await reference(tx, 'TR', ctx.date);
    await tx.mouvement.create({ data: {
      reference: ref, type: 'TRANSFERT', produit_id: s.lot.produit_id, lot_id: s.lot_id, conditionnement_id: s.conditionnement_id,
      quantite: d.quantite, source_id: s.emplacement_id, destination_id: d.destination_id, motif: d.motif,
      prix_unitaire: s.lot.prix_unitaire, utilisateur_id: ctx.userId, created_at: ctx.date,
    } });
    return { reference: ref };
  });

/** Return of unused product against a previous exit slip line. */
export const retourner = (d: { mouvement_id: number; emplacement_id: number; quantite: number; motif?: string }, ctx: Contexte) =>
  operation(ctx.userId, async (tx) => {
    const origine = await tx.mouvement.findUniqueOrThrow({ where: { id: d.mouvement_id } });
    if (origine.type !== 'SORTIE') throw new ErreurMetier('Un retour doit se rapporter à une sortie');
    await verrouiller(tx, origine.produit_id);
    const produit = await tx.produit.findUniqueOrThrow({ where:{id:origine.produit_id} });
    if (!produit.actif) throw new ErreurMetier('Produit désactivé.',409);
    // A return line is linked to its exit by "<exit reference>/<movement id>".
    const lien = `${origine.reference}/${origine.id}`;
    const deja = await tx.mouvement.aggregate({ where: { type: 'RETOUR', document_ref: lien }, _sum: { quantite: true } });
    const q = versMilli(d.quantite);
    const restant = versMilli(origine.quantite) - versMilli(deja._sum.quantite ?? 0);
    if (q > restant) throw new ErreurMetier(`Retour maximal : ${depuisMilli(restant)}`, 409);
    await verifierCapacite(tx, d.emplacement_id, q);
    await valoriserAjout(tx, origine.lot_id, q, origine.prix_unitaire);
    // Returned product comes from an opened container.
    await ajouter(tx, { lot_id: origine.lot_id, emplacement_id: d.emplacement_id, conditionnement_id: origine.conditionnement_id }, 0, q);
    const ref = await reference(tx, 'RT', ctx.date);
    await tx.mouvement.create({ data: {
      reference: ref, type: 'RETOUR', produit_id: origine.produit_id, lot_id: origine.lot_id,
      conditionnement_id: origine.conditionnement_id, quantite: d.quantite, destination_id: d.emplacement_id,
      equipement_id: origine.equipement_id, demandeur: origine.demandeur, document_ref: lien, motif: d.motif,
      prix_unitaire: origine.prix_unitaire, utilisateur_id: ctx.userId, created_at: ctx.date,
    } });
    return { reference: ref };
  });

async function ajustement(tx: Tx, s: Awaited<ReturnType<typeof chargerStock>>, delta: number, ref: string, motif: string, ctx: Contexte) {
  const type: TypeMouvement = 'AJUSTEMENT_INVENTAIRE';
  await tx.mouvement.create({ data: {
    reference: ref, type, produit_id: s.lot.produit_id, lot_id: s.lot_id, conditionnement_id: s.conditionnement_id,
    quantite: depuisMilli(Math.abs(delta)), source_id: delta < 0 ? s.emplacement_id : null,
    destination_id: delta > 0 ? s.emplacement_id : null, motif,
    prix_unitaire: s.lot.prix_unitaire, utilisateur_id: ctx.userId, created_at: ctx.date,
  } });
}

/** Disposal of expired or damaged product. */
export const rebuter = (d: { stock_id: number; quantite: number; motif: string }, ctx: Contexte) => operation(ctx.userId, async (tx) => {
  const s = await chargerStock(tx, d.stock_id);
  const q = versMilli(d.quantite);
  await ecrire(tx, s, consommer(lire(s), versMilli(s.conditionnement.contenance), q));
  const ref = await reference(tx, 'RB', ctx.date);
  await ajustement(tx, s, -q, ref, `Rebut : ${d.motif}`, ctx);
  return { reference: ref };
});

/** Approval of a physical count. Refused if stock moved after the counting sheet was created. */
export async function aCompte(tx: Tx, id: number, acteur: number) {
  // Le journal conserve les saisies, y compris après réouverture ou changement de rôle.
  const [ligne] = await tx.$queryRaw<{ present: boolean }[]>`SELECT EXISTS (
    SELECT 1 FROM "Journal" j WHERE j.acteur_id = ${acteur} AND (
      (j.domaine = 'LigneInventaire' AND j.cible_id IN
        (SELECT id FROM "LigneInventaire" WHERE inventaire_id = ${id}))
      OR (j.domaine = 'Inventaire' AND j.cible_id = ${id} AND j.apres->>'statut' = 'SOUMIS')
    )
  ) AS present`;
  return ligne.present;
}

export const validerInventaire = (id: number, ctx: Contexte & { motif?: string }) => operation(ctx.userId, async (tx) => {
  // Conditional update first: only one concurrent approval can succeed (rolled back on error).
  const pris = await tx.inventaire.updateMany({
    where: { id, statut: 'SOUMIS' }, data: { statut: 'VALIDE', valideur_id: ctx.userId, valide_at: new Date() },
  });
  if (pris.count !== 1) throw new ErreurMetier("Seul un inventaire soumis peut être validé", 409);
  if (await aCompte(tx, id, ctx.userId))
    throw new ErreurMetier('Un autre responsable doit valider votre comptage.', 403);
  if (ctx.motif) {
    const auteur = await tx.utilisateur.findUniqueOrThrow({ where: { id: ctx.userId } });
    await tx.journal.create({ data: {
      acteur_id: auteur.id, acteur: auteur.nom, role: auteur.role, domaine: 'Inventaire',
      action: 'Validation exceptionnelle', cible_id: id, cible: 'Inventaire n°' + id, apres: { motif: ctx.motif },
    } });
  }
  // Même ordre pour tous les inventaires : produits, puis emplacements, par ID.
  await tx.$queryRaw`SELECT p.id FROM "Produit" p WHERE p.id IN (
    SELECT l.produit_id FROM "LigneInventaire" i JOIN "Stock" s ON i.stock_id = s.id
    JOIN "Lot" l ON s.lot_id = l.id WHERE i.inventaire_id = ${id}
  ) ORDER BY p.id FOR UPDATE`;
  const lignes = await tx.ligneInventaire.findMany({
    where: { inventaire_id: id }, include: { stock: { include: { lot: true, conditionnement: true, reservations: reservationsActives } } },
  });
  const variations = new Map<number, number>();
  const ajustements = lignes.map((l) => {
    const s = l.stock;
    const actuel = lire(s);
    if (s.version !== l.version_stock || actuel.pleins !== l.theorique_pleins || actuel.entame !== versMilli(l.theorique_entame))
      throw new ErreurMetier(`Le stock du lot ${s.lot.numero_lot} a changé depuis le comptage : refaire l'inventaire`, 409);
    if (l.compte_pleins === null || l.compte_entame === null) throw new ErreurMetier('Comptage incomplet');
    const compte = { pleins: l.compte_pleins, entame: versMilli(l.compte_entame) };
    const contenance = versMilli(s.conditionnement.contenance);
    const delta = total(compte, contenance) - total(actuel, contenance);
    if (s.conditionnement.vrac && compte.pleins)
      throw new ErreurMetier('Les produits en vrac ne peuvent pas avoir de contenants pleins.');
    variations.set(s.emplacement_id, (variations.get(s.emplacement_id) ?? 0) + delta);
    return { s, compte, delta };
  });
  for (const [emplacement, delta] of [...variations].sort(([a], [b]) => a - b)) {
    if (delta > 0) await verifierCapacite(tx, emplacement, delta);
  }
  const ref = await reference(tx, 'INV', ctx.date);
  for (const { s, compte, delta } of ajustements) {
    if (delta === 0 && s.nb_pleins === compte.pleins) continue;
    await ecrire(tx, s, compte);
    if (delta !== 0) await ajustement(tx, s, delta, ref, `Inventaire n°${id}`, ctx);
  }
  return { reference: ref };
});
