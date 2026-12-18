import { Prisma, type Role } from '@prisma/client';
import { prisma } from '../db';
import { aujourdHui } from '../domain/calendrier';
import { ErreurMetier } from '../middleware/errors';

type Tx = Prisma.TransactionClient;
export const modules = ['Utilisateur','Produit','Fournisseur','Equipement','Demande','Commande','Devis','Inventaire','Intervention','Notification'] as const;
export type Module = typeof modules[number];
export const lecture: Record<Role, readonly Module[]> = {
  ADMIN: modules,
  GESTIONNAIRE_STOCK: modules.filter(m => m !== 'Utilisateur'),
  MAGASINIER: ['Produit','Fournisseur','Commande','Inventaire','Demande','Notification'],
  MAINTENANCE: ['Produit','Equipement','Intervention','Demande','Notification'],
};
const edition: Record<Role, readonly Module[]> = {
  ADMIN: ['Commande','Devis','Inventaire','Demande','Intervention'],
  GESTIONNAIRE_STOCK: ['Produit','Fournisseur','Commande','Devis','Inventaire','Demande'],
  MAGASINIER: [],
  MAINTENANCE: ['Equipement','Intervention','Demande'],
};

export async function classerDevisExpires() {
  await prisma.$executeRaw`
    INSERT INTO "Archive" (module,source_id,reference,libelle,statut,motif,archivee_le)
    SELECT module,source_id,reference,libelle,statut,statut,date_source FROM sources_archives s
    WHERE module='Devis' AND statut='EXPIRE' AND NOT EXISTS
      (SELECT 1 FROM "Archive" a WHERE a.module='Devis' AND a.source_id=s.source_id AND a.statut='EXPIRE')
    ON CONFLICT DO NOTHING`;
}

// Les lectures historiques et les calculs continuent à inclure les dossiers archivés.
export async function marquerArchives<T extends { id: number }>(module: Module, lignes: T[]) {
  if (module === 'Devis') await classerDevisExpires();
  const ids = new Set((await prisma.archive.findMany({
    where: { module, restauree_le: null }, select: { source_id: true },
  })).map(a => a.source_id));
  return lignes.map(l => ({ ...l, archive: ids.has(l.id) }));
}

export async function exigerActif(tx: Tx, type: 'Fournisseur' | 'Equipement', id?: number | null) {
  if (!id) return;
  const resultat = type === 'Fournisseur'
    ? await tx.$queryRaw<{ actif: boolean }[]>`SELECT actif FROM "Fournisseur" WHERE id=${id} FOR SHARE`
    : await tx.$queryRaw<{ actif: boolean }[]>`SELECT actif FROM "Equipement" WHERE id=${id} FOR SHARE`;
  if (!resultat[0]?.actif) throw new ErreurMetier('Référence inactive ou introuvable.', 409);
}

const tables = {
  Produit: Prisma.sql`"Produit"`, Fournisseur: Prisma.sql`"Fournisseur"`, Equipement: Prisma.sql`"Equipement"`,
};
type Fiche = keyof typeof tables;

// Même règle pour les cases de la liste (une requête) et la validation sous verrou.
async function retraitsPossibles(tx: Tx, type: Fiche, id?: number) {
  const conditions = [Prisma.sql`f.actif`];
  if (id !== undefined) conditions.push(Prisma.sql`f.id = ${id}`);
  if (type === 'Produit') conditions.push(Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "Lot" l JOIN "Stock" s ON s.lot_id=l.id WHERE l.produit_id=f.id
    AND (s.nb_pleins>0 OR s.quantite_entamee>0 OR EXISTS (
      SELECT 1 FROM "LigneInventaire" li JOIN "Inventaire" i ON i.id=li.inventaire_id
      WHERE li.stock_id=s.id AND i.statut IN ('BROUILLON','SOUMIS')
    )))`);
  if (type === 'Fournisseur') conditions.push(Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "Produit" WHERE fournisseur_id=f.id AND actif)`);
  if (type !== 'Fournisseur') {
    const cle = type === 'Produit' ? Prisma.sql`produit_id` : Prisma.sql`equipement_id`;
    conditions.push(
      Prisma.sql`NOT EXISTS (SELECT 1 FROM "Intervention" WHERE ${cle}=f.id AND statut='PLANIFIEE')`,
      Prisma.sql`NOT EXISTS (SELECT 1 FROM "Demande" WHERE ${cle}=f.id AND statut IN ('EN_ATTENTE','APPROUVEE','PRETE'))`,
    );
  }
  if (type !== 'Equipement') {
    const cle = type === 'Produit' ? Prisma.sql`produit_id` : Prisma.sql`fournisseur_id`;
    conditions.push(
      Prisma.sql`NOT EXISTS (SELECT 1 FROM "Devis" WHERE ${cle}=f.id AND decision_at IS NULL AND validite>=${aujourdHui()})`,
      Prisma.sql`NOT EXISTS (SELECT 1 FROM "Commande" c WHERE c.${cle}=f.id AND c.annule_at IS NULL
        AND c.quantite > COALESCE((SELECT sum(quantite) FROM "Mouvement" WHERE commande_id=c.id),0))`,
    );
  }
  const lignes = await tx.$queryRaw<{id:number}[]>`SELECT f.id FROM ${tables[type]} f WHERE ${Prisma.join(conditions,' AND ')}`;
  return new Set(lignes.map(l => l.id));
}

export async function avecArchivage<T extends {id:number}>(type: Fiche, role: Role, lignes: T[]) {
  if (!edition[role].includes(type)) return lignes;
  const ids = await retraitsPossibles(prisma, type);
  return lignes.map(l => ({ ...l, archivable: ids.has(l.id) }));
}

export async function verifierRetrait(tx: Tx, type: Fiche, id: number) {
  if (!(await retraitsPossibles(tx, type, id)).has(id))
    throw new ErreurMetier('Archivage impossible : stock ou opération en cours.', 409);
}

type Acteur = Express.Request['user'];
type Source = { reference: string; libelle: string; statut: string; personne_id: number | null };
export async function archiverDossier(tx: Tx, user: Acteur, module: Module, id: number, commentaire: string) {
  if (!edition[user.role].includes(module) || module === 'Notification' || module === 'Utilisateur')
    throw new ErreurMetier('Accès refusé', 403);
  if (module === 'Produit' || module === 'Equipement' || module === 'Fournisseur') {
    const table = tables[module];
    const rows = await tx.$queryRaw<unknown[]>`SELECT id FROM ${table} WHERE id=${id} AND actif FOR UPDATE`;
    if (!rows.length) throw new ErreurMetier('Dossier indisponible.', 409);
    await verifierRetrait(tx, module, id);
    await tx.$queryRaw`SELECT set_config('lubri.motif_archive', ${commentaire}, true)`;
    await tx.$executeRaw`UPDATE ${table} SET actif=false WHERE id=${id}`;
  } else {
    const [s] = await tx.$queryRaw<Source[]>`SELECT reference,libelle,statut,personne_id FROM sources_archives
      WHERE module=${module} AND source_id=${id} AND statut IN ('LIVREE','VALIDE','ACCEPTE','REALISEE')`;
    if (!s || (module === 'Demande' && user.role === 'MAINTENANCE' && s.personne_id !== user.id))
      throw new ErreurMetier('Dossier indisponible.', 409);
    const n = await tx.$executeRaw`INSERT INTO "Archive"
      (module,source_id,reference,libelle,statut,motif,commentaire,personne_id,acteur_id,acteur,role,archivee_le)
      VALUES (${module},${id},${s.reference},${s.libelle},${s.statut},'MANUEL',${commentaire},${s.personne_id},
      ${user.id},${user.nom},${user.role}::"Role",now() AT TIME ZONE 'UTC') ON CONFLICT DO NOTHING`;
    if (!n) throw new ErreurMetier('Dossier déjà archivé.',409);
  }
  return tx.archive.findFirstOrThrow({ where: { module, source_id: id, restauree_le: null, supprimee_le: null } });
}
