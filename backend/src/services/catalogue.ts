import type { Prisma } from '@prisma/client';
// Read models: stock rows with status, and per-product totals with alert level.
import { reservationsActives, reserveMilli } from './reservations';
import { prisma } from '../db';
import { total, versMilli, depuisMilli } from '../domain/stock';
import { statutDluo, joursRestants, niveauStock } from '../domain/fefo';

export async function listerStocks(db: Prisma.TransactionClient = prisma) {
  const rows = await db.stock.findMany({
    include: { lot: { include: { produit: true } }, emplacement: true, conditionnement: true, reservations: reservationsActives },
  });
  return rows
    .map((s) => {
      const entame = versMilli(s.quantite_entamee);
      const quantite = depuisMilli(total({ pleins: s.nb_pleins, entame }, versMilli(s.conditionnement.contenance)));
      return {
        id: s.id, lot_id: s.lot_id, numero_lot: s.lot.numero_lot, date_fabrication: s.lot.date_fabrication,
        dluo: s.lot.dluo, jours: joursRestants(s.lot.dluo), statut: statutDluo(s.lot.dluo),
        produit_id: s.lot.produit_id, code: s.lot.produit.code, designation: s.lot.produit.designation,
        categorie: s.lot.produit.categorie, unite: s.lot.produit.unite_base,
        emplacement_id: s.emplacement_id, emplacement: s.emplacement.code, zone: s.emplacement.zone,
        conditionnement_id: s.conditionnement_id, conditionnement: s.conditionnement.libelle, vrac: s.conditionnement.vrac,
        nb_pleins: s.nb_pleins, quantite_entamee: depuisMilli(entame), quantite,
        reserve: depuisMilli(reserveMilli(s)), libre: depuisMilli(versMilli(quantite) - reserveMilli(s)),
        cout_unitaire: Number(s.lot.prix_unitaire), valeur: Number(s.lot.prix_unitaire.mul(quantite)),
      };
    })
    .filter((s) => s.quantite > 0)
    .sort((a, b) => (a.dluo?.getTime() ?? Infinity) - (b.dluo?.getTime() ?? Infinity));
}

/** Thresholds are compared with USABLE stock: expired quantities do not count. */
export async function listerProduits(stockDisponible = listerStocks(), db: Prisma.TransactionClient = prisma) {
  const [produits, stocks] = await Promise.all([
    db.produit.findMany({ include: { fournisseur: true }, orderBy: { code: 'asc' } }),
    stockDisponible,
  ]);
  const parProduit = new Map<number, typeof stocks>();
  for (const s of stocks) {
    if (!parProduit.has(s.produit_id)) parProduit.set(s.produit_id, []);
    parProduit.get(s.produit_id)!.push(s);
  }
  return produits.map((p) => {
    const lignes = parProduit.get(p.id) ?? [];
    const somme = (l: typeof lignes) => depuisMilli(l.reduce((a, s) => a + versMilli(s.quantite), 0));
    const quantite = somme(lignes.filter((s) => s.statut !== 'EXPIRE'));
    const reserve = lignes.filter(s => s.statut !== 'EXPIRE').reduce((n,s) => n + versMilli(s.reserve), 0);
    const seuils = { seuil_alerte: Number(p.seuil_alerte), stock_securite: Number(p.stock_securite), stock_cible: Number(p.stock_cible) };
    return {
      ...p, ...seuils, prix_unitaire: Number(p.prix_unitaire), fournisseur: p.fournisseur?.nom ?? null,
      delai_livraison_jours: p.fournisseur?.delai_livraison_jours ?? null,
      reserve: depuisMilli(reserve), libre: depuisMilli(versMilli(quantite) - reserve),
      quantite, quantite_expiree: somme(lignes.filter((s) => s.statut === 'EXPIRE')),
      niveau: niveauStock(quantite, seuils.seuil_alerte, seuils.stock_securite),
    };
  });
}
