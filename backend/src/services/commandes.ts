import { aujourdHui, JOUR, jourDepot } from '../domain/calendrier';
import { Prisma } from '@prisma/client';
import { depuisMilli, versMilli } from '../domain/stock';
import { ErreurMetier } from '../middleware/errors';

export const detailCommande = {
  produit: { select: { code: true, designation: true, unite_base: true } },
  fournisseur: { select: { nom: true } },
  createur: { select: { nom: true } },
  devis: { select: { reference: true } },
  receptions: { select: { reference: true, document_ref: true, quantite: true, created_at: true } },
} satisfies Prisma.CommandeInclude;

export function resumeCommande(c: Prisma.CommandeGetPayload<{ include: typeof detailCommande }>) {
  const recu = c.receptions.reduce((n, m) => n + versMilli(m.quantite), 0);
  const reste = versMilli(c.quantite) - recu;
  const fin =
    reste === 0
      ? Math.max(...c.receptions.map((r) => jourDepot(r.created_at)))
      : aujourdHui().getTime() / JOUR;
  const retard =
    c.livraison_prevue && !c.annule_at ? Math.max(0, fin - c.livraison_prevue.getTime() / JOUR) : null;
  return {
    retard,
    ...c,
    quantite: Number(c.quantite),
    prix_unitaire: Number(c.prix_unitaire),
    recu: depuisMilli(recu),
    reste: c.annule_at ? 0 : depuisMilli(reste),
    statut: c.annule_at ? 'ANNULEE' : reste === 0 ? 'LIVREE' : recu ? 'PARTIELLE' : 'OUVERTE',
  };
}

// Réception et clôture se disputent le même verrou. Relire le solde après l'attente.
export async function commandeOuverte(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT id FROM "Commande" WHERE id = ${id} FOR UPDATE`;
  const c = resumeCommande(await tx.commande.findUniqueOrThrow({ where: { id }, include: detailCommande }));
  if (!c.reste) throw new ErreurMetier('Commande déjà clôturée.', 409);
  return c;
}
