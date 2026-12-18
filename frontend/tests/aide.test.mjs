// node --experimental-strip-types --test tests/aide.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { guide, rechercher, expliquer } from '../src/aide.ts';

const commun = [
  ['', 'Tableau de bord'], ['catalogue', 'Catalogue'], ['demandes', 'Demandes'],
  ['lots', 'Lots et dépôt'], ['ia', 'Intelligence artificielle'],
];
const depot = [
  ['mouvements', 'Mouvements'], ['inventaire', 'Inventaires'],
  ['fournisseurs', 'Approvisionnement'], ['rapports', 'Rapports'],
];
const maintenance = ['maintenance', 'Maintenance'];
const admin = guide('ADMIN', [...commun, ...depot, maintenance, ['utilisateurs', 'Utilisateurs']]);

test('Chaque question retrouve sa propre réponse et chaque espace est expliqué', () => {
  assert.equal(admin.definitions.length, 11);
  for (const aide of [admin, guide('GESTIONNAIRE_STOCK', [...commun, ...depot, maintenance]),
    guide('MAGASINIER', [...commun, ...depot]), guide('MAINTENANCE', [...commun, maintenance, ['rapports','Rapports']])]) {
    for (const fiche of aide.fiches) {
      assert.equal(rechercher(fiche.question, aide).texte, fiche.reponse, fiche.question);
      assert.ok(!expliquer(fiche, aide).choix.includes(fiche));
    }
  }
});

test('La recherche comprend accents, pluriels et formulations courantes', () => {
  for (const [question, attendu] of [
    ['comment utiliser cette app', /tableau de bord/],
    ['créer un utilisateur', /Nouvel utilisateur/],
    ['définition de l’espace maintenance', /planning/],
    ['Journal des mouvements', /journal des mouvements/],
    ['mode sombre', /thème/],
    ['Où est mon profil ?', /initiales/],
  ]) assert.match(rechercher(question, admin).texte, attendu, question);
  assert.equal(rechercher('quels sont les espaces ?', admin).choix.length, 11);
  assert.ok(rechercher('exporter', admin).choix.length >= 2);
  assert.match(rechercher('xyz', admin).texte, /pas trouvé/);
});

test('Les espaces, actions et liens sont filtrés avant la recherche', () => {
  const technicien = guide('MAINTENANCE', [...commun, maintenance, ['rapports', 'Rapports']]);
  assert.ok(!technicien.fiches.some(f => f.route?.startsWith('ia') || /valorisation|prix|bilan mensuel|prédiction/i.test(f.reponse)));
  assert.match(rechercher('Rapports', technicien).texte, /quantités consommées par équipement/);
  assert.equal(rechercher('Comment suivre la consommation ?', technicien).route, 'rapports/conso');
  assert.equal(rechercher('Intelligence artificielle', technicien).route, undefined);
  const magasinier = guide('MAGASINIER', [...commun, ...depot]);
  assert.ok(!magasinier.fiches.some(f => /^(ia|rapports)(\/|$)/.test(f.route) || /valorisation|prix|bilan mensuel|prévision|besoins prévus/i.test(f.reponse)));
  for (const question of ['Rapports', 'Intelligence artificielle', 'prévisions'])
    assert.equal(rechercher(question, magasinier).route, undefined);
  assert.equal(rechercher('Comment suivre les commandes ?', magasinier).route, 'fournisseurs/commandes');
  const gestion = guide('GESTIONNAIRE_STOCK', [...commun, ...depot, maintenance]);
  for (const question of ['créer une demande','approuver une demande','préparer une demande','créer une commande','simuler un scénario','reception'])
    assert.equal(rechercher(question, admin).route, undefined, question);
  assert.match(rechercher('créer des PRODUITS', gestion).texte, /Nouveau produit/);
  assert.match(rechercher('reception', magasinier).texte, /bon de livraison/);
  assert.match(rechercher('comment faire une demande', technicien).texte, /Nouvelle demande/);
  for (const aide of [technicien, magasinier, gestion]) {
    assert.equal(rechercher('Utilisateurs', aide).route, undefined);
    assert.equal(rechercher('créer une demande', aide).route, aide === technicien ? 'demandes' : undefined);
    assert.equal(rechercher('approuver une demande', aide).route, aide === gestion ? 'demandes' : undefined);
    assert.equal(rechercher('préparer une demande', aide).route, aide === magasinier ? 'demandes' : undefined);
    assert.equal(rechercher('bilan mensuel', aide).route, aide === gestion ? 'rapports/finances' : undefined);
    assert.equal(rechercher('réception', aide).route, aide === technicien ? undefined : 'mouvements');
  }
});
