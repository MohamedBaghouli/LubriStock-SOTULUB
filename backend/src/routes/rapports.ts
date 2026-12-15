import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { autoriser } from '../middleware/auth';
import { bilan, comparaison, prevoir } from '../domain/pilotage';
import { JOUR, jourDepot } from '../domain/calendrier';
import { versMilli } from '../domain/stock';
import { detailCommande, resumeCommande } from '../services/commandes';
import { h, ErreurMetier } from '../middleware/errors';
import { listerProduits, listerStocks } from '../services/catalogue';
import { priorites } from '../services/priorites';

export const rapportRoutes = Router();

rapportRoutes.get(
  '/dashboard/priorites',
  h(async (req, res) => {
    res.json(await priorites(req.user));
  }),
);

rapportRoutes.get(
  '/dashboard/alertes',
  h(async (_req, res) => {
    const stock = listerStocks();
    const [stocks, produits] = await Promise.all([stock, listerProduits(stock)]);
    res.json({
      alertes: produits.filter((p) => p.actif && p.niveau !== 'OK'),
      lots_expires: stocks.filter((s) => s.statut === 'EXPIRE'),
      lots_bientot: stocks.filter((s) => s.statut === 'EXPIRE_BIENTOT'),
    });
  }),
);

// Journées civiles du dépôt en Tunisie (UTC+1).
const decalage = 3_600_000;
const periode = z.coerce.number().int().min(1).max(365).default(90);
async function consommation(debut: number, fin: number) {
  const rows = await prisma.mouvement.findMany({
    where: {
      type: { in: ['SORTIE', 'RETOUR'] },
      created_at: {
        gte: new Date(debut * JOUR - decalage),
        lt: new Date((fin + 1) * JOUR - decalage),
      },
    },
    select: {
      created_at: true,
      type: true,
      produit_id: true,
      equipement_id: true,
      quantite: true,
      prix_unitaire: true,
      produit: { select: { designation: true, categorie: true, unite_base: true } },
      equipement: { select: { nom: true, code: true, atelier: true } },
    },
  });
  return rows.map((m) => ({
    jour: jourDepot(m.created_at),
    produitId: m.produit_id,
    machineId: m.equipement_id,
    machine: m.equipement?.nom ?? 'Non affecté',
    code: m.equipement?.code ?? '—',
    atelier: m.equipement?.atelier ?? 'Non affecté',
    produit: m.produit.designation,
    categorie: m.produit.categorie,
    unite: m.produit.unite_base,
    quantite: (m.type === 'SORTIE' ? 1 : -1) * Number(m.quantite),
    cout: (m.type === 'SORTIE' ? 1 : -1) * Number(m.quantite) * Number(m.prix_unitaire),
  }));
}

// Litres and kilograms are never added together: every group key includes the unit.
function grouper<T extends { unite: string; quantite: number; cout: number }>(
  rows: T[],
  cle: (r: T) => string,
) {
  const m = new Map<string, { nom: string; unite: string; quantite: number; cout: number }>();
  for (const r of rows) {
    const k = `${cle(r)}|${r.unite}`;
    const g = m.get(k) ?? { nom: cle(r), unite: r.unite, quantite: 0, cout: 0 };
    g.quantite = Math.round((g.quantite + r.quantite) * 1000) / 1000;
    g.cout += r.cout;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.cout - a.cout);
}

rapportRoutes.get(
  '/dashboard',
  h(async (req, res) => {
    const jours = periode.parse(req.query.jours);
    const fin = jourDepot(new Date());
    const debut = fin - jours + 1;
    const stockDisponible = listerStocks();
    const [stocks, produits, conso] = await Promise.all([
      stockDisponible,
      listerProduits(stockDisponible),
      consommation(debut, fin),
    ]);
    const couts = Array.from({ length: jours }, (_, i) => ({ date: new Date((debut + i) * JOUR), cout: 0 }));
    for (const ligne of conso) couts[ligne.jour - debut].cout += ligne.cout;
    const actifs = produits.filter((p) => p.actif);
    const somme = (u: string) =>
      Math.round(stocks.filter((s) => s.unite === u).reduce((a, s) => a + s.quantite, 0) * 1000) / 1000;
    res.json({
      valeur_stock: stocks.reduce((a, s) => a + s.valeur, 0),
      couts,
      total_l: somme('L'),
      total_kg: somme('KG'),
      alertes: actifs.filter((p) => p.niveau !== 'OK'),
      lots_expires: stocks.filter((s) => s.statut === 'EXPIRE'),
      lots_bientot: stocks.filter((s) => s.statut === 'EXPIRE_BIENTOT'),
      conso_categorie: grouper(conso, (r) => r.categorie),
      top_produits: grouper(conso, (r) => r.produit).slice(0, 5),
      stock_zone: grouper(
        stocks.map((s) => ({ zone: s.zone, unite: s.unite, quantite: s.quantite, cout: s.valeur })),
        (r) => r.zone,
      ),
    });
  }),
);

rapportRoutes.get(
  '/rapports/consommation',
  h(async (req, res) => {
    const fin = jourDepot(new Date());
    res.json(
      grouper(
        await consommation(fin - periode.parse(req.query.jours) + 1, fin),
        (r) => `${r.machine} — ${r.produit}`,
      ),
    );
  }),
);

rapportRoutes.get(
  '/rapports/previsions',
  autoriser('GESTIONNAIRE_STOCK', 'MAGASINIER'),
  h(async (req, res) => {
    const jours = z.coerce
      .number()
      .int()
      .refine((n) => [30, 60, 90].includes(n))
      .default(30)
      .parse(req.query.jours);
    const fin = jourDepot(new Date());
    const [produits, mouvements, bons] = await Promise.all([
      listerProduits(),
      consommation(fin - jours + 1, fin),
      prisma.commande.findMany({ where: { annule_at: null }, include: detailCommande }),
    ]);
    const nets = new Map<number, number>();
    for (const m of mouvements) nets.set(m.produitId, (nets.get(m.produitId) ?? 0) + versMilli(m.quantite));
    const attendus = new Map<number, number>();
    for (const c of bons)
      attendus.set(c.produit_id, (attendus.get(c.produit_id) ?? 0) + versMilli(resumeCommande(c).reste));
    const date = new Date(fin * JOUR);
    res.json(
      produits
        .filter((p) => p.actif)
        .map((p) => ({
          p,
          ...prevoir(p, nets.get(p.id) ?? 0, attendus.get(p.id) ?? 0, jours, date),
        }))
        .sort(
          (a, b) =>
            Number(b.risque) - Number(a.risque) ||
            Number(b.alerte) - Number(a.alerte) ||
            (a.autonomie ?? Infinity) - (b.autonomie ?? Infinity),
        ),
    );
  }),
);

rapportRoutes.get(
  '/rapports/finances',
  autoriser('GESTIONNAIRE_STOCK'),
  h(async (req, res) => {
    const fin = jourDepot(new Date());
    const courant = new Date(fin * JOUR).toISOString().slice(0, 7);
    const mois = z
      .string()
      .regex(/^[12]\d{3}-(0[1-9]|1[0-2])$/)
      .default(courant)
      .parse(req.query.mois);
    if (mois > courant) throw new ErreurMetier('Sélectionnez un mois écoulé ou en cours.');
    const plage = comparaison(mois, fin);
    res.json(bilan(await consommation(plage.precedent, plage.fin), plage));
  }),
);
