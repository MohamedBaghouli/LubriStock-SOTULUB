// Dates civiles du dépôt, au même format que les colonnes PostgreSQL DATE.
export const aujourdHui = () =>
  new Date(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date()));
export const JOUR = 86_400_000;
export function plageDuJour() {
  const debut = aujourdHui().getTime() - 3_600_000;
  return { gte: new Date(debut), lt: new Date(debut + JOUR) };
}
export const jourDepot = (date: Date) => Math.floor((date.getTime() + 3_600_000) / JOUR);
