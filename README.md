# LubriStock — Gestion des stocks d’huiles et de graisses lubrifiantes

**Entreprise d’accueil du PFE 2026** · Société Tunisienne de Lubrifiants (SOTULUB), usine de Bizerte, Tunisie.

Ce projet de fin d’études en informatique appliquée à la gestion porte sur le suivi des huiles et des graisses, de la réception au réapprovisionnement. LubriStock est une application de démonstration réalisée dans le cadre du PFE.

Le [logo du portail de collecte](https://collecte.sotulub.com.tn/favicon.png) et la [photographie industrielle publiée par SOTULUB](http://www.sotulub.com.tn/sites/default/files/styles/banner/public/2022-05/1234567.jpg?itok=dwr25FlL) sont conservés dans `frontend/public/sotulub`. Leur affichage ne nécessite pas d’accès à Internet.

> Données de démonstration **fictives** (marques, fournisseurs, prix, machines).

## Prédiction du risque de rupture

Le module [Intelligence artificielle](docs/IA.md) associe un arbre de décision à l’historique du stock libre. Le service Python fonctionne dans Docker sur le réseau interne. Attendre son démarrage pour ouvrir [les prévisions](http://127.0.0.1:8080/#/ia). Le premier modèle est entraîné sur des scénarios fictifs. Les recommandations restent soumises aux règles d’achat et à la validation du responsable.

## Soutenance à Bizerte

Le [guide illustré](docs/Guide-Soutenance.pdf) présente le circuit de remise de 12 L et les quatre profils. La [fiche technique](docs/SOUTENANCE.md) explique les vérifications, les limites et la préparation d’une nouvelle répétition.

Depuis ce dossier, avec Docker Desktop démarré et les trois variables de `.env` renseignées, lancer la version réservée au jury.

```powershell
docker compose -p lubristock-jury -f docker-compose.jury.yml up -d --build
```

Ouvrir [la démo locale](http://127.0.0.1:8081). Le libellé **Démo jury** permet de la distinguer de l'application du port 8080. Chaque version dispose de sa propre base. Redémarrer conserve les actions déjà effectuées.

## 1. Architecture
```
Navigateur ── nginx (React, port 8080) ── /api ── Express + Prisma ── PostgreSQL 16
```
```
gestion-lubrifiants/
├── docker-compose.yml, .env.example
├── backend/
│   ├── prisma/        schema.prisma, migrations/, seed.ts
│   ├── src/domain/    calculs purs : unités, contenants entamés, FEFO
│   ├── src/services/  transactions de stock et lectures
│   ├── src/routes/    API REST + validation zod
│   ├── src/middleware/ JWT, rôles, erreurs
│   └── tests/         tests des calculs
└── frontend/src/      api.ts, components/, pages/
```
**Choix d'Express** (plutôt que NestJS ou FastAPI) : un seul langage (TypeScript) avec le frontend, peu de code
cérémonial, facile à expliquer en soutenance. La structure en couches (routes → services → domaine) reste nette.
Le routage et les graphiques en barres sont écrits à la main pour limiter les dépendances.

## 2. Règles métier
- Quantités en unité de base (L ou kg), calculées en millièmes entiers.
- Stock physique = contenants pleins × contenance + quantité entamée (ou vrac).
- Sortie : contenant entamé d'abord. FEFO par défaut ; lots expirés interdits ; dérogation = gestionnaire + motif.
- La DLUO reste valable le jour même ; « Expire bientôt » = 90 jours ou moins.
- Alertes sur le stock **utilisable** (hors expiré) : `≤ seuil_alerte`, puis `≤ stock_securite`.
- Le besoin proposé retire du stock cible le stock utilisable et le solde des commandes en cours. La proposition ne descend jamais en dessous de zéro.
- Un bon de commande interne porte sur un produit et un fournisseur. Il peut être livré en plusieurs fois. Annuler son solde conserve les réceptions précédentes. Aucun bon n’est transmis automatiquement.
- Le coût moyen pondéré est recalculé par lot, tous emplacements confondus. Pour 45 L à 5 TND/L et une nouvelle livraison de 20 L à 10 TND/L, le lot vaut 425 TND pour 65 L. Le calcul conserve douze décimales sur le coût unitaire. Les montants en TND sont affichés au millime.
- Une sortie est valorisée au coût moyen du lot. Un retour est réintégré au coût de la sortie d’origine. Un transfert ne change pas la valeur totale.
- Une nouvelle réception du même lot doit conserver le fournisseur et la DLUO. Si la proposition FEFO affichée a changé à la confirmation, demander une nouvelle proposition.
- Mouvements immuables (trigger PostgreSQL). Une erreur se corrige par un nouveau mouvement.
- Transactions avec verrou sur le produit et l'emplacement contre les sorties simultanées.
- Capacité d'un emplacement : 1 L compté comme 1 kg (simplification).
- Chaque ligne de stock dispose d’un numéro de version. Une modification pendant le comptage invalide la feuille, même si la quantité est ensuite rétablie. Recréer la feuille dans ce cas. Les écarts sont cumulés par emplacement pour vérifier la capacité finale. Une erreur de saisie peut être renvoyée en correction avant validation.

Remarque : la DLUO est conservée comme demandé ; pour les lubrifiants, bloquer les lots dépassés est un choix
de gestion à confirmer avec l'entreprise (une analyse peut parfois autoriser leur utilisation).

## 3. Rôles
| Action | ADMIN | GESTIONNAIRE | MAGASINIER | MAINTENANCE |
|---|---|---|---|---|
| Consulter catalogue, lots, rapports | ✔ | ✔ | ✔ | ✔ |
| Réception, sortie, transfert, retour, comptage | ✔ | ✔ | ✔ | |
| Catalogue, fournisseurs, rebut, dérogation FEFO, validation inventaire | ✔ | ✔ | | |
| Créer une commande ou annuler le solde | ✔ | ✔ | | |
| Consulter et réceptionner une commande | ✔ | ✔ | ✔ | |
| Créer une demande et modifier ou annuler ses propres demandes en attente | ✔ | | | ✔ |
| Approuver, refuser ou libérer une réservation | ✔ | ✔ | | |
| Préparer et remettre les lots réservés | ✔ | | ✔ | |
| Consulter le planning préventif et les comptes rendus | ✔ | ✔ | | ✔ |
| Gérer les équipements, planifier et clôturer les interventions | ✔ | | | ✔ |
| Utilisateurs | ✔ | | | |

### Devis, achats et délais de livraison

Dans **Approvisionnement → Devis**, l’administrateur et le gestionnaire enregistrent les offres en TND et les comparent pour un même produit et une même quantité. Chaque ligne de devis est identifiée par le fournisseur, la référence et le produit. La comparaison exclut les offres expirées, refusées ou déjà validées.

- **Examiner** permet de refuser une offre avec un motif ou de valider la commande au prix et à la quantité du devis. Une validation crée un seul bon interne, même en cas de clics simultanés. Les autres offres restent ouvertes. Annuler le solde du bon ne réactive pas le devis.
- La validité inclut la date indiquée, selon le calendrier de Bizerte. La date de livraison prévue est fixée à la validation, en ajoutant le délai du devis en jours calendaires. Pour une commande directe, le responsable confirme les valeurs et peut préciser la date. À défaut, le délai du fournisseur s’applique. Aucun envoi externe n’est effectué.
- **Commandes** permet au magasinier, au gestionnaire et à l’administrateur de suivre les retards. Un bon est en retard quand son échéance est dépassée et qu’il reste une quantité à recevoir. La migration ne reconstitue aucune échéance pour les anciens bons.
- **Analyse des achats** présente la valeur des entrées aux prix de réception, y compris les achats sans bon. Les montants correspondent aux biens reçus, sans suivi des règlements. Le prix moyen par produit et fournisseur est pondéré par les quantités. L’historique ouvre le bon de réception et les tableaux sont exportables en CSV.
- La ponctualité correspond à la proportion de bons intégralement reçus à temps parmi les bons avec échéance soldés sur la période. Les annulations et les bons sans échéance sont exclus. Un tiret indique l’absence de bons évaluables. Les soldes et retards encore ouverts sont affichés indépendamment de la période des réceptions.

### Traçabilité, étiquettes et documents

- **Lots et dépôt → Traçabilité** réunit les lots en stock et les lots épuisés. Cliquer sur le lot ou saisir son numéro dans le registre. Si plusieurs produits portent le même numéro, sélectionner le produit correspondant.
- La fiche regroupe les emplacements, les quantités physiques et les mouvements de ce lot depuis sa première réception. Un transfert interne ne change pas le solde global. Le bouton **Historique CSV** exporte le détail complet du lot.
- **Imprimer l’étiquette** prépare une étiquette de 100 × 60 mm. Utiliser le bon format dans le pilote et désactiver les en-têtes du navigateur. Le QR est généré dans le navigateur et contient l’adresse de la fiche sans jeton de session. L’accès nécessite une connexion à LubriStock.
- Sur le poste local, placer le curseur dans la recherche du registre et scanner le QR avec une douchette 2D en mode clavier, puis appuyer sur Entrée. Pour un téléphone, créer l’étiquette depuis une adresse stable accessible sur le réseau de l’usine. Une adresse localhost ou 127.0.0.1 désigne l’appareil qui la lit.
- **Catalogue → Documents techniques** permet de rechercher les fiches techniques (FT) et les fiches de données de sécurité (FDS), repérer les liens manquants et exporter la liste. L’administrateur et le gestionnaire renseignent les URL HTTP ou HTTPS et la révision de la FDS. Les fichiers sont hébergés par leur source. La présence d’un lien ne garantit ni son accessibilité ni la validité du document.
- Après une réception ou une sortie, le bon est imprimable au format A4. Pour le réimprimer, cliquer sur sa référence dans les mouvements ou la fiche du lot. Les sorties sur plusieurs lots affichent une ligne à la fois à l’écran et toutes les lignes à l’impression. Les visas sont à signer sur papier.

### Prévisions et achats

Dans **Approvisionnement → Besoins et prévisions**, sélectionner un historique de 30, 60 ou 90 jours. Le calcul porte sur les produits actifs et inclut le jour en cours à Bizerte.

- La consommation journalière correspond aux sorties moins les retours, divisées par le nombre de jours calendaires. Un total nul ou négatif ne permet pas de dater l’épuisement d’un stock positif.
- Le stock libre exclut les quantités expirées et réservées. L’autonomie donne le nombre de jours entiers couverts au rythme observé. L’estimation suppose ce rythme constant et ignore les livraisons et péremptions futures. La date n’est affichée que sur un horizon de dix ans.
- Le seuil de commande est le plus élevé entre le seuil d’alerte et le stock de sécurité augmenté de la consommation prévue pendant le délai fournisseur. Sans délai renseigné, le seuil d’alerte s’applique.
- Au seuil ou en dessous, la suggestion complète le stock libre et le solde des commandes non annulées pour atteindre la cible ou le seuil calculé si celui-ci est supérieur. Un reliquat peut couvrir le besoin sans garantir une livraison à temps. Le budget utilise les prix du catalogue.
- L’administrateur et le gestionnaire peuvent préparer un bon modifiable. Le magasinier consulte les prévisions. Aucune commande n’est enregistrée ni envoyée automatiquement.

### Bilan mensuel

Dans **Rapports → Bilan mensuel**, l’administrateur et le gestionnaire comparent les quantités nettes en litres et en kilogrammes et le coût de consommation en TND, par atelier puis par équipement. Les retours sont déduits à leur date, au prix historique de la sortie. Un coût net négatif est donc possible. Les équipements sont regroupés selon leur atelier actuel.

Deux mois clos sont comparés en entier. Pour un mois en cours, la période précédente s’arrête au même jour ou au dernier jour disponible. Les montants sont présentés au millime. L’impression et le CSV suivent le mois et l’atelier sélectionnés.

### Administration et journal d’activité

Dans **Utilisateurs → Comptes**, un administrateur peut corriger le nom, changer le rôle, désactiver ou réactiver un autre compte et révoquer ses sessions. La modification du rôle ou la désactivation invalide les anciens jetons dès la requête suivante, même après réactivation. La dernière connexion affichée correspond à la dernière authentification réussie enregistrée depuis la mise à jour.

Dans **Utilisateurs → Journal d’activité**, l’administrateur peut filtrer par utilisateur, domaine et période (heure de Tunis), rechercher une référence et ouvrir **Détails** pour comparer les valeurs modifiées. L’export CSV reprend toutes les pages filtrées, dans la limite de 5 000 événements par export. Pour un volume supérieur, réduire la période.

La migration `0007_journal` commence un historique sans reconstitution rétroactive. Les opérations métier réalisées dans l’application sont journalisées dans leur transaction. Les imports directs en base restent hors périmètre. Les connexions réussies, les refus d’authentification et les déconnexions explicites reçues par le serveur sont enregistrés. Un refus identifie le compte visé, sans prouver l’identité de la personne. Fermer un onglet ne produit aucun événement de déconnexion. Aucun mot de passe ni jeton n’est stocké dans le journal.

### Tableau de bord par rôle

À la connexion, la page d’accueil présente les priorités du rôle associé à la session. Les indicateurs ouvrent les listes filtrées et les lignes permettent de consulter les opérations concernées.

- **Administrateur** — valeur du stock, validations en attente, comptes actifs par rôle et derniers mouvements.
- **Gestionnaire** — demandes et inventaires à valider, alertes de stock et commandes à recevoir.
- **Magasinier** — demandes à préparer ou à remettre, réceptions en attente et inventaires en cours de comptage.
- **Maintenance** — demandes personnelles et planning partagé des interventions, avec les retards séparés des échéances à venir.

Le lien **Vue du stock** donne accès aux graphiques et au choix de la période. Les priorités sont actualisées toutes les minutes quand la page est visible, au retour sur la fenêtre ou à la demande.

### Demandes internes

1. Dans **Demandes**, la maintenance choisit un produit, un équipement, une quantité en L ou kg et indique son motif. Elle ne consulte que ses demandes.
2. Le gestionnaire examine la fiche. Un refus nécessite une justification. Une approbation réserve toute la quantité en privilégiant les lots utilisables dont l’échéance est la plus proche (FEFO). Si le stock libre ne suffit pas, la demande reste en attente.
3. Le magasinier voit les demandes approuvées, prêtes ou remises. Il prépare les lots indiqués et marque la demande comme prête. Le technicien retrouve alors sa demande dans la cloche.
4. La confirmation de remise déduit le stock physique et enregistre un seul bon de sortie, éventuellement réparti sur plusieurs lots. La fiche permet de consulter et d’imprimer ce bon.
5. Une réservation peut être libérée avant la remise par le gestionnaire avec une justification. La demande est alors annulée. Si un lot expire entre la réservation et la remise, il faut libérer la réservation et créer une nouvelle demande.

Le catalogue distingue le stock utilisable du stock libre après réservation. Le stock physique et sa valorisation changent à la remise. Les sorties directes restent disponibles pour les opérations hors demande. Les alertes dans la cloche sont actualisées à l’ouverture et toutes les minutes lorsque l’application est visible. Une demande prête reste signalée jusqu’au retrait.

Les migrations `0003_demandes` et `0004_lecture_demandes` ajoutent la traçabilité des demandes, des réservations, des bons et de la lecture des décisions.

### Maintenance préventive

Dans **Maintenance → Équipements**, créer la machine ou choisir un équipement existant. Planifier une vidange ou un graissage avec son produit et sa quantité prévisionnelle. Un intervalle vide correspond à une intervention ponctuelle. Si un intervalle est renseigné, la clôture crée la prochaine échéance à partir de la date effective de réalisation, selon le calendrier de Tunis. Une annulation ne déclenche aucune nouvelle échéance.

La cloche signale les retards et les échéances des sept prochains jours. **Suivre → Demander le lubrifiant** ouvre une demande préremplie à vérifier avant envoi. La machine et le produit correspondent à l’intervention. Une nouvelle demande liée est possible après refus ou annulation. Tant que la demande est ouverte, la clôture de l’intervention reste bloquée. Seule la remise déduit les quantités réservées. Le compte rendu et la date de clôture restent consultables dans **Historique**.

Les migrations `0005_maintenance` et `0006_lien_intervention` conservent les machines existantes. Le planning démarre vide, sans fréquence d’entretien imposée.

## 4. Démarrage (Docker)
```bash
cp .env.example .env          # puis remplir les trois secrets
docker compose up -d --build  # applique la migration au démarrage
docker compose exec api npm run seed
```
Ouvrir http://localhost:8080. Comptes : `admin@demo.tn`, `gestion@demo.tn`, `magasin@demo.tn`,
`maintenance@demo.tn` ; mot de passe = `SEED_PASSWORD`.

## 5. Développement sans Docker
Node 22 et PostgreSQL 16 requis.
```bash
cd backend && npm ci
printf 'DATABASE_URL=postgresql://USER:PASS@localhost:5432/lubrifiants\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
npx prisma generate && npx prisma migrate deploy
SEED_PASSWORD='MotDePasse-Demo1' npx tsx --env-file=.env prisma/seed.ts
npm run dev                         # API : port 4000
# autre terminal
cd frontend && npm ci && npm run dev   # http://localhost:5173
npm run typecheck                   # à lancer dans backend/ et frontend/
```

## 6. Déploiement sur un serveur (Ubuntu)
1. Installer Docker Engine et le plugin Compose (documentation officielle Docker).
2. Copier le projet, créer `.env`, puis `docker compose up -d --build`.
3. Placer un proxy HTTPS (Caddy ou nginx + Let's Encrypt) devant le port 8080. Ne pas exposer l'application en HTTP.
   Limiter le port à la machine : `ports: ["127.0.0.1:8080:80"]`.
4. N'exécuter le seed que sur un serveur de démonstration.
5. Sauvegarde : `docker compose exec -T db pg_dump -U lubrifiants lubrifiants > sauvegarde.sql`
6. Conserver les deux `package-lock.json` pour les installations avec `npm ci`.

## 7. Scénario de vérification : réception → sortie FEFO → alerte
Sur une base fraîchement initialisée :
1. Connexion `gestion@demo.tn`. Catalogue → **+ Produit** : code `TEST-01`, huile, unité L, sécurité 10, seuil 50, cible 200, prix 5.
2. Mouvements → Réception : lot `A`, DLUO dans 12 mois, Bidon 20 L × 3, emplacement A-R1.
3. Réception : lot `B`, DLUO dans 4 mois, Bidon 20 L × 2. Stock = 100 L.
4. Sortie de 55 L → **Proposer les lots** : 40 L du lot B, puis 15 L du lot A. Valider, imprimer le bon.
   Stock = 45 L, badge **Stock bas**.
5. Lots : le lot A affiche 2 pleins + 5 L entamés.
6. Réapprovisionnement : `TEST-01`, à commander 155 L.
7. Rapports → Fiche de Stock de `TEST-01` : solde final 45 L.
8. Connexion `maintenance@demo.tn` : le menu Mouvements est absent.

## 8. Mise à jour et contrôle de la base

Avant de mettre à jour une base existante, effectuer une sauvegarde et terminer ou annuler les comptages en cours. Le démarrage de l’API Docker applique les migrations. La migration `0002_gestion` ajoute les bons de commande, la version des stocks, les index et la précision de valorisation. Elle préserve les écritures historiques. Les incohérences antérieures doivent être rapprochées des justificatifs d’origine.

Depuis le dossier du projet, ces commandes exécutent le contrôle en lecture seule sur la base Docker.

```sh
docker compose cp backend/prisma/controle.sql db:/tmp/controle.sql
docker compose exec -T db psql -U lubrifiants -d lubrifiants -v ON_ERROR_STOP=1 -f /tmp/controle.sql
docker compose cp backend/prisma/controle-gestion.sql db:/tmp/controle-gestion.sql
docker compose exec -T db psql -U lubrifiants -d lubrifiants -v ON_ERROR_STOP=1 -f /tmp/controle-gestion.sql
```

Le premier contrôle rapproche les quantités par emplacement, les unités, la capacité et la valeur par lot. Le second vérifie les réservations, les demandes, les remises, les interventions et les achats. Chaque ligne retournée correspond à une incohérence à examiner. Ces contrôles ne modifient aucune donnée.

## 9. Tests

Dans `backend`, exécuter `npm test` pour les calculs. Les essais d’intégration créent des mouvements permanents dans une base de test distincte. Choisir une base locale vide dont le nom se termine par `_test`. Définir `DATABASE_URL` sans paramètres, `JWT_SECRET` et `SEED_PASSWORD` dans l’environnement du terminal de test, puis exécuter les commandes suivantes.

```sh
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run test:integration
npm run typecheck
```

Dans `frontend`, exécuter `npm run typecheck` puis `npm run build`.

## 10. Limites connues
- Les contenants entamés d'un même lot/emplacement sont cumulés (pas de numéro par fût).
- Mode « scan » : la douchette agit comme un clavier ; pas de lecture par caméra.
- Un article trouvé à l'inventaire sans ligne de stock s'enregistre par une réception.
- Jeton conservé dans sessionStorage ; limitation des tentatives de connexion en mémoire.
- Les emplacements sont définis hors de l’interface.
- Les bons de commande sont internes et limités à une référence par bon.
