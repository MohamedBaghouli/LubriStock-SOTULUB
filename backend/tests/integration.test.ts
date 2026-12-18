import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { app } from '../src/app';
import { actualiserNotifications } from '../src/services/notifications';
import { prisma } from '../src/db';

// Base de test dédiée, migrée et alimentée par prisma/seed.ts. Aucun nettoyage destructif.
test('API et PostgreSQL', async (t) => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.ok(url.pathname.endsWith('_test') && ['localhost', '127.0.0.1', 'db-test', 'db'].includes(url.hostname)
    && !url.search, 'Utiliser une base locale dédiée dont le nom se termine par _test.');
  const srv = app.listen(0, '127.0.0.1');
  t.after(async () => { srv.close(); await actualiserNotifications(); await prisma.$disconnect(); });
  await once(srv, 'listening');
  const addr = srv.address();
  assert.ok(addr && typeof addr === 'object');
  const base = 'http://127.0.0.1:' + addr.port + '/api';
  let token = '';
  async function api(path: string, body?: unknown, expected?: number, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    });
    const data = await response.json();
    assert.ok(expected ? response.status === expected : response.ok, path + ' ' + response.status + ' ' + data.message);
    return data;
  }
  async function login(role: string) {
    const initial = process.env.SEED_PASSWORD!;
    const personnel = initial + '-personnel';
    const email = role + '@demo.tn';
    let r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, mot_de_passe: initial }) });
    let data = await r.json();
    if (r.status === 401) data = await api('/auth/login', { email, mot_de_passe: personnel });
    else assert.ok(r.ok);
    token = data.token;
    if (data.user.changement_mdp_requis) {
      await api('/produits', undefined, 403);
      await api('/compte/mot-de-passe', { mot_de_passe_actuel: initial, nouveau_mot_de_passe: personnel, confirmation: personnel });
      await api('/auth/me', undefined, 401);
      token = (await api('/auth/login', { email, mot_de_passe: personnel })).token;
    }
  }
  await t.test('Compte personnel et mot de passe temporaire', async () => {
    for (const role of ['admin', 'gestion', 'magasin', 'maintenance']) {
      await login(role);
      const moi = await api('/compte');
      assert.equal(moi.email, role + '@demo.tn');
      await api('/compte', { nom: moi.nom, email: moi.email, role: 'ADMIN' }, 400, 'PATCH');
      await api('/compte', { nom: moi.nom, email: 'change-' + randomUUID() + '@demo.tn', mot_de_passe_actuel: 'incorrect' }, 400, 'PATCH');
      await api('/compte', { nom: moi.nom, email: moi.email }, 200, 'PATCH');
      if (role !== 'admin') await api('/utilisateurs/1/reinitialiser-mot-de-passe', { mot_de_passe: 'temporaire-test', confirmation: 'temporaire-test' }, 403);
    }
    await login('admin');
    const admin = token;
    const password = randomUUID();
    const email = randomUUID() + '@demo.tn';
    const c = await api('/utilisateurs', { nom: 'Compte personnel test', email, role: 'MAGASINIER', mot_de_passe: password });
    const loginCompte = async (p: string) => (await api('/auth/login', { email, mot_de_passe: p })).token;
    token = await loginCompte(password);
    await api('/produits', undefined, 403);
    await api('/compte', { nom: 'Interdit', email }, 403, 'PATCH');
    const changer = (p: string, nouveau: string, confirmation = nouveau) => api('/compte/mot-de-passe', { mot_de_passe_actuel: p, nouveau_mot_de_passe: nouveau, confirmation });
    const nouveau = randomUUID();
    await api('/compte/mot-de-passe', { mot_de_passe_actuel: password, nouveau_mot_de_passe: 'court', confirmation: 'court' }, 400);
    await api('/compte/mot-de-passe', { mot_de_passe_actuel: password, nouveau_mot_de_passe: nouveau, confirmation: 'autre' }, 400);
    await api('/compte/mot-de-passe', { mot_de_passe_actuel: password, nouveau_mot_de_passe: password, confirmation: password }, 400);
    await api('/compte/mot-de-passe', { mot_de_passe_actuel: 'incorrect', nouveau_mot_de_passe: nouveau, confirmation: nouveau }, 400);
    const ancien = token;
    await changer(password, nouveau);
    await api('/auth/me', undefined, 401);
    token = await loginCompte(nouveau);
    await api('/compte', { nom: 'Profil modifié', email: 'admin@demo.tn', mot_de_passe_actuel: nouveau }, 409, 'PATCH');
    const autreEmail = randomUUID() + '@demo.tn';
    await api('/compte', { nom: 'Profil modifié', email: autreEmail, mot_de_passe_actuel: nouveau }, 200, 'PATCH');
    assert.equal((await api('/auth/me')).email, autreEmail);
    const session = token;
    token = admin;
    const temporaire = randomUUID();
    const path = '/utilisateurs/' + c.id + '/reinitialiser-mot-de-passe';
    await api(path, { mot_de_passe: temporaire, confirmation: temporaire });
    token = session;
    await api('/auth/me', undefined, 401);
    token = ancien;
    await api('/auth/me', undefined, 401);
    await api('/auth/login', { email: autreEmail, mot_de_passe: nouveau }, 401);
    token = (await api('/auth/login', { email: autreEmail, mot_de_passe: temporaire })).token;
    await api('/produits', undefined, 403);
    await changer(temporaire, randomUUID());
    token = admin;
    const logs = await api('/journal?domaine=Utilisateur');
    assert.ok(logs.lignes.some((j: { action: string }) => j.action === 'Mot de passe réinitialisé'));
    assert.ok(!JSON.stringify(logs).includes(temporaire));
    assert.ok(!/mot_de_passe_hash|session_version|\$2[aby]\$/.test(JSON.stringify(logs)));
  });
  await t.test('Photo personnelle, validation, reconnexion et suppression', async () => {
    await login('admin');
    const { nom, email } = await api('/compte');
    const modifier = (photo?: string | null, statut = 200) => api('/compte', { nom, email, photo }, statut, 'PATCH');
    const png = async (taille: number) => 'data:image/png;base64,' + (await sharp({
      create: { width: taille, height: taille, channels: 3, background: 'blue' },
    }).png().toBuffer()).toString('base64');
    const { photo } = await modifier(await png(160));
    assert.match(photo, /^data:image\/webp;base64,/);
    await modifier('data:image/svg+xml;base64,PHN2Zy8+', 400);
    await modifier('data:image/png;base64,iVBORw0KGgo=', 400);
    await modifier(await png(161), 400);
    assert.equal((await modifier()).photo, photo);
    await login('admin');
    assert.equal((await api('/auth/me')).photo, photo);
    assert.equal((await api('/compte')).photo, photo);
    assert.ok((await api('/utilisateurs')).every((u: object) => !('photo' in u)));
    const photos = async () => (await api('/utilisateurs?photos=1')).find((u: { email: string }) => u.email === email);
    assert.equal((await photos()).photo, photo);
    assert.ok(!JSON.stringify(await api('/journal?domaine=Utilisateur')).includes(photo));
    assert.equal((await modifier(null)).photo, null);
    assert.equal((await photos()).photo, null);
    assert.equal((await api('/auth/me')).photo, null);
  });
  await t.test('IA : permissions, explications et simulation sans écriture', async () => {
    for (const role of ['maintenance', 'magasin']) {
      await login(role);
      await api('/ia/performance',undefined,403);
      await api('/ia/simuler',{},403);
      await api('/ia/entrainer',{},403);
      await api('/ia/risques',undefined,403);
      await api('/dashboard/ruptures',undefined,403);
    }
    await login('gestion');
    await api('/ia/entrainer',{},403);
    await api('/ia/simuler',{libre:-1},400);
    if (!process.env.ML_URL) return;
    const { lignes } = await api('/ia/risques');
    const l = lignes.find((x:{code:string})=>x.code==='HYD-046');
    assert.ok(l.achat && l.chemin.length);
    const avant = await prisma.mouvement.count();
    const simuler=async(libre:number,net:number)=>(await api('/ia/simuler',{
      produit_id:l.id,libre,net,frequence:10,arrivee:10,attendu:0
    })).lignes[0];
    assert.equal((await simuler(0,100)).risque,3);
    assert.equal((await simuler(20,0)).risque,-1);
    assert.ok((await simuler(10,150)).chemin.length);
    assert.equal(await prisma.mouvement.count(),avant);
    const rapport=await api('/ia/performance');
    assert.ok(rapport.arbre.effectif===rapport.apprentissage);
    assert.equal(rapport.mesures.matrice.flat().reduce((a:number,b:number)=>a+b,0),rapport.test);
  });
  await login('gestion');
  const code = 'TEST-' + randomUUID();
  const emplacement_id = (await prisma.emplacement.create({ data: {
    code, zone: code, depot: 'Test', rack: '1', capacite: 100,
  } })).id;
  const fournisseur_id = (await prisma.fournisseur.findFirstOrThrow()).id;
  const conditionnement_id = (await prisma.conditionnement.findFirstOrThrow({ where: { contenance: 20, unite_base: 'L' } })).id;
  const equipement_id = (await prisma.equipement.findFirstOrThrow()).id;
  const produit_id = (await api('/produits', {
    code, designation: 'Test API', marque: 'Test', categorie: 'HUILE_MOTEUR', type_base: 'MINERALE',
    type_grade: 'AUCUN', unite_base: 'L', stock_securite: 10, seuil_alerte: 50, stock_cible: 200, prix_unitaire: 5,
  })).id;
  const tiers = 'technicien-' + randomUUID();
  await login('admin');
  await api('/utilisateurs', { nom: 'Second technicien', email: tiers+'@demo.tn', role: 'MAINTENANCE', mot_de_passe: process.env.SEED_PASSWORD });
  await t.test('Supervision en lecture et opérations réservées au métier', async () => {
    for (const path of ['/produits','/fournisseurs','/demandes','/interventions','/equipements','/commandes',
      '/devis','/devis/1/decision','/commandes/1/annuler','/inventaires','/inventaires/1/rouvrir',
      '/mouvements/reception','/mouvements/sortie','/mouvements/retour','/mouvements/transfert','/mouvements/rebut',
      '/demandes/1/approuver','/demandes/1/preparer','/demandes/1/remettre','/ia/simuler'])
      await api(path, {}, 403);
    await api('/inventaires/1/comptage', {}, 403, 'PUT');
    await api('/inventaires/1/valider', {}, 400);
    for (const path of ['/produits','/commandes','/devis','/mouvements','/interventions','/inventaires','/achats','/rapports/finances'])
      await api(path);
    await login('magasin');
    for (const module of ['Commande','Demande','Inventaire'])
      await api('/archives', { module, id: 1, motif: 'Test droits' }, 403);
    const direct = { produit_id, equipement_id, demandeur: 'Test', quantite: 1 };
    await api('/mouvements/sortie', direct, 400);
    await api('/mouvements/reception', { produit_id, fournisseur_id, numero_lot:'Sans motif', conditionnement_id,
      emplacement_id, nombre:1, bon_livraison:code },400);
    await login('gestion');
    await api('/mouvements/transfert', { stock_id:1, destination_id:2, quantite:1 },400);
  });
  const reception = (numero_lot: string, nombre: number, prix = 5, commande_id?: number, status?: number) =>
    api('/mouvements/reception', { produit_id, fournisseur_id, numero_lot, conditionnement_id, emplacement_id,
      nombre, prix_unitaire: prix, commande_id, bon_livraison: code, motif: 'Remplacement du magasinier',
      dluo: numero_lot === 'B' ? '2090-01-01' : '2091-01-01' }, status);
  const sortie = (quantite: number, lignes?: unknown, status?: number) =>
    api('/mouvements/sortie', { produit_id, equipement_id, demandeur: 'Test', motif: 'Dépannage urgent', quantite, lignes, confirmer_fefo: !!lignes }, status);
  const stock = async () => (await api('/stocks')).filter((s: {code: string}) => s.code === code);
  const prevision = async () => (await api('/rapports/previsions?jours=30')).find((x:{p:{id:number}})=>x.p.id===produit_id);
  const feuille = async () => {
    const { id } = await api('/inventaires', { libelle: code, zone: code });
    return '/inventaires/' + id;
  };
  const compter = async (path: string, ajout = 0) => {
    const inv = await api(path);
    const lignes = inv.lignes.map((l: {id: number; theorique_pleins: number; theorique_entame: number}, i: number) =>
      ({ id: l.id, compte_pleins: l.theorique_pleins + (i ? 0 : ajout), compte_entame: l.theorique_entame }));
    await login('magasin');
    await api(path + '/comptage', { lignes, soumettre: true }, 200, 'PUT');
    await login('gestion');
  };

  await t.test('FEFO confirmé, stock utilisable et coût pondéré', async () => {
    const archivable = async () => (await api('/produits?archivage=1')).find((p: {id:number}) => p.id === produit_id).archivable;
    assert.equal(await archivable(), true);
    await reception('A', 3);
    assert.equal(await archivable(), false);
    const ancien = await api('/mouvements/fefo?produit_id=' + produit_id + '&quantite=55');
    await reception('B', 2);
    await sortie(55, ancien, 409);
    const choix = await api('/mouvements/fefo?produit_id=' + produit_id + '&quantite=55');
    assert.deepEqual(choix.map((l: {quantite: number}) => l.quantite), [40, 15]);
    await sortie(55, choix);
    const p = (await api('/produits')).find((p: {code: string}) => p.code === code);
    assert.deepEqual([p.niveau, p.quantite, p.stock_cible - p.quantite], ['ALERTE', 45, 155]);
    await reception('A', 1, 10);
    const [s] = await stock();
    assert.equal(s.quantite, 65);
    assert.equal(s.valeur.toFixed(3), '425.000');
  });
  await t.test('Traçabilité du lot épuisé et bon de sortie sur deux lots',async()=>{
    const lots=(await api('/lots')).filter((l:{produit:{id:number}})=>l.produit.id===produit_id);
    assert.equal(lots.length,2);
    const b=lots.find((l:{numero_lot:string})=>l.numero_lot==='B');
    assert.ok(!(await stock()).some((s:{lot_id:number})=>s.lot_id===b.id));
    const lignes=await api('/mouvements?lot_id='+b.id);
    assert.deepEqual(lignes.map((m:{type:string})=>m.type),['SORTIE','ENTREE']);
    assert.ok(lignes.every((m:{lot_id:number})=>m.lot_id===b.id));
    assert.equal(lignes[1].fournisseur,b.fournisseur.nom);
    assert.equal(lignes[1].document_ref,code);
    const bon=await api('/mouvements?reference='+lignes[0].reference);
    assert.equal(new Set(bon.map((l:{lot_id:number})=>l.lot_id)).size,2);
    assert.equal(bon.reduce((s:number,m:{quantite:number})=>s+m.quantite,0),55);
    await api('/mouvements?lot_id=-1',undefined,400);
  });
  await t.test('Validation indépendante et motif de remplacement', async () => {
    const path = await feuille();
    const {lignes} = await api(path);
    const comptage = {lignes:lignes.map((l: {id:number;theorique_pleins:number;theorique_entame:number}) =>
      ({id:l.id, compte_pleins:l.theorique_pleins, compte_entame:l.theorique_entame})), soumettre:true};
    await api(path+'/comptage', comptage, 400, 'PUT');
    await api(path+'/comptage', {...comptage, motif:'Absence magasinier'}, 200, 'PUT');
    assert.equal((await api(path)).a_compte, true);
    await api(path+'/valider',{},403);
    await api(path+'/rouvrir',{});
    await compter(path);
    await api(path+'/valider',{},403);
    await login('admin');
    await api(path+'/valider',{},400);
    await api(path+'/valider',{motif:'Responsable ayant effectué le comptage'});
    assert.equal((await api(path)).statut,'VALIDE');
    await login('gestion');
  });
  await t.test('Dépassement refusé sans écriture partielle et brouillon récupérable', async () => {
    const inv = await feuille();
    await compter(inv, 2);
    await api(inv + '/valider', {}, 409);
    assert.equal((await stock())[0].quantite, 65);
    assert.equal((await api(inv)).statut, 'SOUMIS');
    await api(inv + '/rouvrir', {});
    await compter(inv);
    await api(inv + '/valider', {});
    await api(inv + '/valider', {}, 409);
  });
  await t.test('Retour au prix de sortie et inventaire périmé après aller-retour', async () => {
    const inv = await feuille();
    await compter(inv);
    const { reference } = await sortie(1);
    const path = '/sorties?recherche=' + reference;
    const m = (await api(path)).lignes[0];
    const retour = { motif: 'Remplacement', mouvement_id: m.id, quantite: 1, emplacement_id };
    await api('/mouvements/retour', retour);
    await api('/mouvements/retour', retour, 409);
    assert.equal((await api(path)).lignes[0].reste, 0);
    assert.equal((await stock())[0].quantite, 65);
    await api(inv + '/valider', {}, 409);
  });
  await t.test('Concurrence sur une sortie', async () => {
    const results = await Promise.allSettled([sortie(40), sortie(40)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await stock())[0].quantite, 25);
  });
  await t.test('Commande partielle, rôles, réception excessive et annulation du reliquat', async () => {
    const d = { produit_id, fournisseur_id, quantite: 40, prix_unitaire: 7 };
    await login('magasin');
    await api('/commandes', d, 403);
    await login('gestion');
    const c = await api('/commandes', d);
    await login('magasin');
    await reception('C', 1, 99, c.id, 403);
    const recu = await api('/mouvements/reception', { produit_id, fournisseur_id, numero_lot:'C', conditionnement_id,
      emplacement_id, nombre:1, commande_id:c.id, bon_livraison:code, dluo:'2091-01-01' },201);
    const entree = await prisma.mouvement.findFirstOrThrow({where:{reference:recu.reference}});
    assert.equal(Number(entree.prix_unitaire),7);
    await login('gestion');
    await reception('C', 2, 7, c.id, 409);
    const lire = async () => (await api('/commandes')).find((x: {id: number}) => x.id === c.id);
    assert.equal((await lire()).reste, 20);
    const partielle=await prevision();
    assert.deepEqual([partielle.attendu,partielle.quantite,partielle.net],[20,135,95]);
    await api('/commandes/' + c.id + '/annuler', {});
    await reception('C', 1, 7, c.id, 409);
    assert.equal((await lire()).recu, 20);
    assert.equal((await lire()).reste, 0);
    assert.equal((await prevision()).quantite,155);
    await login('maintenance');
    await api('/commandes', undefined, 403);
    await api('/fournisseurs', undefined, 403);
    await api('/fournisseurs?archivage=1', undefined, 403);
    await api('/inventaires', undefined, 403);
    await api('/inventaires/1', undefined, 403);
    await api('/mouvements/fefo?produit_id='+produit_id+'&quantite=1',undefined,403);
    await api('/lots');
    const conso = await api('/rapports/consommation?jours=30');
    assert.ok(conso.length > 0 && conso.every((g:{quantite:number}) => typeof g.quantite === 'number'));
    await api('/mouvements/sortie', {}, 403);
    await login('gestion');
  });
  await t.test('Compensation entre lots à capacité exacte et journal immuable', async () => {
    const inv = await feuille();
    const { lignes } = await api(inv);
    const valeurs = lignes.map((l: {id: number; numero_lot: string}) =>
      ({ id: l.id, compte_pleins: l.numero_lot === 'A' ? 5 : 0, compte_entame: 0 }));
    await login('magasin');
    await api(inv + '/comptage', { lignes: valeurs, soumettre: true }, 200, 'PUT');
    await login('gestion');
    await api(inv + '/valider', {});
    assert.equal((await stock())[0].quantite, 100);
    const mouvements = await prisma.mouvement.findMany({ where: { produit_id } });
    assert.equal(mouvements.reduce((n,m) => n + (m.source_id ? -1 : 1) * Number(m.quantite), 0), 100);
    await assert.rejects(prisma.mouvement.update({ where: { id: mouvements[0].id }, data: { motif: 'Test' } }), /immuables/);
  });
  await t.test('Retour valorisé au coût historique après une réception à un autre prix', async () => {
    const [avant] = await stock();
    const { reference } = await sortie(40);
    const { lignes } = await api('/sorties?recherche=' + reference);
    await reception('A', 1, 15);
    await api('/mouvements/retour', { motif:'Remplacement', mouvement_id: lignes[0].id, quantite: 20, emplacement_id });
    const [apres] = await stock();
    assert.equal(apres.quantite, 100);
    assert.equal(apres.valeur.toFixed(3), (80 * avant.cout_unitaire + 20 * 15).toFixed(3));
  });
  await t.test('Bon soldé et transfert sans variation de valeur', async () => {
    const destination_id = (await prisma.emplacement.create({ data: {
      code: code+'-2', zone: code, depot: 'Test', rack: '2', capacite: 100,
    } })).id;
    const [avant] = await stock();
    await api('/mouvements/transfert', { motif:'Remplacement', stock_id: avant.id, destination_id, quantite: 20 });
    const apres = await stock();
    assert.equal(apres.reduce((n: number, l: { valeur: number }) => n + l.valeur, 0).toFixed(3), avant.valeur.toFixed(3));
    const c = await api('/commandes', { produit_id, fournisseur_id, quantite: 20, prix_unitaire: 6 });
    await reception('A', 1, 6, c.id);
    const bon = (await api('/commandes')).find((x: { id: number }) => x.id === c.id);
    assert.deepEqual([bon.statut, bon.reste, bon.recu], ['LIVREE', 0, 20]);
    await api('/commandes/' + c.id + '/annuler', {}, 409);
  });

  await t.test('Demandes : droits, modification, refus, annulation et libération', async () => {
    const besoin = { produit_id, equipement_id, quantite: 5, motif: 'Essai maintenance' };
    await api('/demandes', besoin, 403);
    await login(tiers);
    const autre = await api('/demandes', besoin);
    const path = '/demandes/' + autre.id;
    await login('maintenance');
    assert.equal((await api('/demandes')).some((d: {id:number})=>d.id === autre.id), false);
    await api(path+'/annuler', {version:1}, 403);
    const d = await api('/demandes', besoin);
    await api('/demandes/'+d.id+'/approuver',{version:1},403);
    await api('/demandes/'+d.id+'/annuler',{version:1});
    const mod = await api('/demandes', besoin);
    await api('/demandes/'+mod.id, {...besoin,quantite:7,version:1}, 200, 'PUT');
    await login('gestion');
    await api('/demandes/'+mod.id+'/approuver',{version:1},409);
    await api('/demandes/'+mod.id+'/refuser',{version:2},400);
    const refus = await api('/demandes/'+mod.id+'/refuser',{version:2,motif:'Erreur de quantité'});
    assert.equal(refus.historique[2].commentaire, 'Erreur de quantité');
    await login('maintenance');
    const mesArchives = await api('/archives?module=Demande&recherche='+mod.reference);
    assert.equal(mesArchives.annules, 1);
    assert.equal(mesArchives.lignes[0].commentaire,'Erreur de quantité');
    const nonLues = (await api('/demandes/suivi')).REFUSEE;
    assert.ok(nonLues > 0);
    await api('/demandes/'+mod.id+'/lire', { version: 2 });
    assert.equal((await api('/demandes/suivi')).REFUSEE, nonLues);
    await api('/demandes/'+mod.id+'/lire', { version: refus.version });
    assert.equal((await api('/demandes/suivi')).REFUSEE ?? 0, nonLues - 1);
    await login('gestion');
    await api(path+'/approuver',{version:1});
    await api(path+'/liberer',{version:2,motif:'Intervention reportée'});
    const archiveTiers = (await api('/archives?module=Demande&recherche='+autre.reference)).lignes[0];
    assert.equal(archiveTiers.statut,'ANNULEE');
    await login('maintenance');
    await api('/archives/Demande/'+archiveTiers.id,undefined,404);
    assert.equal((await api('/archives/statistiques?module=Demande&recherche='+autre.reference)).total,0);
    await login('gestion');
    assert.ok((await stock()).every((s:{reserve:number})=>s.reserve===0));
  });
  await t.test('DEM : réservation concurrente, protection du stock et remise atomique sur plusieurs lots', async () => {
    await login('maintenance');
    const besoin={ produit_id,equipement_id,quantite:120,motif:'Vidange atelier' };
    const a=await api('/demandes',besoin);
    const b=await api('/demandes',besoin);
    assert.match(a.reference,/^DEM-\d{4}-\d{6,}$/);
    await login('gestion');
    async function concurrence(paths:string[], version:number){
      const reponses = await Promise.all(paths.map(path=>fetch(base+path,{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({version}),
      })));
      assert.deepEqual(reponses.map(r=>r.status).sort(),[200,409]);
      return reponses.find(r=>r.ok)!.json();
    }
    const ok=await concurrence([a,b].map(d=>'/demandes/'+d.id+'/approuver'),1);
    const path='/demandes/'+ok.id;
    const lignes=await stock();
    assert.ok(lignes.every((s:{reserve:number;quantite:number;libre:number})=>s.reserve===s.quantite && s.libre===0));
    assert.equal((await prevision()).autonomie,0);
    const s=lignes[0];
    await sortie(1,undefined,409);
    await api('/mouvements/sortie',{produit_id,equipement_id,demandeur:'Test',motif:'Remplacement',quantite:1,lignes:[{stock_id:s.id,quantite:1}]},409);
    await api('/mouvements/rebut',{stock_id:s.id,quantite:1,motif:'Test'},409);
    await api('/mouvements/transfert',{motif:'Remplacement',stock_id:s.id,quantite:1,destination_id:lignes[1].emplacement_id},409);
    await login('magasin');
    await api(path+'/approuver',{version:2},403);
    await api(path+'/remettre',{version:2},409);
    await api(path+'/preparer',{version:2});
    const livree=await concurrence([path+'/remettre',path+'/remettre'],3);
    assert.equal(livree.statut,'LIVREE');
    assert.equal(livree.historique.length,4);
    const sorties=await prisma.mouvement.findMany({where:{demande_id:ok.id}});
    assert.ok(sorties.length>=2 && sorties.every(m=>m.reference===livree.bon && m.document_ref===ok.reference));
    assert.equal(sorties.reduce((n,m)=>n+Number(m.quantite),0),120);
    assert.equal((await stock()).length,0);
  });
  await t.test('Maintenance préventive, droits et échéance unique sans mouvement de stock',async()=>{
    await login('magasin');
    await api('/interventions',undefined,403);
    await login('gestion');
    await api('/interventions');
    await api('/equipements',{},403);
    await login('maintenance');
    const machine = {code:randomUUID(),nom:'Pompe',atelier:'Essais'};
    const e=await api('/equipements',machine);
    const disponible = async () => (await api('/references?archivage=1')).equipements.find((m:{id:number}) => m.id === e.id).archivable;
    assert.equal(await disponible(), true);
    const correction={...machine,nom:'Pompe A',version:e.version};
    await api('/equipements/'+e.id,correction,200,'PUT');
    await api('/equipements/'+e.id,correction,409,'PUT');
    const avant=await prisma.mouvement.count({where:{produit_id}});
    const plan={equipement_id:e.id,produit_id,operation:'VIDANGE',quantite:1.5,echeance:'2025-01-01',intervalle_jours:30};
    const l=await api('/interventions',plan);
    assert.equal(await disponible(), false);
    await api('/interventions',plan,409);
    await api('/interventions',{...plan,intervalle_jours:0},400);
    assert.ok((await api('/interventions/echeances')).total>0);
    await api('/archives',{module:'Equipement',id:e.id,motif:'Machine occupée'},409);
    const path='/interventions/'+l.id;
    await api(path+'/reporter',{version:1,echeance:'2025-01-02'});
    const compte={version:2,statut:'REALISEE',commentaire:'Intervention terminée'};
    const demande={intervention_id:l.id,produit_id,equipement_id:e.id,quantite:1.5,motif:'Vidange'};
    const d=await api('/demandes',demande);
    await api('/demandes',demande,409);
    await api(path+'/cloturer',compte,409);
    await api('/demandes/'+d.id+'/annuler',{version:1});
    await api(path+'/cloturer',{...compte,version:1},409);
    const r=await api(path+'/cloturer',compte);
    await api(path+'/cloturer',compte,409);
    const suite=await prisma.intervention.findMany({where:{equipement_id:e.id,statut:'PLANIFIEE'}});
    assert.equal(suite.length,1);
    assert.equal(suite[0].echeance.toISOString(),r.prochaine);
    await api('/interventions/'+suite[0].id+'/cloturer',{...compte,statut:'ANNULEE',version:1});
    await api('/archives',{module:'Intervention',id:l.id,motif:'Dossier traité'},201);
    assert.equal(await disponible(), true);
    await api('/archives',{module:'Equipement',id:e.id,motif:'Retrait du parc'},201);
    await api('/interventions',plan,409);
    assert.equal(await prisma.intervention.count({where:{equipement_id:e.id}}),2);
    assert.equal(await prisma.mouvement.count({where:{produit_id}}),avant);
  });

  await t.test('Notifications personnelles, restauration, purge et résolution', async () => {
    await login('maintenance');
    const demande = await api('/demandes', { produit_id, equipement_id, quantite: 1, motif: 'Test notifications' });
    const filtre = '?categorie=DEMANDE&recherche=' + encodeURIComponent(demande.reference);
    await login('gestion');
    const liste = await api('/notifications' + filtre);
    assert.equal(liste.total, 1);
    const n = liste.lignes[0];
    const ids = [n.id];
    const resume = await api('/notifications/resume');
    assert.ok(resume.lignes.length <= 5 && resume.non_vues > 0);
    await api('/notifications/lecture', { ids, vue: true }, 200, 'PATCH');
    assert.equal((await api('/notifications/resume')).non_vues, resume.non_vues - 1);
    assert.equal((await api('/notifications' + filtre + '&etat=vues')).total, 1);
    await api('/notifications/lecture', { toutes: true, vue: true }, 200, 'PATCH');
    assert.equal((await api('/notifications/resume')).non_vues, 0);
    await api('/notifications/lecture', { ids, vue: false }, 200, 'PATCH');
    await api('/notifications/masquer', { ids });
    assert.equal((await api('/notifications' + filtre)).total, 0);
    assert.equal((await api('/notifications/archives' + filtre + '&masquees=1')).total, 1);
    await api('/notifications/restaurer', { ids });
    assert.equal((await api('/notifications' + filtre)).lignes[0].vue_le, null);
    await api('/notifications/masquer', { ids });
    assert.equal((await api('/archives/Notification/'+n.id)).statut,'MASQUEE');
    await api('/notifications/archives', { ids }, 403, 'DELETE');
    await login('magasin');
    assert.equal((await api('/notifications/archives' + filtre)).total, 0);
    await api('/archives/Notification/'+n.id,undefined,404);
    await api('/notifications/archives?utilisateur=' + n.destinataire_id, undefined, 403);
    await api('/notifications/restaurer', { ids }, 409);
    await login('admin');
    assert.equal((await api('/notifications' + filtre)).total, 1);
    assert.equal((await api('/notifications/archives' + filtre)).total, 1);
    await api('/notifications/archives', { ids: [n.id, 2147483647] }, 409, 'DELETE');
    assert.equal((await api('/notifications/archives' + filtre + '&utilisateur=' + n.destinataire_id)).total, 1);
    await api('/notifications/archives', { ids }, 200, 'DELETE');
    assert.equal(await prisma.notificationArchive.count({ where: { id: n.id } }), 0);
    assert.equal((await api('/journal?domaine=Notification')).total > 0, true);
    await login('gestion');
    await api('/notifications/archives?masquees=1');
    assert.equal((await api('/notifications' + filtre)).total, 0);
    await api('/demandes/' + demande.id + '/refuser', { version: 1, motif: 'Test de résolution' });
    await login('admin');
    assert.equal((await api('/notifications/archives' + filtre)).lignes[0].motif, 'RESOLUE');
    await login('maintenance');
    const propre = (await api('/notifications' + filtre)).lignes[0];
    await api('/notifications/lecture', { ids: [propre.id], vue: true }, 200, 'PATCH');
    assert.ok((await prisma.demande.findUniqueOrThrow({ where: { id: demande.id } })).vue_par_demandeur);
  });

  await t.test('Tableaux de bord : identité de session, confidentialité et compteurs', async () => {
    const besoin={produit_id,equipement_id,quantite:1,motif:'Essai tableau de bord'};
    await login(tiers);
    const autre=await api('/demandes',besoin);
    await login('admin');
    const admin=await api('/dashboard/priorites');
    assert.equal(admin.role,'ADMIN');
    assert.equal(admin.totalComptes,await prisma.utilisateur.count());
    assert.equal(admin.alertes,(await api('/dashboard/alertes')).alertes.length);
    assert.ok(admin.connexions.length > 0);
    assert.equal(admin.comptes.reduce((n:number,c:{_count:number})=>n+c._count,0),
      await prisma.utilisateur.count({where:{actif:true}}));
    assert.equal(admin.valeur,(await api('/dashboard')).valeur_stock);
    assert.equal(admin.comptages,await prisma.inventaire.count({where:{statut:'SOUMIS'}}));
    await login('maintenance');
    const propre=await api('/demandes',besoin);
    const perso=await api('/dashboard/priorites?role=ADMIN');
    assert.equal(perso.role,'MAINTENANCE');
    assert.equal(perso.demandes.lignes[0].reference,propre.reference);
    assert.ok(!perso.demandes.lignes.some((d:{reference:string})=>d.reference===autre.reference));
    assert.equal(perso.demandes.attente,(await api('/demandes')).filter((d:{statut:string})=>d.statut==='EN_ATTENTE').length);
    assert.equal(perso.entretien.retards+perso.entretien.prochaines,(await api('/interventions/echeances')).total);
    for(const k of ['comptes','mouvements','commandes','valeur'])assert.ok(!(k in perso));
    await login('magasin');
    const magasin=await api('/dashboard/priorites');
    assert.equal(magasin.demandes.attente,0);
    for (const [type, nombre] of [['ENTREE',magasin.receptions],['SORTIE',magasin.sorties]]) {
      const mouvements = await api('/mouvements?aujourd_hui=1&type='+type);
      assert.ok(mouvements.length > 0);
      assert.equal(new Set(mouvements.map((m:{reference:string}) => m.reference)).size, nombre);
    }
    assert.equal(magasin.ruptures,(await api('/produits')).filter((p:{actif:boolean;quantite:number})=>p.actif && p.quantite === 0).length);
    assert.equal(magasin.echeances,new Set((await api('/dashboard/alertes')).lots_bientot.map((l:{lot_id:number})=>l.lot_id)).size);
    assert.ok(magasin.demandes.lignes.every((d:{statut:string})=>['PRETE','APPROUVEE'].includes(d.statut)));
    assert.equal(magasin.commandes.total,(await api('/commandes')).filter((c:{reste:number})=>c.reste>0).length);
    assert.equal(magasin.comptages,await prisma.inventaire.count({where:{statut:'BROUILLON'}}));
    await login('gestion');
    const gestion=await api('/dashboard/priorites');
    assert.equal(gestion.demandes.attente,await prisma.demande.count({where:{statut:'EN_ATTENTE'}}));
    assert.equal(gestion.alertes.total,(await api('/dashboard/alertes')).alertes.length);
    assert.ok(!('comptes' in gestion));
    assert.equal(gestion.valeur,(await api('/dashboard')).valeur_stock);
    assert.equal(gestion.ruptures,magasin.ruptures);
  });

  await t.test('Prévisions et bilan mensuel, droits et rapprochement des coûts',async()=>{
    await login('maintenance');
    await api('/rapports/previsions',undefined,403);
    await login('magasin');
    await api('/rapports/previsions',undefined,403);
    await api('/rapports/consommation?jours=30',undefined,403);
    await api('/rapports/finances',undefined,403);
    await login('gestion');
    await api('/rapports/previsions?jours=0',undefined,400);
    await api('/rapports/finances?mois=2026-13',undefined,400);
    await api('/rapports/finances?mois=2999-01',undefined,400);
    const bilan=await api('/rapports/finances');
    const conso=await api('/rapports/consommation?jours='+Number(bilan.periode.au.slice(-2)));
    const somme=conso.reduce((n:number,c:{cout:number})=>n+c.cout,0);
    const cout=bilan.lignes.reduce((n:number,l:{actuel:{cout:number}})=>n+l.actuel.cout,0);
    assert.equal(cout.toFixed(3),somme.toFixed(3));
    assert.ok(bilan.lignes.some((l:{atelier:string})=>l.atelier));
  });

  await t.test('Magasin et maintenance — accès opérationnels sans montants, y compris dans les objets imbriqués', async () => {
    for (const role of ['magasin', 'maintenance']) {
      await login(role);
      const propres = role === 'magasin' ? ['/commandes','/inventaires'] : ['/interventions','/rapports/consommation?jours=30'];
      for (const chemin of ['/dashboard','/dashboard/alertes','/dashboard/priorites','/produits','/produits?archivage=1',
        '/stocks','/lots','/mouvements','/mouvements?produit_id='+produit_id,'/demandes', ...propres]) {
        const donnees = await api(chemin);
        assert.doesNotMatch(JSON.stringify(donnees), /"(prix_unitaire|cout_unitaire|cout|couts|valeur|valeur_stock|montant)":/, role + ' ' + chemin);
      }
      assert.ok((await api('/stocks')).some((s:{quantite:number}) => s.quantite > 0));
      for (const chemin of ['/rapports/finances','/devis','/achats','/ia/risques','/ia/performance','/journal','/utilisateurs'])
        await api(chemin,undefined,403);
    }
    await login('gestion');
    assert.ok('prix_unitaire' in (await api('/produits'))[0]);
    assert.ok('valeur' in (await api('/stocks'))[0]);
    assert.ok('couts' in await api('/dashboard/priorites'));
    assert.ok('montant' in (await api('/rapports/previsions'))[0]);
  });

  await t.test('Documents techniques du produit et consultation depuis le lot', async()=>{
    const chemin='/produits/'+produit_id+'/documents';
    await login('magasin');
    await api(chemin,{},403,'PUT');
    await login('gestion');
    await api(chemin,{fds_url:'fichier.pdf'},400,'PUT');
    await api(chemin,{fds_revision:'2026-01-01'},400,'PUT');
    await api(chemin,{ft_url:'https://example.org/fiche.pdf',fds_url:'https://example.org/securite.pdf',fds_revision:'2026-01-01'},200,'PUT');
    const lot=(await api('/lots')).find((l:{produit:{id:number}})=>l.produit.id===produit_id);
    assert.equal(lot.produit.ft_url,'https://example.org/fiche.pdf');
    assert.equal(lot.produit.fds_revision.slice(0,10),'2026-01-01');
    await api(chemin,{ft_url:null,fds_url:null,fds_revision:null},200,'PUT');
    const produit=await prisma.produit.findUniqueOrThrow({where:{id:produit_id}});
    assert.equal(produit.ft_url,null);
    assert.equal(Number(produit.stock_cible),200);
  });
  await t.test('Devis, décisions concurrentes, réception et évaluation des délais',async()=>{
    const offre={produit_id,fournisseur_id,reference:code,prix_unitaire:4.567,quantite:20,validite:'2090-01-01',delai_jours:3};
    await login('magasin');
    await api('/devis',undefined,403);
    await api('/devis',offre,403);
    await api('/achats',undefined,403);
    await login('gestion');
    await api('/devis',{...offre,validite:'2000-01-01'},400);
    await api('/commandes',{produit_id,fournisseur_id,prix_unitaire:5,quantite:20,livraison_prevue:'2001-01-01'},400);
    const {id}=await api('/devis',offre);
    await api('/devis',offre,409);
    const chemin='/devis/'+id+'/decision';
    await api(chemin,{action:'valider',prix_unitaire:0},400);
    const r=await Promise.allSettled([api(chemin,{action:'valider'}),api(chemin,{action:'valider'})]);
    assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
    await api(chemin,{action:'valider'},409);
    const bons=(await api('/commandes')).filter((b:{devis_id:number})=>b.devis_id===id);
    assert.equal(bons.length,1);
    assert.equal(bons[0].prix_unitaire,offre.prix_unitaire);
    assert.equal(bons[0].retard,0);
    assert.equal(bons[0].reste,20);
    const cle=bons[0].id;
    const lire=async()=>(await api('/commandes')).find((b:{id:number})=>b.id===cle);
    const hier=new Date(Date.now()+3600000-86400000);
    await prisma.commande.update({where:{id:cle},data:{livraison_prevue:hier}});
    assert.equal((await lire()).retard,1);
    await reception('DEV',1,4.5,cle);
    assert.equal((await lire()).statut,'LIVREE');
    assert.equal((await lire()).retard,1);
    const achats=(await api('/achats?jours=30')).filter((l:{commande_id:number})=>l.commande_id===cle);
    assert.equal(achats[0].montant,90);
    assert.equal(achats[0].prix,4.5);
    const refus=await api('/devis',{...offre,reference:code+'-2'});
    await api('/devis/'+refus.id+'/decision',{action:'refuser',motif:'Délai trop long'});
    await api('/devis/'+refus.id+'/decision',{action:'valider'},409);
    const expire=await api('/devis',{...offre,reference:code+'-3'});
    await prisma.devis.update({where:{id:expire.id},data:{validite:hier}});
    await api('/devis/'+expire.id+'/decision',{action:'valider'},409);
    await login('admin');
    const classe = await api('/archives?module=Devis&statut=EXPIRE&recherche='+code);
    assert.equal(classe.total,1);
    await api('/archives',{elements:[{module:'Devis',id:classe.lignes[0].id}]},200,'DELETE');
    assert.equal((await api('/archives?module=Devis&statut=EXPIRE&recherche='+code)).total,0);
    const avant = await prisma.mouvement.count();
    const livraison = await api('/archives',{module:'Commande',id:cle,motif:'Commande soldée'},201);
    assert.equal((await lire()).archive,true);
    await api('/archives/restaurer',{elements:[{module:'Commande',id:livraison.id}]});
    assert.equal((await lire()).archive,false);
    assert.equal(await prisma.mouvement.count(),avant);
    await api('/archives',{module:'Produit',id:produit_id,motif:'Reste en stock'},403);
    assert.ok((await api('/journal?domaine=Devis')).total>=5);
  });
  if (process.env.SEUIL_DOUBLE_VALIDATION_TND === '1000') await t.test('Devis au seuil — deux gestionnaires distincts', async () => {
    const achat = { produit_id, fournisseur_id, quantite: 100, prix_unitaire: 10 };
    await login('gestion');
    await api('/commandes', achat, 403);
    const devis = await api('/devis',{ ...achat, reference: code+'-seuil', delai_jours: 2, validite: '2090-01-01' });
    const decision = '/devis/'+devis.id+'/decision';
    await api(decision,{action:'valider'},403);
    assert.equal((await prisma.devis.findUniqueOrThrow({where:{id:devis.id}})).decision_at,null);
    await login('admin');
    await api(decision,{action:'valider'},403);
    const autre = 'gestion-'+randomUUID();
    await api('/utilisateurs', { nom:'Second gestionnaire', email:autre+'@demo.tn', role:'GESTIONNAIRE_STOCK', mot_de_passe:process.env.SEED_PASSWORD });
    await login(autre);
    const valide = await api(decision,{action:'valider'});
    assert.ok(valide.commande_id);
  });
  await t.test('Administration, révocation des sessions et confidentialité du journal', async () => {
    for (const role of ['gestion','magasin','maintenance']) {
      await login(role);
      await api('/journal?export=csv', undefined, 403);
      await api('/utilisateurs', undefined, 403);
      await api('/utilisateurs?photos=1', undefined, 403);
    }
    await login('admin');
    const admin = token;
    const moi = await api('/auth/me');
    await api('/utilisateurs/'+moi.id,{actif:false},400,'PATCH');
    const email = code.toLowerCase()+'@demo.tn';
    const secret = randomUUID();
    const compte = await api('/utilisateurs',{nom:'Compte test',email,role:'MAGASINIER',mot_de_passe:secret});
    await prisma.utilisateur.update({where:{id:compte.id},data:{changement_mdp_requis:false}});
    const chemin = '/utilisateurs/'+compte.id;
    const connexion = async () => (await api('/auth/login',{email,mot_de_passe:secret})).token;
    await api('/auth/login',{email,mot_de_passe:'invalide'},401);
    for (const changement of [{role:'MAINTENANCE'}, {revoquer:true}, {actif:false}]) {
      const ancien = await connexion();
      await api(chemin,changement,200,'PATCH');
      if ('actif' in changement) await api(chemin,{actif:true},200,'PATCH');
      token = ancien;
      await api('/auth/me',undefined,401);
      token = admin;
    }
    const acces = await api('/journal?domaine=Connexion&acteur='+compte.id);
    assert.equal(acces.total,4);
    assert.equal(acces.lignes.at(-1).action,'Connexion refusée');
    const historique = await api('/journal?domaine=Utilisateur&acteur='+moi.id+'&export=csv');
    const changements = historique.lignes.filter((j:{cible_id:number})=>j.cible_id===compte.id);
    // La désactivation déclenche également une entrée d’archivage dans la même transaction.
    assert.equal(changements.length,6);
    const classement = changements.filter((j:{action:string}) => j.action === 'Archivage');
    assert.equal(classement.length,1);
    assert.deepEqual(classement[0].apres,{motif:'DESACTIVE'});
    const changementRole = changements.find((j:{action:string}) => j.action === 'Changement de rôle');
    assert.deepEqual(changementRole.avant,{role:'MAGASINIER'});
    assert.deepEqual(changementRole.apres,{role:'MAINTENANCE'});
    assert.ok(!JSON.stringify([historique,acces]).includes(secret));
    assert.ok(!/mot_de_passe|session_version|\$2[aby]\$/.test(JSON.stringify([historique,acces])));
    assert.ok((await api('/utilisateurs')).find((c:{id:number})=>c.id===compte.id).derniere_connexion);
    assert.ok((await api('/journal?domaine=Produit&recherche='+code)).total>=1);
    await api('/journal?debut=2026-03-02&fin=2026-03-01',undefined,400);
    await api('/journal?tri=champ_inconnu', undefined, 400);
    await api('/journal?tri=date&sens=inconnu', undefined, 400);
    for (const sens of ['asc', 'desc']) {
      const url = '/journal?tri=date&sens=' + sens;
      const premiere = await api(url);
      const seconde = await api(url + '&page=2');
      const exportees = await api(url + '&export=csv');
      const lignes = [...premiere.lignes, ...seconde.lignes];
      assert.ok(lignes.length > premiere.taille);
      assert.deepEqual(lignes, exportees.lignes.slice(0, lignes.length));
      for (let i = 1; i < lignes.length; i++) {
        const a = lignes[i - 1], b = lignes[i];
        assert.ok(a.date === b.date ? a.id > b.id : sens === 'asc' ? a.date < b.date : a.date > b.date);
      }
    }
    await assert.rejects(prisma.journal.delete({where:{id:changements[0].id}}));
    assert.ok(await prisma.journal.findUnique({where:{id:changements[0].id}}));
    // Modification administrative de l'adresse : validation, droits et sessions.
    const ancienneSession = await connexion();
    const nouvelleAdresse = 'modifie-' + randomUUID() + '@demo.tn';
    for (const role of ['gestion', 'magasin', 'maintenance']) {
      await login(role);
      await api(chemin, { email: nouvelleAdresse }, 403, 'PATCH');
    }
    token = admin;
    await api(chemin, { email: 'invalide' }, 400, 'PATCH');
    await api(chemin, { email: ' ADMIN@DEMO.TN ' }, 409, 'PATCH');
    assert.equal((await prisma.utilisateur.findUniqueOrThrow({where:{id:compte.id}})).email, email);
    token = ancienneSession;
    await api('/auth/me');
    token = admin;
    const modifie = await api(chemin, { email: ' ' + nouvelleAdresse.toUpperCase() + ' ' }, 200, 'PATCH');
    assert.equal(modifie.email, nouvelleAdresse);
    token = ancienneSession;
    await api('/auth/me', undefined, 401);
    await api('/auth/login', { email, mot_de_passe: secret }, 401);
    token = (await api('/auth/login', { email: nouvelleAdresse, mot_de_passe: secret })).token;
    assert.equal((await api('/auth/me')).email, nouvelleAdresse);
    token = admin;
    const journalEmail = await api('/journal?domaine=Utilisateur&acteur='+moi.id);
    assert.ok(journalEmail.lignes.some((j: { cible_id: number; avant: { email?: string }; apres: { email?: string } }) =>
      j.cible_id === compte.id && j.avant?.email === email && j.apres?.email === nouvelleAdresse));
  });
  await t.test('Archives par rôle, désactivation, restauration et retrait atomique', async () => {
    await login('admin');
    const compte = await api('/utilisateurs', { nom: 'Test Archives', email: randomUUID()+'@demo.tn', role:'MAGASINIER', mot_de_passe:randomUUID() });
    await api('/utilisateurs/'+compte.id, {actif:false}, 200, 'PATCH');
    const comptes = await api('/archives?module=Utilisateur&recherche=USR-'+compte.id);
    assert.equal(comptes.desactives,1);
    assert.equal(comptes.lignes[0].role,'ADMIN');
    await login('gestion');
    assert.equal((await api('/archives/statistiques?module=Utilisateur')).total,0);
    const nom = 'Archive '+randomUUID();
    const f = await api('/fournisseurs',{nom,delai_livraison_jours:1});
    const dossier = {module:'Fournisseur',id:f.id,motif:'Fin du contrat'};
    const {id} = await api('/archives',dossier,201);
    const detail = '/archives/Fournisseur/'+id;
    const elements = [{module:'Fournisseur',id}];
    await api('/archives',dossier,409);
    assert.equal((await api(detail)).commentaire,dossier.motif);
    await api('/archives?role=ADMIN',undefined,403);
    await api('/archives/restaurer',{elements},403);
    await api('/archives',{elements},403,'DELETE');
    await login('maintenance');
    await api(detail,undefined,404);
    await api('/archives',dossier,403);
    assert.equal((await api('/archives?module=Fournisseur')).total,0);
    await login('magasin');
    assert.equal((await api(detail)).libelle,nom);
    await api('/archives',dossier,403);
    await login('admin');
    assert.equal((await api('/archives?motif=MANUEL&role=GESTIONNAIRE_STOCK&recherche='+encodeURIComponent(nom))).manuels,1);
    await api('/archives',{elements:[...elements,{module:'Produit',id:2147483647}]},409,'DELETE');
    await api(detail);
    await api('/archives/restaurer',{elements});
    await api(detail,undefined,404);
    await login('gestion');
    const autre = await api('/archives',dossier,201);
    await login('admin');
    await api('/archives',{elements:[{module:'Fournisseur',id:autre.id}]},200,'DELETE');
    await api('/archives/Fournisseur/'+autre.id,undefined,404);
    assert.equal((await prisma.fournisseur.findUniqueOrThrow({where:{id:f.id}})).actif,false);
    assert.equal((await api('/archives/statistiques?recherche='+encodeURIComponent(nom))).total,0);
  });
  await t.test('Sélections groupées, droits et annulation intégrale en cas de conflit', async () => {
    await login('gestion');
    const creer = async () => (await api('/fournisseurs',{nom:randomUUID(),delai_livraison_jours:1})).id;
    const ids = [await creer(), await creer()];
    const groupe = { module:'Fournisseur', motif:'Fin de contrat', ids };
    const liste = await api('/fournisseurs?archivage=1');
    const disponible = (id:number) => liste.find((f:{id:number}) => f.id === id).archivable;
    assert.deepEqual(ids.map(disponible),[true,true]);
    const lie = await prisma.fournisseur.findFirstOrThrow({where:{actif:true,produits:{some:{actif:true}}}});
    assert.equal(disponible(lie.id),false);
    await api('/archives', { ...groupe, ids:[...ids,lie.id] },409);
    await api('/archives', { ...groupe, ids:[ids[0],ids[0]] },400);
    await api('/archives', { ...groupe, ids:[...ids,2147483647] },409);
    assert.equal(await prisma.fournisseur.count({where:{id:{in:ids},actif:true}}),2);
    await api('/utilisateurs/desactiver',{ids},403);
    await login('magasin');
    await api('/archives',groupe,403);
    assert.equal((await api('/fournisseurs?archivage=1'))[0].archivable,undefined);
    await login('admin');
    await api('/archives',groupe,403);
    await login('gestion');
    const archives = await api('/archives',groupe,201);
    await login('admin');
    assert.equal(archives.ids.length,2);
    assert.equal(await prisma.fournisseur.count({where:{id:{in:ids},actif:false}}),2);
    const moi = await api('/auth/me');
    const comptes = [];
    for (let i=0; i<2; i++) {
      const u = await api('/utilisateurs',{nom:'Utilisateur sélection '+i,email:randomUUID()+'@demo.tn',role:'MAINTENANCE',mot_de_passe:randomUUID()});
      comptes.push(u.id);
    }
    await api('/utilisateurs/desactiver',{ids:[...comptes,moi.id]},400);
    await api('/utilisateurs/desactiver',{ids:[...comptes,2147483647]},409);
    assert.equal(await prisma.utilisateur.count({where:{id:{in:comptes},actif:true}}),2);
    await api('/utilisateurs/desactiver',{ids:comptes});
    assert.equal(await prisma.utilisateur.count({where:{id:{in:comptes},actif:false,session_version:{gt:0}}}),2);
    assert.equal(await prisma.archive.count({where:{module:'Utilisateur',source_id:{in:comptes},acteur_id:moi.id}}),2);
  });
});
