# LubriStock · Fiche technique de soutenance

**PFE 2026 en informatique appliquée à la gestion**  
Société Tunisienne de Lubrifiants, usine de Bizerte. Les équipements, personnes, fournisseurs, commandes, prix et quantités sont fictifs. Les règles proposées sont à valider par les responsables du site avant toute utilisation réelle.

## Préparation sous Windows

Ouvrir Docker Desktop et PowerShell dans le dossier `gestion-lubrifiants`. Si le fichier `.env` est absent, copier `.env.example` et renseigner les trois secrets. Utiliser des valeurs aléatoires distinctes, un mot de passe PostgreSQL compatible avec une URL, un secret JWT long et au moins 10 caractères pour `SEED_PASSWORD`. Garder ce fichier privé. La première construction télécharge les images et les dépendances.

```powershell
docker compose -p lubristock-jury -f docker-compose.jury.yml up -d --build
docker compose -p lubristock-jury -f docker-compose.jury.yml ps
Invoke-RestMethod http://127.0.0.1:8081/api/health
```

Attendre que l’API soit indiquée comme saine. Le navigateur affiche **Démo jury** sur [le port 8081](http://127.0.0.1:8081). Les trois services de démonstration disposent de leur propre réseau et du volume PostgreSQL du projet `lubristock-jury`. Le port 8080 reste celui de l’application habituelle.

- **Répéter** dans quatre onglets ouverts indépendamment. Une session est conservée par onglet. Utiliser le mot de passe de la première initialisation de cette base. Modifier la variable ensuite ne change pas les mots de passe enregistrés.
- **Présenter** le [guide illustré](Guide-Soutenance.pdf). Chercher HYD-046 dans les demandes. Si la demande de 12 L est déjà remise, créer une nouvelle demande depuis Maintenance pour la même machine, sans la relier à l’intervention déjà traitée. Relever le nouveau solde initial. Les dates et alertes évoluent avec la date du dépôt.
- **Arrêter et reprendre** avec les commandes suivantes. Les données de répétition restent disponibles.

```powershell
docker compose -p lubristock-jury -f docker-compose.jury.yml stop
docker compose -p lubristock-jury -f docker-compose.jury.yml start
```

Pour repartir du jeu initial sans perdre une répétition, arrêter la démo puis démarrer le même fichier avec un nom de projet inédit, par exemple `docker compose -p lubristock-repetition2 -f docker-compose.jury.yml up -d --build`. Un seul projet peut occuper le port 8081 à la fois. Conserver le nom choisi pour les commandes suivantes.

## Architecture et règles de gestion

| Couche | Responsabilité |
| --- | --- |
| React, TypeScript et Vite | Navigation par profil, formulaires, contrôles de saisie et impression |
| Nginx | Distribution du front et transmission de /api à Express |
| Express, Zod et Prisma | Authentification, contrôle des droits et validation des transitions |
| PostgreSQL 16 | Mouvements, réservations, historiques et contraintes de cohérence |

Un article possède une unité de base. Un lot relie l’article au fournisseur et à la date limite d’utilisation optimale (DLUO). Le stock détaille le lot, l’emplacement et le conditionnement. Sa quantité correspond aux contenants pleins multipliés par leur contenance, plus la quantité entamée. Les litres et les kilogrammes restent séparés.

- **Réserver** diminue le disponible. Seules les demandes approuvées et prêtes immobilisent le stock. Le contrôle de version rejette une deuxième décision sur une demande déjà modifiée.
- **Servir** privilégie la DLUO valide la plus proche (FEFO). Les lots expirés sont exclus. Une dérogation à l’ordre nécessite un responsable et un motif. La remise inscrit les sorties et actualise les quantités dans la même transaction. Le verrou sur l’article protège les écritures concurrentes.
- **Valoriser** deux livraisons du même lot utilise le coût moyen pondéré sur le solde. Pour 100 L à 8 TND et 50 L à 11 TND, le coût devient (100 × 8 + 50 × 11) / 150 = 9 TND/L. Un retour reprend le coût historique de sortie. Le tarif catalogue peut donc différer du coût du lot.
- **Compter** enregistre une photographie des quantités. Si une ligne a changé entre le comptage et la validation, refaire le comptage. La feuille « Jury · Contrôle de la cuve C » est soumise pour validation avec 70 L.
- **Acheter** compare les devis actifs à quantité égale. Une réception partielle conserve le reliquat. Sur ENG-220, 80 L commandés moins 20 L reçus laissent 60 L.

## Vérifications reproductibles

Voir les sections 8 et 9 du [README](../README.md) pour les commandes de contrôle et de test. Les tests d’intégration écrivent dans une base dédiée au suffixe `_test`. Garder une base distincte pour les manipulations manuelles.

| Vérification effectuée | Résultat |
| --- | --- |
| TypeScript, API et interface | Compilation réussie et production Vite générée |
| Calculs et intégration | 8 tests unitaires et 17 scénarios API avec PostgreSQL réussis |
| Navigation principale sous Chrome | 33 entrées cumulées sur les quatre profils, vérifiées à 1 366 × 625 et 360 × 640 |
| Journal | 10 lignes affichées, 21 au déclenchement de l’impression, retour à 10 |
| Droits de maintenance | Liste et détail des inventaires ainsi que proposition de sortie FEFO refusés. Lots et consommation accessibles |
| Remise HYD-046 | Approbation, préparation et remise testées sur une copie. Un seul bon pour 12 L |
| SQL en lecture seule | Aucun écart relevé par les deux requêtes sur les bases habituelle, jury et de répétition |
| Diagnostic Astryx | Aucune erreur. Avertissement sur le chemin de l’exécutable local sous Windows |

Les contrôles SQL couvrent les soldes, capacités, unités, coûts, réservations, demandes, bons, interventions et achats. Ils signalent des divergences éventuelles sans réécrire le journal. Conserver une sauvegarde de la base avant une migration. Exemple pour la démo sans redirection binaire dans PowerShell.

```powershell
docker compose -p lubristock-jury -f docker-compose.jury.yml exec -T db pg_dump -U lubrifiants -Fc -f /tmp/jury.dump lubristock_jury
docker compose -p lubristock-jury -f docker-compose.jury.yml cp db:/tmp/jury.dump ./jury.dump
```

**Limites à présenter.** Un bon de commande porte sur un produit. Le journal non filtré charge les 500 derniers mouvements. Les essais de mise en page utilisent des fenêtres Chrome redimensionnées. Les longues listes, un clavier virtuel ou un fort agrandissement peuvent nécessiter un défilement interne. Aucun essai de charge industrielle n’a été réalisé.
