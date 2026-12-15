import { prisma } from '../db';
import { JOUR, jourDepot } from '../domain/calendrier';
import { depuisMilli, versMilli } from '../domain/stock';

type Achat = { quantite: number; debut: number; fin: number; livraison: number; recu: Map<number, number> };
type Flux = { jour: number; quantite: number; expiration: number; net: number; sortie: boolean };
export type Serie = { flux: Flux[]; achats: Achat[] };

// Les événements futurs ne servent qu'à étiqueter les observations passées.
// Un lot devient indisponible le lendemain de sa DLUO, une réservation à l'approbation.
export function observations({ flux, achats }: Serie, fin: number) {
  const debut = fin - 25 * 30 + 1;
  const variation = new Map<number, number>();
  const conso = new Map<number, number>();
  const sorties = new Set<number>();
  function ajouter(m: Map<number, number>, j: number, q: number) {
    m.set(j, (m.get(j) ?? 0) + q);
  }
  for (const f of flux) {
    if (f.jour < f.expiration) {
      ajouter(variation, Math.max(debut, f.jour), f.quantite);
      if (f.expiration <= fin) ajouter(variation, Math.max(debut, f.expiration), -f.quantite);
    }
    if (f.net) ajouter(conso, f.jour, f.net);
    if (f.sortie) sorties.add(f.jour);
  }
  const soldes: number[] = [];
  let stock = 0;
  for (let j = debut; j <= fin; j++) {
    stock += variation.get(j) ?? 0;
    soldes.push(stock);
  }
  const exemples = [];
  for (let periode = 0; periode < 24; periode++) {
    const i = (periode + 1) * 30 - 1;
    const date = debut + i;
    let net = 0,
      frequence = 0,
      attendu = 0,
      arrivee = 31;
    for (let j = date - 29; j <= date; j++) {
      net += conso.get(j) ?? 0;
      if (sorties.has(j)) frequence++;
    }
    if (net <= 0 || soldes[i] <= 0) continue;
    for (const a of achats) {
      if (date < a.debut || date >= a.fin || a.livraison <= date || a.livraison > date + 30) continue;
      let reste = a.quantite;
      for (const [jour, q] of a.recu) if (jour <= date) reste -= q;
      if (reste > 0) {
        attendu += reste;
        arrivee = Math.min(arrivee, a.livraison - date);
      }
    }
    const rupture = soldes.slice(i + 1, i + 31).findIndex((s) => s <= 0);
    exemples.push({
      periode,
      libre: depuisMilli(soldes[i]),
      net: depuisMilli(net),
      frequence,
      attendu: depuisMilli(attendu),
      arrivee,
      cible: rupture < 0 ? 0 : rupture < 7 ? 2 : 1,
    });
  }
  return exemples;
}

export async function historiqueIA() {
  const fin = jourDepot(new Date()) - 1;
  const series = new Map<number, Serie>();
  function serie(id: number) {
    if (!series.has(id)) series.set(id, { flux: [], achats: [] });
    return series.get(id)!;
  }
  const expiration = (d: Date | null) => (d ? Math.floor(d.getTime() / JOUR) + 1 : Infinity);
  const [mouvements, reservations, commandes] = await prisma.$transaction(
    [
      prisma.mouvement.findMany({
        select: {
          produit_id: true,
          created_at: true,
          quantite: true,
          type: true,
          source_id: true,
          destination_id: true,
          lot: { select: { dluo: true } },
        },
      }),
      prisma.reservation.findMany({
        select: {
          quantite: true,
          stock: { select: { lot: { select: { produit_id: true, dluo: true } } } },
          demande: { select: { historique: { select: { statut: true, created_at: true } } } },
        },
      }),
      prisma.commande.findMany({
        where: { livraison_prevue: { not: null } },
        select: {
          produit_id: true,
          quantite: true,
          created_at: true,
          annule_at: true,
          livraison_prevue: true,
          receptions: { select: { created_at: true, quantite: true } },
        },
      }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  for (const m of mouvements) {
    const q = versMilli(m.quantite);
    serie(m.produit_id).flux.push({
      jour: jourDepot(m.created_at),
      expiration: expiration(m.lot.dluo),
      quantite: (Number(!!m.destination_id) - Number(!!m.source_id)) * q,
      net: m.type === 'SORTIE' ? q : m.type === 'RETOUR' ? -q : 0,
      sortie: m.type === 'SORTIE',
    });
  }
  for (const r of reservations) {
    for (const h of r.demande.historique) {
      const signe = h.statut === 'APPROUVEE' ? -1 : ['LIVREE', 'ANNULEE'].includes(h.statut) ? 1 : 0;
      if (signe)
        serie(r.stock.lot.produit_id).flux.push({
          jour: jourDepot(h.created_at),
          expiration: expiration(r.stock.lot.dluo),
          quantite: signe * versMilli(r.quantite),
          net: 0,
          sortie: false,
        });
    }
  }
  for (const c of commandes) {
    const recu = new Map<number, number>();
    for (const r of c.receptions) {
      const jour = jourDepot(r.created_at);
      recu.set(jour, (recu.get(jour) ?? 0) + versMilli(r.quantite));
    }
    serie(c.produit_id).achats.push({
      quantite: versMilli(c.quantite),
      debut: jourDepot(c.created_at),
      fin: c.annule_at ? jourDepot(c.annule_at) : Infinity,
      livraison: c.livraison_prevue!.getTime() / JOUR,
      recu,
    });
  }
  return [...series.values()].flatMap((s) => observations(s, fin));
}
