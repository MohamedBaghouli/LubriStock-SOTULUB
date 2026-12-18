import { exigerActif } from './archives';
import { Prisma, type EtatDemande, type Role } from '@prisma/client';
import { prisma, operation } from '../db';
import { allouerFefo, statutDluo } from '../domain/fefo';
import { versMilli, depuisMilli } from '../domain/stock';
import { ErreurMetier } from '../middleware/errors';
import { enregistrerSortie, stocksProduit, verrouiller } from './mouvements';

type Acteur = { id: number; role: Role };
export type Besoin = { produit_id: number; equipement_id: number; quantite: number; motif: string };
type Tx = Prisma.TransactionClient;
const nom = { select: { nom: true } };
const detail = {
  demandeur: nom,
  produit: { select: { code: true, designation: true, unite_base: true } },
  equipement: { select: { code: true, nom: true, atelier: true } },
  historique: { include: { auteur: nom }, orderBy: { id: 'asc' } },
  reservations: {
    include: {
      stock: {
        select: {
          lot: { select: { numero_lot: true, dluo: true } },
          emplacement: { select: { code: true } },
          conditionnement: { select: { libelle: true } },
        },
      },
    },
  },
  sorties: { select: { reference: true }, take: 1 },
} satisfies Prisma.DemandeInclude;

export function referenceDemande(d: { id: number; created_at: Date }) {
  const annee = d.created_at.toLocaleDateString('fr-TN', { timeZone: 'Africa/Tunis', year: 'numeric' });
  return 'DEM-' + annee + '-' + String(d.id).padStart(6, '0');
}

function presenter(d: Prisma.DemandeGetPayload<{ include: typeof detail }>) {
  const { reservations, sorties, ...reste } = d;
  return {
    ...reste,
    reference: referenceDemande(d),
    quantite: Number(d.quantite),
    bon: sorties[0]?.reference ?? null,
    lots: reservations.map((r) => ({
      lot: r.stock.lot.numero_lot,
      dluo: r.stock.lot.dluo,
      emplacement: r.stock.emplacement.code,
      conditionnement: r.stock.conditionnement.libelle,
      quantite: Number(r.quantite),
      expire: statutDluo(r.stock.lot.dluo) === 'EXPIRE',
    })),
  };
}

export function filtreDemandes(user: Acteur): Prisma.DemandeWhereInput {
  return user.role === 'MAINTENANCE'
    ? { demandeur_id: user.id }
    : user.role === 'MAGASINIER'
      ? { statut: { in: ['APPROUVEE', 'PRETE', 'LIVREE'] } }
      : {};
}

export async function demandesVisibles(user: Acteur) {
  const where = filtreDemandes(user);
  return (await prisma.demande.findMany({ where, include: detail, orderBy: { id: 'desc' } })).map(presenter);
}

async function verifierProduit(tx: Tx, id: number) {
  await verrouiller(tx, id);
  const p = await tx.produit.findUniqueOrThrow({ where: { id } });
  if (!p.actif) throw new ErreurMetier('Produit désactivé.', 409);
}

export function creerDemande(user: Acteur, besoin: Besoin & { intervention_id?: number }) {
  return operation(user.id, async (tx) => {
    if (besoin.intervention_id) {
      const id = besoin.intervention_id;
      await tx.$queryRaw`SELECT id FROM "Intervention" WHERE id = ${id} FOR UPDATE`;
      const i = await tx.intervention.findUniqueOrThrow({ where: { id } });
      if (
        i.statut !== 'PLANIFIEE' ||
        i.equipement_id !== besoin.equipement_id ||
        i.produit_id !== besoin.produit_id
      )
        throw new ErreurMetier(
          'Le produit et la machine doivent correspondre à une intervention planifiée.',
          409,
        );
      if (
        await tx.demande.count({ where: { intervention_id: id, statut: { notIn: ['ANNULEE', 'REFUSEE'] } } })
      )
        throw new ErreurMetier('Une demande existe déjà pour cette intervention.', 409);
    }
    await verifierProduit(tx, besoin.produit_id);
    await exigerActif(tx, 'Equipement', besoin.equipement_id);
    const d = await tx.demande.create({
      data: {
        ...besoin,
        demandeur_id: user.id,
        historique: { create: { auteur_id: user.id, statut: 'EN_ATTENTE' } },
      },
      include: detail,
    });
    return presenter(d);
  });
}

type Operation =
  | { action: 'modifier'; besoin: Besoin }
  | { action: 'refuser' | 'liberer'; motif: string }
  | { action: 'annuler' | 'approuver' | 'preparer' | 'remettre' };
const transitions: Record<Operation['action'], { depuis: EtatDemande[]; vers: EtatDemande }> = {
  modifier: { depuis: ['EN_ATTENTE'], vers: 'EN_ATTENTE' },
  annuler: { depuis: ['EN_ATTENTE'], vers: 'ANNULEE' },
  refuser: { depuis: ['EN_ATTENTE'], vers: 'REFUSEE' },
  approuver: { depuis: ['EN_ATTENTE'], vers: 'APPROUVEE' },
  preparer: { depuis: ['APPROUVEE'], vers: 'PRETE' },
  remettre: { depuis: ['PRETE'], vers: 'LIVREE' },
  liberer: { depuis: ['APPROUVEE', 'PRETE'], vers: 'ANNULEE' },
};

export function traiterDemande(user: Acteur, id: number, version: number, op: Operation) {
  return operation(user.id, async (tx) => {
    // Deux décisions simultanées sur la même version ne doivent jamais réussir.
    await tx.$queryRaw`SELECT id FROM "Demande" WHERE id = ${id} FOR UPDATE`;
    const d = await tx.demande.findUniqueOrThrow({
      where: { id },
      include: { demandeur: nom, reservations: true },
    });
    if ((op.action === 'modifier' || op.action === 'annuler') && d.demandeur_id !== user.id)
      throw new ErreurMetier('Seul le demandeur peut effectuer cette action.', 403);
    if (op.action === 'approuver' && d.demandeur_id === user.id)
      throw new ErreurMetier('Un autre gestionnaire doit approuver votre demande.', 403);
    const { depuis, vers } = transitions[op.action];
    if (d.version !== version || !depuis.includes(d.statut))
      throw new ErreurMetier('La demande a changé. Actualisez la liste avant de continuer.', 409);

    if (op.action === 'modifier') {
      if (
        d.intervention_id &&
        (op.besoin.produit_id !== d.produit_id || op.besoin.equipement_id !== d.equipement_id)
      )
        throw new ErreurMetier('La machine et le produit sont liés à une intervention.', 409);
      await verifierProduit(tx, op.besoin.produit_id);
      await exigerActif(tx, 'Equipement', op.besoin.equipement_id);
    }
    if (op.action === 'liberer') await verrouiller(tx, d.produit_id);
    if (op.action === 'approuver' || op.action === 'preparer' || op.action === 'remettre') {
      await verifierProduit(tx, d.produit_id);
      await exigerActif(tx, 'Equipement', d.equipement_id);
    }

    // Le passage à LIVREE libère cette réservation uniquement dans la transaction courante.
    // Toute erreur annule aussi le changement de statut et la ligne d’historique.
    await tx.demande.update({
      where: { id },
      data: {
        ...(op.action === 'modifier' ? op.besoin : {}),
        version: { increment: 1 },
        statut: vers,
        vue_par_demandeur: user.id === d.demandeur_id,
        historique: {
          create: {
            auteur_id: user.id,
            statut: vers,
            commentaire: 'motif' in op ? op.motif : op.action === 'modifier' ? 'Demande modifiée' : null,
          },
        },
      },
    });
    if (op.action === 'approuver') {
      const lignes = allouerFefo(await stocksProduit(tx, d.produit_id), versMilli(d.quantite));
      await tx.reservation.createMany({
        data: lignes.map((l) => ({
          demande_id: id,
          stock_id: l.stockId,
          quantite: depuisMilli(l.quantite),
        })),
      });
    }
    if (op.action === 'preparer' || op.action === 'remettre') {
      const stocks = await stocksProduit(tx, d.produit_id);
      const lignes = d.reservations.map((r) => ({ stockId: r.stock_id, quantite: versMilli(r.quantite) }));
      if (lignes.reduce((n, l) => n + l.quantite, 0) !== versMilli(d.quantite))
        throw new ErreurMetier('Réservation incomplète.', 409);
      for (const l of lignes) {
        const s = stocks.find((x) => x.id === l.stockId);
        if (!s || statutDluo(s.dluo) === 'EXPIRE')
          throw new ErreurMetier(
            'Lot indisponible ou expiré. Le gestionnaire doit libérer la réservation.',
            409,
          );
        if (op.action === 'remettre' && s.disponible < l.quantite)
          throw new ErreurMetier('Quantité réservée indisponible.', 409);
      }
      if (op.action === 'remettre')
        await enregistrerSortie(
          tx,
          {
            produit_id: d.produit_id,
            quantite: Number(d.quantite),
            equipement_id: d.equipement_id,
            demandeur: d.demandeur.nom,
          },
          { userId: user.id },
          stocks,
          lignes,
          false,
          { id, reference: referenceDemande(d) },
        );
    }
    return presenter(await tx.demande.findUniqueOrThrow({ where: { id }, include: detail }));
  });
}
