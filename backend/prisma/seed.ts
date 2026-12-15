// Demo data. Brands, suppliers, prices and equipment are FICTITIOUS.
// Stock is created through the real services so the ledger stays consistent.
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db';
import { receptionner, sortir } from '../src/services/mouvements';

const jours = (n: number) => { const d = new Date(Date.now() + n * 86_400_000); d.setUTCHours(0, 0, 0, 0); return d; };

async function main() {
  if (await prisma.utilisateur.count()) return console.log('Base déjà initialisée : rien à faire.');
  const mdp = process.env.SEED_PASSWORD;
  if (!mdp || mdp.length < 10) throw new Error('Définir SEED_PASSWORD (10 caractères minimum)');
  const hash = await bcrypt.hash(mdp, 12);

  const [admin] = await Promise.all(([
    ['admin@demo.tn', 'Administrateur', 'ADMIN'], ['gestion@demo.tn', 'Gestionnaire', 'GESTIONNAIRE_STOCK'],
    ['magasin@demo.tn', 'Magasinier', 'MAGASINIER'], ['maintenance@demo.tn', 'Maintenance', 'MAINTENANCE'],
  ] as const).map(([email, nom, role]) => prisma.utilisateur.create({ data: { email, nom, role, mot_de_passe_hash: hash } })));

  const f1 = await prisma.fournisseur.create({ data: { nom: 'Fournisseur Démo Nord', contact: 'Service commercial', delai_livraison_jours: 10 } });
  const f2 = await prisma.fournisseur.create({ data: { nom: 'Fournisseur Démo Sud', delai_livraison_jours: 21 } });

  const cond: Record<string, number> = {};
  for (const [cle, libelle, unite_base, contenance, vrac] of [
    ['vracL', 'Vrac (L)', 'L', 1, true], ['fut', 'Fût 208 L', 'L', 208, false], ['bidon', 'Bidon 20 L', 'L', 20, false],
    ['vracK', 'Vrac (kg)', 'KG', 1, true], ['seau', 'Seau 18 kg', 'KG', 18, false], ['cart', 'Cartouche 400 g', 'KG', 0.4, false],
  ] as const) cond[cle] = (await prisma.conditionnement.create({ data: { libelle, unite_base, contenance, vrac } })).id;

  const empl: Record<string, number> = {};
  for (const [code, depot, zone, rack, capacite] of [
    ['A-R1', 'Dépôt principal', 'Zone A - Fûts', 'R1', 4000], ['A-R2', 'Dépôt principal', 'Zone A - Fûts', 'R2', 4000],
    ['B-R1', 'Dépôt principal', 'Zone B - Graisses', 'R1', 1500], ['C-CUVE1', 'Parc à cuves', 'Zone C - Vrac', 'Cuve 1', 10000],
    ['AT-1', 'Atelier', 'Atelier maintenance', 'Armoire 1', 600],
  ] as const) empl[code] = (await prisma.emplacement.create({ data: { code, depot, zone, rack, capacite } })).id;

  const eq: number[] = [];
  for (const [code, nom, atelier] of [
    ['PMP-01', 'Pompe de transfert 01', 'Production'], ['CMP-02', 'Compresseur 02', 'Utilités'],
    ['RED-03', 'Réducteur convoyeur 03', 'Conditionnement'], ['CHR-04', 'Chariot élévateur 04', 'Logistique'],
  ] as const) eq.push((await prisma.equipement.create({ data: { code, nom, atelier } })).id);

  // code, name, category, base, grade type, grade, unit, alert, safety, target, price (TND), supplier
  const catalogue = [
    ['HYD-046', 'Huile hydraulique HM 46', 'HUILE_HYDRAULIQUE', 'MINERALE', 'ISO_VG', '46', 'L', 400, 200, 1200, 7.5, f1.id],
    ['ENG-220', 'Huile engrenage CLP 220', 'HUILE_ENGRENAGE', 'MINERALE', 'ISO_VG', '220', 'L', 250, 100, 800, 9.2, f1.id],
    ['MOT-1540', 'Huile moteur diesel 15W-40', 'HUILE_MOTEUR', 'MINERALE', 'SAE', '15W-40', 'L', 200, 100, 600, 10.8, f2.id],
    ['MOT-0530', 'Huile moteur 5W-30', 'HUILE_MOTEUR', 'SYNTHETIQUE', 'SAE', '5W-30', 'L', 60, 20, 200, 22, f2.id],
    ['GRA-LI2', 'Graisse lithium EP NLGI 2', 'GRAISSE', 'MINERALE', 'NLGI', '2', 'KG', 90, 36, 270, 14.5, f1.id],
    ['GRA-HT', 'Graisse haute température', 'GRAISSE', 'SYNTHETIQUE', 'NLGI', '2', 'KG', 10, 4, 30, 38, f2.id],
    ['COU-SOL', 'Fluide de coupe soluble', 'FLUIDE_DE_COUPE', 'SEMI_SYNTHETIQUE', 'AUCUN', null, 'L', 80, 40, 240, 12, f2.id],
  ] as const;
  const p: Record<string, number> = {};
  for (const [code, designation, categorie, type_base, type_grade, grade, unite_base, seuil_alerte, stock_securite, stock_cible, prix_unitaire, fournisseur_id] of catalogue)
    p[code] = (await prisma.produit.create({ data: {
      code, designation, marque: 'Marque Démo', categorie, type_base, type_grade, grade, unite_base,
      seuil_alerte, stock_securite, stock_cible, prix_unitaire, fournisseur_id,
    } })).id;

  // product, lot, DLUO in days from today, packaging, count (or bulk quantity), location, received N days ago
  const receptions = [
    ['HYD-046', 'H46-2401', 60, 'fut', 3, 'A-R1', 200], ['HYD-046', 'H46-2602', 600, 'fut', 4, 'A-R2', 40],
    ['ENG-220', 'E220-2501', 400, 'fut', 2, 'A-R1', 150], ['MOT-1540', 'M15-2312', -30, 'bidon', 4, 'A-R2', 380],
    ['MOT-1540', 'M15-2603', 500, 'fut', 2, 'A-R2', 90], ['MOT-0530', 'M05-2601', 700, 'bidon', 3, 'AT-1', 70],
    ['GRA-LI2', 'GL2-2504', 45, 'seau', 4, 'B-R1', 220], ['GRA-LI2', 'GL2-2605', 540, 'seau', 5, 'B-R1', 30],
    ['GRA-HT', 'GHT-2601', 480, 'cart', 40, 'B-R1', 100], ['COU-SOL', 'FC-2601', 300, 'vracL', 500, 'C-CUVE1', 120],
  ] as const;
  for (const [code, numero_lot, dluo, c, n, e, ilYa] of receptions) {
    const vrac = c.startsWith('vrac');
    const fournisseur_id = (await prisma.produit.findUniqueOrThrow({ where: { id: p[code] } })).fournisseur_id!;
    await receptionner(
      { produit_id: p[code], fournisseur_id, bon_livraison: `BL-DEMO-${numero_lot}`, numero_lot, dluo: jours(dluo),
        conditionnement_id: cond[c], emplacement_id: empl[e], ...(vrac ? { quantite: n } : { nombre: n }) },
      { userId: admin.id, date: jours(-ilYa) },
    );
  }

  const sorties = [
    ['HYD-046', 180, 0, 25], ['ENG-220', 90, 2, 24], ['MOT-1540', 45, 3, 20], ['GRA-LI2', 25, 2, 18],
    ['HYD-046', 120, 1, 15], ['COU-SOL', 430, 0, 12], ['GRA-HT', 8, 1, 9], ['ENG-220', 110, 2, 5], ['MOT-0530', 12, 3, 2],
  ] as const;
  for (const [code, quantite, machine, ilYa] of sorties)
    await sortir({ produit_id: p[code], quantite, equipement_id: eq[machine], demandeur: 'Technicien démo' },
      { userId: admin.id, date: jours(-ilYa), peutDeroger: false });

  console.log('Données de démonstration créées.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
