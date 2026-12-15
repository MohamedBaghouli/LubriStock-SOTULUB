import { PrismaClient, type Prisma } from '@prisma/client';
export const prisma = new PrismaClient();

// L'identifiant ne survit ni au commit ni à un retour de la connexion au pool.
export function operation<T>(acteur: number, executer: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('lubri.acteur', ${String(acteur)}, true)`;
      return executer(tx);
    },
    { timeout: 15_000 },
  );
}
