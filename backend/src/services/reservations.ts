import type { Prisma } from '@prisma/client';
import { versMilli } from '../domain/stock';

export const reservationsActives = {
  where: { demande: { statut: { in: ['APPROUVEE', 'PRETE'] } } },
  select: { quantite: true },
} satisfies Prisma.ReservationFindManyArgs;

export const reserveMilli = (s: { reservations: { quantite: Prisma.Decimal }[] }) =>
  s.reservations.reduce((n, r) => n + versMilli(r.quantite), 0);
