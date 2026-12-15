import { jourDepot } from './calendrier';
// FEFO (First Expired, First Out) and expiry / threshold rules.
export const JOURS_ALERTE_DLUO = 90;
export type StatutDluo = 'OK' | 'EXPIRE_BIENTOT' | 'EXPIRE';
export type NiveauStock = 'OK' | 'ALERTE' | 'SECURITE';

const JOUR = 86_400_000;
const jourUtc = (d: Date) => Math.floor(d.getTime() / JOUR);

export function joursRestants(dluo: Date | null, maintenant = new Date()): number | null {
  return dluo ? jourUtc(dluo) - jourDepot(maintenant) : null;
}

/** A lot remains usable on its DLUO day and is expired from the following day. */
export function statutDluo(dluo: Date | null, maintenant = new Date()): StatutDluo {
  const j = joursRestants(dluo, maintenant);
  if (j === null) return 'OK';
  if (j < 0) return 'EXPIRE';
  return j <= JOURS_ALERTE_DLUO ? 'EXPIRE_BIENTOT' : 'OK';
}

export function niveauStock(quantite: number, seuil: number, securite: number): NiveauStock {
  if (quantite <= securite) return 'SECURITE';
  return quantite <= seuil ? 'ALERTE' : 'OK';
}

export type Candidat = { stockId: number; dluo: Date | null; dateReception: Date; disponible: number };
export type Allocation = { stockId: number; quantite: number };

/** Usable stock rows, earliest DLUO first (no DLUO last), then oldest reception. */
export function trierFefo<T extends Candidat>(candidats: T[], maintenant = new Date()): T[] {
  return candidats
    .filter((c) => c.disponible > 0 && statutDluo(c.dluo, maintenant) !== 'EXPIRE')
    .sort(
      (a, b) =>
        (a.dluo?.getTime() ?? Infinity) - (b.dluo?.getTime() ?? Infinity) ||
        a.dateReception.getTime() - b.dateReception.getTime() ||
        a.stockId - b.stockId,
    );
}

export function allouerFefo(candidats: Candidat[], quantite: number, maintenant = new Date()): Allocation[] {
  const allocations: Allocation[] = [];
  let reste = quantite;
  for (const c of trierFefo(candidats, maintenant)) {
    if (reste === 0) break;
    const pris = Math.min(reste, c.disponible);
    allocations.push({ stockId: c.stockId, quantite: pris });
    reste -= pris;
  }
  if (reste > 0) throw new RangeError('Stock utilisable insuffisant (les lots expirés sont exclus)');
  return allocations;
}

/** True when a manual choice skips an earlier-expiring lot. Rows sharing a DLUO are equivalent. */
export function derogeFefo(candidats: Candidat[], choix: Allocation[], maintenant = new Date()): boolean {
  const cle = (c: Candidat) => c.dluo?.getTime() ?? Infinity;
  const pris = new Map<number, number>();
  for (const a of choix) pris.set(a.stockId, (pris.get(a.stockId) ?? 0) + a.quantite);
  const tries = trierFefo(candidats, maintenant);
  const derniere = Math.max(...tries.filter((c) => pris.has(c.stockId)).map(cle));
  return tries.some((c) => cle(c) < derniere && (pris.get(c.stockId) ?? 0) < c.disponible);
}
