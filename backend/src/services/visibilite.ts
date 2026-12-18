import type { Role } from '@prisma/client';

export function peutVoirMontants(role: Role) {
  return role === 'ADMIN' || role === 'GESTIONNAIRE_STOCK';
}

export function prixVisible<T extends { prix_unitaire: unknown }>(role: Role, ligne: T) {
  if (peutVoirMontants(role)) return ligne;
  const { prix_unitaire, ...reste } = ligne;
  return reste;
}

export function stockVisible<T extends { cout_unitaire: number; valeur: number }>(role: Role, ligne: T) {
  if (peutVoirMontants(role)) return ligne;
  const { cout_unitaire, valeur, ...reste } = ligne;
  return reste;
}
