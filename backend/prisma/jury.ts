// Scénario fictif, réservé à la base isolée de la soutenance.
import { operation, prisma } from '../src/db';
import { aujourdHui, JOUR } from '../src/domain/calendrier';
import { receptionner } from '../src/services/mouvements';
import { creerDemande, traiterDemande } from '../src/services/demandes';

async function main() {
  const [{ base }] = await prisma.$queryRaw<{ base: string }[]>`SELECT current_database() AS base`;
  if (!['lubristock_jury', 'demo_test'].includes(base)) throw new Error('Base de soutenance requise.');
  const libelle = 'Jury · Contrôle de la cuve C';
  if (await prisma.inventaire.findFirst({ where: { libelle } })) return;
  if (
    (await prisma.mouvement.count()) !== 19 ||
    (await prisma.demande.count()) ||
    (await prisma.intervention.count()) ||
    (await prisma.devis.count()) ||
    (await prisma.commande.count())
  )
    throw new Error('Le scénario exige une base de démonstration fraîchement initialisée.');

  const jour = aujourdHui().getTime();
  const date = (n: number) => new Date(jour + n * JOUR);
  const acteur = (nom: string) =>
    prisma.utilisateur.findUniqueOrThrow({ where: { email: nom + '@demo.tn' } });
  const [gestion, magasin, maintenance] = await Promise.all(
    ['gestion', 'magasin', 'maintenance'].map(acteur),
  );
  const produit = (code: string) => prisma.produit.findUniqueOrThrow({ where: { code } });
  const fournisseur = (zone: string) =>
    prisma.fournisseur.findFirstOrThrow({ where: { nom: 'Fournisseur Démo ' + zone } });
  const [nord, sud, fluide] = await Promise.all([
    fournisseur('Nord'),
    fournisseur('Sud'),
    produit('COU-SOL'),
  ]);
  const offre = { produit_id: fluide.id, quantite: 240, validite: date(30), createur_id: gestion.id };
  await operation(gestion.id, (tx) =>
    tx.devis.createMany({
      data: [
        { ...offre, reference: 'JURY-NORD', fournisseur_id: nord.id, prix_unitaire: 11.8, delai_jours: 12 },
        { ...offre, reference: 'JURY-SUD', fournisseur_id: sud.id, prix_unitaire: 12.2, delai_jours: 5 },
      ],
    }),
  );

  const bidon = await prisma.conditionnement.findFirstOrThrow({ where: { contenance: 20, unite_base: 'L' } });
  const rack = await prisma.emplacement.findFirstOrThrow({ where: { code: 'A-R1' } });
  for (const [code, fournisseur_id, quantite, prix_unitaire, delai] of [
    ['ENG-220', nord.id, 80, 9.4, -2],
    ['MOT-0530', sud.id, 20, 13.5, -1],
  ] as const) {
    const produit_id = (await produit(code)).id;
    const commande = await operation(gestion.id, (tx) =>
      tx.commande.create({
        data: {
          produit_id,
          fournisseur_id,
          quantite,
          prix_unitaire,
          livraison_prevue: date(delai),
          createur_id: gestion.id,
          created_at: date(-14),
        },
      }),
    );
    await receptionner(
      {
        produit_id,
        fournisseur_id,
        commande_id: commande.id,
        bon_livraison: 'BL-JURY-' + code,
        numero_lot: 'JURY-' + code,
        dluo: date(365),
        conditionnement_id: bidon.id,
        emplacement_id: rack.id,
        nombre: 1,
      },
      { userId: magasin.id, date: date(-3) },
    );
  }

  for (const [code, machine, quantite, echeance, etat, motif] of [
    ['HYD-046', 'PMP-01', 12, 1, 'attente', 'Vidange préventive de la pompe de transfert'],
    ['GRA-LI2', 'RED-03', 2, 3, 'approuvee', 'Graissage du convoyeur de conditionnement'],
    ['MOT-1540', 'CHR-04', 8, -1, 'prete', 'Entretien périodique du chariot élévateur'],
  ] as const) {
    const produit_id = (await produit(code)).id;
    const equipement_id = (await prisma.equipement.findFirstOrThrow({ where: { code: machine } })).id;
    const besoin = { produit_id, equipement_id, quantite };
    const intervention = await operation(maintenance.id, (tx) =>
      tx.intervention.create({
        data: {
          ...besoin,
          echeance: date(echeance),
          intervalle_jours: 90,
          createur_id: maintenance.id,
          operation: code === 'GRA-LI2' ? 'GRAISSAGE' : 'VIDANGE',
        },
      }),
    );
    const d = await creerDemande(maintenance, { ...besoin, intervention_id: intervention.id, motif });
    if (etat !== 'attente') await traiterDemande(gestion, d.id, 1, { action: 'approuver' });
    if (etat === 'prete') await traiterDemande(magasin, d.id, 2, { action: 'preparer' });
  }

  const s = await prisma.stock.findFirstOrThrow({
    where: { lot: { produit_id: fluide.id }, emplacement: { code: 'C-CUVE1' } },
  });
  await operation(magasin.id, (tx) =>
    tx.inventaire.create({
      data: {
        libelle,
        createur_id: magasin.id,
        statut: 'SOUMIS',
        lignes: {
          create: {
            stock_id: s.id,
            version_stock: s.version,
            theorique_pleins: s.nb_pleins,
            theorique_entame: s.quantite_entamee,
            compte_pleins: s.nb_pleins,
            compte_entame: s.quantite_entamee,
          },
        },
      },
    }),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
