// Dates civiles du dépôt, au même format que les colonnes PostgreSQL DATE.
export const aujourdHui = () =>
  new Date(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date()));
export const JOUR = 86_400_000;
export const jourDepot = (date: Date) => Math.floor((date.getTime() + 3_600_000) / JOUR);
