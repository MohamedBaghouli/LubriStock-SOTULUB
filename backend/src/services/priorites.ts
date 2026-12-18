import type { EtatDemande, Role } from '@prisma/client';
import { prisma } from '../db';
import { aujourdHui, plageDuJour } from '../domain/calendrier';
import { filtreDemandes, referenceDemande } from './demandes';
import { detailCommande, resumeCommande } from './commandes';
import { listerProduits, listerStocks } from './catalogue';

type Acteur = { id: number; role: Role };
const limite = 5;

async function demandes(user: Acteur) {
  const where = filtreDemandes(user);
  const etats: EtatDemande[] = user.role === 'MAGASINIER' ? ['APPROUVEE', 'PRETE'] : ['EN_ATTENTE'];
  const personnelles = user.role === 'MAINTENANCE';
  if (personnelles) {
    const archives = await prisma.archive.findMany({
      where: { module: 'Demande', personne_id: user.id, restauree_le: null }, select: { source_id: true },
    });
    where.id = { notIn: archives.map(a => a.source_id) };
  }
  const [groupes, lignes] = await Promise.all([
    prisma.demande.groupBy({ by: ['statut'], where, _count: true }),
    prisma.demande.findMany({
      where: personnelles ? where : { AND: [where, { statut: { in: etats } }] },
      orderBy: { id: personnelles ? 'desc' : 'asc' },
      take: limite,
      select: {
        id: true,
        created_at: true,
        statut: true,
        quantite: true,
        demandeur: { select: { nom: true } },
        produit: { select: { designation: true, unite_base: true } },
        equipement: { select: { code: true } },
      },
    }),
  ]);
  const compte = (s: EtatDemande) => groupes.find((g) => g.statut === s)?._count ?? 0;
  return {
    attente: compte('EN_ATTENTE'),
    approuvees: compte('APPROUVEE'),
    pretes: compte('PRETE'),
    lignes: lignes.map((d) => ({
      reference: referenceDemande(d),
      statut: d.statut,
      produit: d.produit.designation,
      quantite: Number(d.quantite),
      unite: d.produit.unite_base,
      equipement: d.equipement.code,
      demandeur: d.demandeur.nom,
    })),
  };
}

async function planning() {
  const debut = aujourdHui();
  const fin = new Date(debut);
  fin.setUTCDate(fin.getUTCDate() + 7);
  const statut = 'PLANIFIEE' as const;
  const [retards, prochaines, lignes, equipements] = await Promise.all([
    prisma.intervention.count({ where: { statut, echeance: { lt: debut } } }),
    prisma.intervention.count({ where: { statut, echeance: { gte: debut, lte: fin } } }),
    prisma.intervention.findMany({
      where: { statut },
      take: limite,
      orderBy: [{ echeance: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        operation: true,
        echeance: true,
        equipement: { select: { nom: true, code: true, atelier: true } },
        produit: { select: { code: true } },
      },
    }),
    prisma.equipement.findMany({
      where: { actif: true },
      take: limite,
      orderBy: { code: 'asc' },
      select: { id: true, code: true, nom: true, atelier: true },
    }),
  ]);
  return { retards, prochaines, equipements, lignes: lignes.map((i) => ({ ...i, retard: i.echeance < debut })) };
}

async function livraisons() {
  const commandes = await prisma.commande.findMany({
    where: { annule_at: null },
    include: detailCommande,
    orderBy: { id: 'asc' },
  });
  const ouvertes = commandes.map(resumeCommande).filter((c) => c.reste > 0);
  return {
    total: ouvertes.length,
    retards: ouvertes.filter(c => (c.retard ?? 0) > 0).length,
    lignes: ouvertes.slice(0, limite).map((c) => ({
      id: c.id,
      produit: c.produit.designation,
      unite: c.produit.unite_base,
      fournisseur: c.fournisseur.nom,
      reste: c.reste,
    })),
  };
}

async function activite() {
  const rows = await prisma.mouvement.findMany({
    take: limite,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      reference: true,
      type: true,
      created_at: true,
      quantite: true,
      produit: { select: { designation: true, unite_base: true } },
      utilisateur: { select: { nom: true } },
    },
  });
  return rows.map((m) => ({ ...m, quantite: Number(m.quantite) }));
}

// Le rôle et l'identité proviennent exclusivement de la session authentifiée.
export async function priorites(user: Acteur) {
  const role = user.role;
  const file = demandes(user);
  if (role === 'MAINTENANCE') {
    const [mesDemandes, entretien] = await Promise.all([file, planning()]);
    return { role, demandes: mesDemandes, entretien };
  }
  const stocks = listerStocks();
  const produitsActifs = listerProduits(stocks).then(lignes => lignes.filter(p => p.actif));
  const gestion = role !== 'MAGASINIER';
  const inventaires = prisma.inventaire.count({ where: { statut: gestion ? 'SOUMIS' : 'BROUILLON' } });
  if (role === 'ADMIN') {
    const [demandes, comptages, comptes, mouvements, lots, produits, totalComptes, connexions] = await Promise.all([
      file,
      inventaires,
      prisma.utilisateur.groupBy({ by: ['role'], where: { actif: true }, _count: true }),
      activite(),
      stocks, produitsActifs, prisma.utilisateur.count(),
      prisma.journal.findMany({ where: { domaine: 'Connexion', action: 'Connexion réussie' },
        orderBy: { id: 'desc' }, take: limite, select: { id: true, acteur: true, date: true, acteur_id: true } }),
    ]);
    return { role, demandes, comptages, comptes, mouvements, totalComptes, connexions,
      alertes: produits.filter(p => p.niveau !== 'OK').length, valeur: lots.reduce((n, s) => n + s.valeur, 0) };
  }
  if (role === 'GESTIONNAIRE_STOCK') {
    const [demandes, comptages, commandes, produits] = await Promise.all([
      file,
      inventaires,
      livraisons(),
      produitsActifs,
    ]);
    const alertes = produits
      .filter((p) => p.actif && p.niveau !== 'OK')
      .sort((a, b) => Number(b.niveau === 'SECURITE') - Number(a.niveau === 'SECURITE') || a.libre - b.libre);
    return {
      role,
      demandes,
      comptages,
      commandes,
      valeur: (await stocks).reduce((n, s) => n + s.valeur, 0),
      ruptures: produits.filter(p => p.quantite === 0).length,
      alertes: {
        total: alertes.length,
        lignes: alertes
          .slice(0, limite)
          .map(({ id, designation, unite_base, quantite, libre, niveau, seuil_alerte }) => ({
            id,
            designation,
            unite_base,
            quantite,
            libre,
            niveau,
            seuil_alerte,
          })),
      },
    };
  }
  const [aServir, comptages, commandes, mouvements, produits, lots, bons] = await Promise.all([
    file,
    inventaires,
    livraisons(),
    activite(), produitsActifs, stocks,
    prisma.mouvement.groupBy({ by: ['type', 'reference'], where: {
      type: { in: ['ENTREE', 'SORTIE'] },
      created_at: plageDuJour(),
    } }),
  ]);
  return { role, demandes: aServir, comptages, commandes, mouvements,
    ruptures: produits.filter(p => p.quantite === 0).length,
    alertes: produits.filter(p => p.niveau !== 'OK').length,
    echeances: new Set(lots.filter(l => l.statut === 'EXPIRE_BIENTOT').map(l => l.lot_id)).size,
    receptions: bons.filter(b => b.type === 'ENTREE').length,
    sorties: bons.filter(b => b.type === 'SORTIE').length,
  };
}
