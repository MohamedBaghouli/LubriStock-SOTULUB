// Pure stock arithmetic. All quantities are integers in thousandths of a base unit
// (mL for L, g for KG) so that no floating point drift can occur.

export type Ligne = { pleins: number; entame: number };
export type Prelevement = { pleins: number; entame: number; reste: Ligne };

export const versMilli = (q: number | string | { toString(): string }): number => Math.round(Number(q.toString()) * 1000);
export const depuisMilli = (m: number): number => m / 1000;

export const total = (l: Ligne, contenance: number): number => l.pleins * contenance + l.entame;

function verifier(l: Ligne, contenance: number, q: number) {
  if (!Number.isInteger(q) || q <= 0) throw new RangeError('La quantité doit être positive');
  if (q > total(l, contenance)) throw new RangeError('Stock insuffisant');
}

/** Consumption: use opened containers first, then open full ones. */
export function consommer(l: Ligne, contenance: number, q: number): Ligne {
  verifier(l, contenance, q);
  if (q <= l.entame) return { pleins: l.pleins, entame: l.entame - q };
  const besoin = q - l.entame;
  const ouverts = Math.ceil(besoin / contenance);
  return { pleins: l.pleins - ouverts, entame: ouverts * contenance - besoin };
}

/** Transfer: move sealed containers as they are, then opened product, and only then open one. */
export function transferer(l: Ligne, contenance: number, q: number): Prelevement {
  verifier(l, contenance, q);
  const pleins = Math.min(Math.floor(q / contenance), l.pleins);
  const entame = q - pleins * contenance;
  const reste =
    entame > 0 ? consommer({ pleins: l.pleins - pleins, entame: l.entame }, contenance, entame)
               : { pleins: l.pleins - pleins, entame: l.entame };
  return { pleins, entame, reste };
}
