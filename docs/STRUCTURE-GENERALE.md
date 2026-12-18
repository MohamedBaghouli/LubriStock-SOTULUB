# Rapport sur la structure générale du projet LubriStock — SOTULUB

**Date :** 15 décembre 2026  
**Cadre :** projet de fin d’études en informatique appliquée à la gestion  
**Entreprise d’accueil :** Société Tunisienne de Lubrifiants, usine de Bizerte

## 1. Présentation et objectifs

LubriStock est une application web de démonstration consacrée à la gestion des stocks d’huiles et de graisses lubrifiantes. Elle couvre le suivi des produits depuis leur réception jusqu’à leur utilisation par les équipements, ainsi que les inventaires et la préparation du réapprovisionnement.

Le projet répond à plusieurs besoins : connaître les quantités disponibles, assurer la traçabilité des lots, contrôler les dates limites d’utilisation, organiser les demandes internes et faciliter les décisions d’achat. Il intègre également la maintenance préventive et une estimation du risque de rupture de stock.

Les données de démonstration sont fictives. Le présent rapport décrit la structure observée dans le dépôt ; il ne constitue pas une validation de l’application en conditions industrielles.

## 2. Architecture générale

L’application suit une architecture client-serveur. Le cœur métier est organisé en couches dans une API TypeScript. Un service Python distinct réalise les prédictions.

```mermaid
flowchart LR
    U[Utilisateur / navigateur] -->|HTTP :8080| W[web : Nginx et interface React]
    W -->|/api vers :4000| A[api : Express / TypeScript]
    A -->|Prisma / SQL :5432| D[(db : PostgreSQL 16)]
    A -->|HTTP :8000| M[ml : FastAPI / scikit-learn]
    D --- V[(Volume pgdata)]
    M --- P[(Volume modele)]
```

Le navigateur charge l’interface React depuis Nginx. Les appels commençant par `/api` sont transmis à Express. L’API vérifie les autorisations, applique les règles métier et accède à PostgreSQL par Prisma. Pour les prédictions, elle prépare les données puis interroge le service Python.

Dans la configuration Docker standard, seul le service web publie un port sur la machine hôte. La base, l’API et le service Python communiquent sur le réseau interne de Compose. Une indisponibilité du service IA est signalée sans bloquer les fonctions de gestion du stock.

| Partie | Technologies déclarées dans le projet | Responsabilité |
|---|---|---|
| Interface web | React 19, TypeScript, Vite 6, Tailwind CSS 4, Astryx | Navigation, formulaires, consultation et impression |
| API métier | Node.js 22, Express 4, TypeScript | Authentification, règles de gestion et API REST |
| Accès aux données | Prisma 5 | Modèles, requêtes et migrations |
| Base de données | PostgreSQL 16 | Persistance et intégrité des données |
| Intelligence artificielle | Python 3.12, FastAPI, scikit-learn | Classification du risque de rupture |
| Exécution | Docker Compose, Nginx | Construction, démarrage et accès web |

Les versions indiquées correspondent aux familles déclarées dans les manifestes ou les images Docker, et non à un relevé des paquets effectivement installés.

## 3. Organisation des fichiers

```text
LubriStock-SOTULUB/
├── README.md                     Présentation et procédures d’utilisation
├── .env.example                  Modèle de configuration locale
├── docker-compose.yml            Environnement standard
├── docker-compose.jury.yml       Environnement de soutenance
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma          Modèle relationnel
│   │   ├── migrations/            Évolution de la base
│   │   ├── seed.ts                Données de démonstration
│   │   ├── jury.ts                Préparation du scénario jury
│   │   ├── controle.sql           Contrôles de cohérence du stock
│   │   └── controle-gestion.sql   Contrôles des circuits métier
│   ├── src/
│   │   ├── app.ts                Assemblage de l’API
│   │   ├── server.ts             Démarrage du serveur
│   │   ├── config.ts             Configuration de l’API
│   │   ├── db.ts                 Accès à la base et transactions
│   │   ├── routes/               Points d’entrée HTTP
│   │   ├── middleware/           Authentification, rôles et erreurs
│   │   ├── services/             Opérations et lectures métier
│   │   └── domain/               Calculs et règles indépendants de HTTP
│   └── tests/                    Tests unitaires et d’intégration
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf                Fichiers web et relais vers l’API
│   ├── vite.config.ts            Construction et serveur de développement
│   └── src/
│       ├── main.tsx              Initialisation de l’interface
│       ├── App.tsx               Session, navigation et sélection des pages
│       ├── api.ts                Appels HTTP et gestion du jeton
│       ├── types.ts              Types partagés dans l’interface
│       ├── components/           Éléments réutilisables
│       └── pages/                Écrans fonctionnels
├── ml/
│   ├── Dockerfile
│   ├── requirements.txt          Dépendances Python
│   ├── main.py                   API de prédiction
│   ├── model.py                  Apprentissage et évaluation
│   └── test_model.py             Tests du modèle
└── docs/                         Documentation technique et de soutenance
```

Cette arborescence est volontairement simplifiée : elle met en évidence les fichiers qui expliquent le fonctionnement général.

### 3.1. Interface utilisateur : `frontend/`

L’interface est une application React dont la navigation utilise le fragment de l’URL, par exemple `#/catalogue`. Le fichier `App.tsx` sélectionne les pages et adapte les menus au rôle de l’utilisateur. Plusieurs écrans sont chargés à la demande.

Le dossier `pages/` rassemble notamment le tableau de bord, le catalogue, les lots, les mouvements, les inventaires, les demandes, la maintenance, les fournisseurs, les devis, les commandes, les rapports et l’intelligence artificielle.

Le dossier `components/` contient les éléments réutilisables : fenêtres de dialogue, notifications, barre supérieure, indicateurs et bons de stock imprimables. Le fichier `api.ts` centralise les requêtes vers `/api` et ajoute le jeton de session aux appels authentifiés.

### 3.2. Serveur métier : `backend/`

Le serveur sépare plusieurs responsabilités :

| Couche | Rôle | Exemples |
|---|---|---|
| Routes | Recevoir les requêtes et valider les entrées avec Zod | `stock.ts`, `demandes.ts`, `ia.ts` |
| Middleware | Contrôler l’identité, les droits et les erreurs | `auth.ts`, `errors.ts` |
| Services | Coordonner les lectures et les opérations transactionnelles | `mouvements.ts`, `reservations.ts`, `commandes.ts` |
| Domaine | Calculer sans dépendre des requêtes HTTP | `stock.ts`, `fefo.ts`, `pilotage.ts`, `calendrier.ts` |
| Persistance | Décrire et interroger les données | `schema.prisma`, `db.ts`, migrations SQL |

Le chemin habituel d’une opération de stock est : **route → service → règles du domaine et accès à la base**. Cette organisation reste pragmatique : certaines routes réalisent aussi directement des requêtes Prisma.

### 3.3. Service de prédiction : `ml/`

Le service Python expose des points d’entrée pour vérifier son état, prédire un risque, consulter les performances et réentraîner le modèle. L’API Express reste responsable des autorisations des utilisateurs.

Le modèle est un arbre de décision. Il exploite notamment le stock libre, les sorties nettes, la fréquence des sorties et les livraisons attendues. Il classe le risque selon trois situations : épuisement dans les sept prochains jours, épuisement entre huit et trente jours, ou absence d’épuisement observé dans cet horizon.

Au premier démarrage, l’apprentissage repose sur des scénarios simulés. Un réentraînement sur l’historique du dépôt est prévu lorsque les données sont suffisantes. Les observations d’apprentissage sont conservées en JSON dans le volume du service ; l’arbre est reconstruit au redémarrage. Les prédictions constituent une aide à la décision et ne déclenchent pas automatiquement une commande.

## 4. Structure de la base de données

Le schéma Prisma relie les données de référence aux opérations de stock et aux circuits de validation.

| Ensemble | Entités principales | Utilité |
|---|---|---|
| Administration | `Utilisateur`, `Journal` | Comptes, rôles et historique des actions |
| Référentiel | `Produit`, `Fournisseur`, `Conditionnement`, `Emplacement`, `Equipement` | Description des articles et de leur environnement |
| Stock | `Lot`, `Stock`, `Mouvement` | Quantités, localisation et traçabilité |
| Inventaires | `Inventaire`, `LigneInventaire` | Comptage physique et comparaison au théorique |
| Demandes internes | `Demande`, `Reservation`, `ActionDemande` | Besoins, quantités réservées et décisions |
| Achats | `Devis`, `Commande` | Offres, bons internes et suivi des réceptions |
| Maintenance | `Intervention` | Planification des vidanges et graissages |

Un produit possède plusieurs lots. Chaque lot peut être réparti entre plusieurs emplacements et conditionnements. Une ligne de stock est identifiée par la combinaison **lot, emplacement et conditionnement**.

Les mouvements enregistrent les entrées, sorties, transferts, retours et ajustements d’inventaire. Ils conservent les références nécessaires au suivi du produit, du lot et de l’utilisateur, ainsi que les liens éventuels avec une commande ou une demande.

Les quantités sont exprimées en litres ou en kilogrammes et stockées avec trois décimales. Les calculs métier utilisent des millièmes entiers pour limiter les écarts d’arrondi. La valorisation du stock repose sur un coût moyen pondéré par lot.

## 5. Modules fonctionnels et profils

| Module | Fonctions principales |
|---|---|
| Tableau de bord | Priorités selon le rôle, alertes et indicateurs de stock |
| Catalogue | Produits, caractéristiques, seuils et liens vers les documents techniques |
| Lots et dépôt | Localisation, dates limites, traçabilité et étiquettes QR |
| Mouvements | Réceptions, sorties, transferts, retours et mises au rebut |
| Inventaires | Comptage, contrôle des écarts et validation |
| Demandes | Création, approbation, réservation, préparation et remise |
| Maintenance | Équipements, interventions et prochaines échéances |
| Approvisionnement | Fournisseurs, besoins, devis, commandes et retards |
| Rapports | Consommation, valorisation, bilan mensuel et exports CSV |
| Intelligence artificielle | Risques de rupture, simulations et performances du modèle |
| Administration | Utilisateurs, révocation des sessions et journal d’activité |

Quatre rôles structurent l’utilisation :

- **Administrateur (`ADMIN`)** : administration des comptes, audit, supervision des opérations, gestion des archives, réentraînement du modèle et validation exceptionnelle justifiée des inventaires.
- **Gestionnaire de stock (`GESTIONNAIRE_STOCK`)** : gestion du référentiel, décisions sur les demandes, validation des inventaires et achats.
- **Magasinier (`MAGASINIER`)** : opérations physiques, comptages, réceptions et remise des produits réservés.
- **Maintenance (`MAINTENANCE`)** : demandes de lubrifiants et gestion des interventions sur les équipements.

L’interface adapte les menus, tandis que l’API impose les autorisations sur les opérations.

## 6. Exemple de circulation d’une demande

```mermaid
sequenceDiagram
    actor T as Maintenance
    participant I as Interface web
    participant A as API métier
    participant B as PostgreSQL
    actor G as Gestionnaire
    actor M as Magasinier
    T->>I: Saisir produit, équipement, quantité et motif
    I->>A: Créer la demande
    A->>B: Enregistrer EN_ATTENTE
    G->>A: Approuver depuis l’interface
    A->>B: Réserver les lots utilisables selon FEFO
    M->>A: Confirmer la préparation
    A->>B: Passer la demande à PRETE
    M->>A: Confirmer la remise
    A->>B: Déduire le stock et enregistrer la sortie en transaction
    A-->>I: Retourner la remise et la référence du bon
```

La réservation diminue le stock libre, mais conserve le stock physique. La remise déclenche la sortie réelle et produit un bon consultable et imprimable. Cette distinction permet de suivre séparément ce qui est présent au dépôt et ce qui reste disponible pour d’autres besoins.

La règle FEFO, « premier expiré, premier sorti », privilégie les lots utilisables dont la date limite est la plus proche. Les lots expirés sont exclus des sorties. Une dérogation à l’ordre FEFO nécessite un droit approprié et un motif.

## 7. Sécurité, cohérence et vérification

Les mots de passe des comptes sont hachés avec bcrypt. Après connexion, l’API délivre un jeton JWT conservé par l’interface dans `sessionStorage`. À chaque requête authentifiée, le serveur vérifie le compte, son rôle et la version de session. Une limitation des échecs de connexion est implémentée en mémoire.

Pour les opérations de stock, le projet utilise des transactions et des verrous sur les produits et les emplacements concernés. Ces mécanismes visent à empêcher les sorties concurrentes incompatibles et les dépassements de capacité. Les inventaires mémorisent la version des lignes de stock pour détecter les changements intervenus pendant le comptage.

Les mouvements sont protégés contre la modification et la suppression par un déclencheur PostgreSQL. Une erreur se corrige par une nouvelle opération. Le journal d’activité conserve les actions prises en charge par l’application, avec les valeurs avant et après lorsque cela s’applique.

Le dépôt contient plusieurs moyens de vérification :

- des tests unitaires sur les quantités, les règles FEFO, le calendrier et les prévisions ;
- des tests de reconstitution de l’historique destiné à l’IA ;
- des tests d’intégration API et PostgreSQL sur les droits, les transactions et les circuits métier ;
- des tests Python du modèle ;
- des scripts SQL de contrôle de cohérence ;
- des commandes de vérification TypeScript et de construction de l’interface.

La présence de ces vérifications est constatée dans les fichiers. Elles n’ont pas été exécutées dans le cadre de la rédaction de ce rapport.

## 8. Configuration et déploiement

Le fichier `docker-compose.yml` définit quatre services : `web`, `api`, `db` et `ml`. Les données PostgreSQL sont conservées dans le volume `pgdata` et les observations d’apprentissage dans le volume `modele`. Le démarrage de l’API applique les migrations avant de lancer le serveur.

La configuration locale repose sur un fichier `.env`, exclu de Git. Le modèle `.env.example` décrit les variables principales :

| Variable | Fonction |
|---|---|
| `POSTGRES_PASSWORD` | Mot de passe utilisé pour la connexion à PostgreSQL |
| `JWT_SECRET` | Secret de signature des jetons de session |
| `SEED_PASSWORD` | Mot de passe des comptes créés pour la démonstration |
| `WEB_PORT` | Port de l’interface standard, fixé à 8080 par défaut |

Le fichier `docker-compose.jury.yml` prépare un environnement de soutenance distinct : base `lubristock_jury`, données de démonstration et accès local sur le port 8081. Les volumes sont propres au projet Compose utilisé.

En développement sans Docker, l’interface Vite et l’API sont exécutées séparément. Le serveur Vite relaie les appels `/api` vers le port 4000. Pour un déploiement sur serveur, le README prévoit notamment un accès HTTPS et des sauvegardes PostgreSQL.

## 9. Limites et évolutions possibles

La structure couvre un circuit de gestion étendu, avec plusieurs simplifications documentées : les contenants entamés sont regroupés par ligne de stock, les commandes internes portent sur un seul produit et la capacité assimile un litre à un kilogramme. La lecture QR repose sur une douchette en mode clavier. Les emplacements ne disposent pas d’un écran de gestion dédié.

Le service IA doit être évalué sur des observations réelles avant de servir de référence opérationnelle. Ses résultats simulés ne démontrent pas une performance industrielle. La protection des connexions en mémoire correspond aussi à une exécution avec une seule instance d’API.

Les évolutions envisageables comprennent le suivi individuel des contenants, les commandes à plusieurs lignes, une gestion des capacités selon les propriétés physiques des produits, ainsi que l’automatisation des sauvegardes et des vérifications en intégration continue. Il s’agit de pistes proposées, et non de fonctionnalités attestées dans le dépôt.

## 10. Fichiers de référence

- [Présentation et procédures](../README.md)
- [Configuration Docker standard](../docker-compose.yml) et [configuration jury](../docker-compose.jury.yml)
- [Structure de l’API](../backend/src/app.ts) et [opérations de stock](../backend/src/services/mouvements.ts)
- [Schéma de la base de données](../backend/prisma/schema.prisma)
- [Navigation de l’interface](../frontend/src/App.tsx) et [accès à l’API](../frontend/src/api.ts)
- [Service de prédiction](../ml/main.py), [modèle](../ml/model.py) et [documentation IA](IA.md)
- [Préparation de la soutenance](SOUTENANCE.md)
