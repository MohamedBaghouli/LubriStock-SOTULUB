import type { Notification, Prisma, Role } from '@prisma/client';
import { prisma } from '../db';
import { aujourdHui, JOUR } from '../domain/calendrier';
import { listerProduits, listerStocks } from './catalogue';
import { referenceDemande } from './demandes';

type Tx = Prisma.TransactionClient;
type Avis = Omit<Notification, 'id' | 'created_at' | 'destinataire_id' | 'role' | 'version' | 'vue_le'> &
  { version?: number; vue_le?: Date; etat: string; roles?: Role[]; personnel?: number };

// La réconciliation et les déplacements entre tables ne doivent jamais se croiser.
export function transactionNotifications<T>(action: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7710010)`;
    return action(tx);
  }, { timeout: 15000 });
}

async function signaux(tx: Tx) {
  const actifs: Avis[] = [];
  const stocks = await listerStocks(tx);
  const produits = await listerProduits(Promise.resolve(stocks), tx);
  for (const p of produits) {
    if (!p.actif || p.niveau === 'OK') continue;
    const critique = p.niveau === 'SECURITE';
    actifs.push({
      categorie: 'STOCK', source_id: p.id, etat: p.niveau, priorite: critique ? 'CRITIQUE' : 'IMPORTANTE',
      titre: critique ? 'Stock critique' : 'Stock bas',
      message: `${p.designation} · ${p.quantite} ${p.unite_base} disponibles · Seuil ${p.seuil_alerte} ${p.unite_base}`,
      lien: '#/catalogue?produit=' + p.id,
    });
  }
  for (const s of stocks) {
    if (s.statut === 'OK') continue;
    const expire = s.statut === 'EXPIRE';
    actifs.push({
      categorie: 'LOT', source_id: s.id, etat: s.statut, priorite: expire ? 'CRITIQUE' : 'IMPORTANTE',
      titre: (expire ? 'Lot expiré · ' : 'Lot à échéance · ') + s.numero_lot,
      message: [s.designation, s.emplacement, s.dluo?.toLocaleDateString('fr-FR', { timeZone: 'UTC' })].join(' · '),
      lien: '#/lots?lot=' + s.id,
    });
  }
  const jour = aujourdHui();
  const interventions = await tx.intervention.findMany({
    where: { statut: 'PLANIFIEE', echeance: { lte: new Date(+jour + 7 * JOUR) } },
    include: { equipement: { select: { nom: true } } },
  });
  for (const i of interventions) {
    const retard = i.echeance < jour;
    actifs.push({
      categorie: 'MAINTENANCE', source_id: i.id, etat: i.version + '-' + retard,
      roles: ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAINTENANCE'],
      priorite: retard ? 'CRITIQUE' : 'INFO', titre: retard ? 'Intervention en retard' : 'Intervention prévue',
      message: [i.equipement.nom, i.operation, i.echeance.toLocaleDateString('fr-FR', { timeZone: 'UTC' })].join(' · '),
      lien: '#/maintenance?intervention=' + i.id,
    });
  }
  const demandes = await tx.demande.findMany({
    where: { OR: [{ statut: { in: ['EN_ATTENTE', 'APPROUVEE', 'PRETE'] } }, { vue_par_demandeur: false }] },
    include: { produit: { select: { designation: true } } },
  });
  const titres = {
    EN_ATTENTE: 'Demande à examiner', APPROUVEE: 'Demande à préparer', PRETE: 'Demande à remettre',
    REFUSEE: 'Demande refusée', ANNULEE: 'Réservation annulée', LIVREE: 'Remise effectuée',
  };
  for (const d of demandes) {
    const ref = referenceDemande(d);
    const avis: Avis = {
      categorie: 'DEMANDE', source_id: d.id, version: d.version, etat: String(d.version),
      priorite: 'IMPORTANTE', titre: titres[d.statut], message: ref + ' · ' + d.produit.designation,
      lien: '#/demandes?ref=' + encodeURIComponent(ref),
    };
    if (d.statut === 'EN_ATTENTE') actifs.push({ ...avis, roles: ['GESTIONNAIRE_STOCK'] });
    if (d.statut === 'APPROUVEE' || d.statut === 'PRETE') actifs.push({ ...avis, roles: ['MAGASINIER'] });
    if (['EN_ATTENTE', 'APPROUVEE', 'PRETE'].includes(d.statut)) {
      actifs.push({ ...avis, roles: ['ADMIN'], priorite: 'INFO',
        titre: d.statut === 'EN_ATTENTE' ? 'Demande en attente' : d.statut === 'APPROUVEE' ? 'Demande approuvée' : 'Demande prête' });
    }
    if (d.statut !== 'EN_ATTENTE' && (!d.vue_par_demandeur || d.statut === 'PRETE' || d.statut === 'APPROUVEE')) {
      actifs.push({ ...avis, personnel: d.demandeur_id, roles: ['MAINTENANCE'],
        titre: d.statut === 'APPROUVEE' ? 'Demande approuvée' : d.statut === 'PRETE' ? 'Demande à retirer' : avis.titre,
        vue_le: d.vue_par_demandeur ? new Date() : undefined, priorite: d.statut === 'PRETE' ? 'IMPORTANTE' : 'INFO' });
    }
  }
  return actifs;
}

export async function archiver(tx: Tx, lignes: Notification[], motif: 'RESOLUE' | 'MASQUEE') {
  if (!lignes.length) return;
  await tx.notificationArchive.createMany({ data: lignes.map(n => ({ ...n, motif })) });
  await tx.notification.deleteMany({ where: { id: { in: lignes.map(n => n.id) } } });
}

async function synchroniser(tx: Tx) {
  const utilisateurs = await tx.utilisateur.findMany({ where: { actif: true }, select: { id: true, role: true } });
  const signauxActifs = await signaux(tx);
  const attendus = new Map<string, Omit<Prisma.NotificationCreateManyInput, 'id'> & { cle: string }>();
  for (const u of utilisateurs) {
    for (const { roles, personnel, etat, ...avis } of signauxActifs) {
      if ((roles && !roles.includes(u.role)) || (personnel && personnel !== u.id)) continue;
      const cle = [u.id, u.role, avis.categorie, avis.source_id, etat].join('/');
      attendus.set(cle, { ...avis, cle, destinataire_id: u.id, role: u.role });
    }
  }
  const precedents = await tx.notificationSignal.findMany();
  const termines: number[] = [];
  const visibles = new Map((await tx.notification.findMany()).map(n => [n.id, n]));
  const masques = new Map((await tx.notificationArchive.findMany({
    where: { motif: 'MASQUEE' }, select: { id: true, titre: true, message: true },
  })).map(n => [n.id, n]));
  for (const { cle, id } of precedents) {
    const avis = attendus.get(cle);
    if (!avis) termines.push(id);
    else {
      const n = visibles.get(id) ?? masques.get(id);
      if (n && (n.message !== avis.message || n.titre !== avis.titre)) {
        const miseAJour = { where: { id }, data: { message: avis.message, titre: avis.titre } };
        if (masques.has(id)) await tx.notificationArchive.update(miseAJour);
        else await tx.notification.update(miseAJour);
      }
      attendus.delete(cle);
    }
  }
  if (termines.length) {
    const where = { id: { in: termines } };
    await archiver(tx, await tx.notification.findMany({ where }), 'RESOLUE');
    await tx.notificationArchive.updateMany({ where: { ...where, motif: 'MASQUEE' }, data: { motif: 'RESOLUE' } });
    await tx.notificationSignal.deleteMany({ where });
  }
  if (!attendus.size) return;
  const nouveaux = await tx.notificationSignal.createManyAndReturn({
    data: [...attendus.values()].map(({ cle, destinataire_id }) => ({ cle, destinataire_id })),
  });
  await tx.notification.createMany({ data: nouveaux.map(({ id, cle }) => {
    const { cle: _, ...avis } = attendus.get(cle)!;
    return { id, ...avis };
  }) });
}

// Mutualiser les lectures simultanées de la cloche et de la page.
let derniere = 0;
let enCours: Promise<void> | undefined;
let relancer = false;

export function actualiserNotifications(force = false): Promise<void> {
  if (enCours) {
    if (force) relancer = true;
    return enCours;
  }
  if (!force && Date.now() - derniere < 15000) return Promise.resolve();
  enCours = (async () => {
    try {
      do {
        relancer = false;
        await transactionNotifications(synchroniser);
        derniere = Date.now();
      } while (relancer);
    } finally {
      enCours = undefined;
    }
  })();
  return enCours;
}

export function miseAJourNotifications() {
  void actualiserNotifications(true).catch(e => console.error('Synchronisation des notifications', e));
}
