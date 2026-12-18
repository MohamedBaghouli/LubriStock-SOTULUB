# Intelligence artificielle · Prévention des ruptures

Dans **Intelligence artificielle**, LubriStock estime si le stock libre d’un produit risque de s’épuiser au cours des 30 prochains jours. L’arbre de décision classe le délai avant la première fin de journée sans stock libre. Il ne mesure ni la demande non satisfaite ni les arrêts de production.

## Démonstration en trois minutes

1. Se connecter à [la démo](http://127.0.0.1:8081/#/ia) comme gestionnaire. Ouvrir **Prédictions**, rechercher COU-SOL puis ouvrir **Détails**. Lire les décisions effectivement prises par l’arbre. Chaque comparaison porte sur une variable et son seuil appris.
2. Ouvrir **Simuler**. Essayer 5 L libres, 180 L de sorties nettes en 30 jours, 10 jours de sortie et 0 L de livraison. Refaire le calcul avec 500 L libres. Les choix ne modifient ni le stock ni les bons. Pour tester un délai, saisir une quantité attendue positive. Deux hypothèses peuvent aboutir à la même feuille.
3. Dans **Performance du modèle**, déplier l’arbre et comparer les résultats à l’autonomie simple. Dans la matrice, les lignes représentent les classes observées et les colonnes les prédictions.
4. Dans **Détails**, la préparation d’un achat ouvre le formulaire existant quand le besoin est positif. Le gestionnaire vérifie fournisseur, quantité, prix et délai. Fermer sans valider pour une répétition.

| Profil | Analyse et prédictions | Simulations, achats conseillés et performance | Réentraînement |
|---|---|---|---|
| Administrateur | Oui | Conseils et performance en lecture, sans simulation | Oui |
| Gestionnaire | Oui | Oui | Non |
| Maintenance | Non | Non | Non |
| Magasinier | Non | Non | Non |

Le magasinier et le technicien de maintenance conservent les alertes de seuil et de péremption dans la vue du stock. Ces alertes reposent sur les quantités et les dates des lots, sans appel au modèle.

Express contrôle les autorisations. Le service Python reste interne au réseau Docker. Les routes authentifiées sont `GET /api/ia/risques`, `POST /api/ia/simuler`, `GET /api/ia/performance` et `POST /api/ia/entrainer`.

## Illustrations pour la soutenance

![Vue d’ensemble des risques de rupture](ia/analyse.png)

La fiche de COU-SOL illustre la différence entre prédiction et calcul de commande. Dans cet exemple, les 70 L libres et les 430 L de sorties nettes donnent 4,88 jours d’autonomie. Le délai fournisseur est de 21 jours. Le besoin pendant ce délai vaut 301 L. Avec 40 L de sécurité, la cible calculée atteint 341 L. Après déduction du stock libre, la proposition est de 271 L.

![Décisions de l’arbre pour le fluide de coupe](ia/details.png)

Voir également la [simulation](ia/simulation.png) et la [comparaison des méthodes](ia/performance.png). Les chiffres proviennent de la démo du 15 décembre 2026.

## Fonctionnement

- **Stock actuel**. Les lots périmés et les quantités réservées sont exclus du disponible. Un stock libre nul est signalé directement comme épuisé. Avec un solde positif et des sorties nettes nulles ou négatives, le risque reste non estimé.
- **Variables**. L’autonomie correspond à 30 × stock libre / sorties nettes. Les sorties nettes déduisent les retours. La deuxième variable ajoute au stock les reliquats datés des 30 prochains jours. Les autres variables sont le nombre de jours avec sortie et le délai de la première livraison. Le code 31 indique une absence de livraison prévue dans la fenêtre. Les commandes en retard, sans date ou annulées sont exclues de cette projection. Le calcul utilise des ratios pour respecter les unités L et kg.
- **Cible**. Risque élevé si le stock libre tombe à zéro de J+1 à J+7, moyen de J+8 à J+30, faible si aucun épuisement n’est observé pendant cette période. Ces catégories constituent une hypothèse de gestion à valider avec le dépôt.
- **Achats**. La quantité conseillée est calculée par la règle existante de réapprovisionnement, avec stock cible, stock de sécurité, seuil, délai fournisseur et tous les reliquats ouverts. Un retard doit être vérifié avant de passer une autre commande. Aucune commande n’est envoyée automatiquement.

## Apprentissage et limites

Au premier démarrage, le modèle utilise 24 groupes de scénarios fictifs reproductibles. Pour chaque scénario, le générateur simule une consommation passée puis des sorties futures et un aléa de livraison. Le solde futur détermine la classe. Les données d’exercice restent séparées de PostgreSQL.

Le bouton **Réentraîner** relit le journal du dépôt. À partir de 750 journées civiles closes à Bizerte, le backend forme 24 observations possibles par produit, chacune avec 30 jours de consommation passée et 30 jours de suivi futur. Il reconstitue les soldes avec mouvements, DLUO, approbations, annulations et remises. Les livraisons postérieures au jour observé ne diminuent pas le reliquat utilisé comme entrée. Les périodes sans consommation nette ou déjà épuisées sont exclues.

Le classifieur Scikit-learn utilise une profondeur maximale de 4, au moins 10 exemples par feuille et une graine fixe. Les 18 premières périodes servent à l’apprentissage et les 6 dernières à l’évaluation. Pour passer aux données du dépôt, le projet exige au moins 120 observations d’apprentissage, dont 10 par classe, et 30 de test. Ce sont des minima techniques proposés pour ce PFE. Le dépôt et les scénarios simulés ne sont jamais mélangés. Un modèle du dépôt déjà entraîné reste en place si les données deviennent insuffisantes.

Les observations numériques du dernier réentraînement sont conservées en JSON dans le volume Docker `modele` du projet. Elles ne contiennent aucun nom ni identifiant. L’arbre est reconstruit au redémarrage. Le réseau ne transmet au service de prédiction que les quantités et durées utiles.

**Résultats de démonstration**. Sur 479 exemples simulés réservés au test, l’arbre a classé correctement 375 cas (78,3 %) contre 355 (74,1 %) pour l’autonomie seule. Pour la classe élevée, il a retrouvé 24 cas sur 42 contre 32 sur 42. L’amélioration de l’exactitude globale ne suffit donc pas à justifier le remplacement des alertes métier. Le score F1 macro donne le même poids aux trois classes. Les performances réelles nécessitent des observations et une validation du site.

Le modèle ne connaît pas les futures interventions imprévues ni les corrections de données saisies tardivement. Les décisions détaillées affichent des valeurs arrondies. Une panne du service IA laisse accessibles les fonctions de gestion.

## Exécution et vérification

Depuis le dossier du projet avec Docker Desktop et le fichier `.env` configuré comme dans le README, choisir l’une des deux commandes de démarrage.

```powershell
docker compose up -d --build
docker compose -p lubristock-jury -f docker-compose.jury.yml up -d --build
```

Attendre le statut sain de ml dans `docker compose ps`. Les deux projets utilisent des volumes séparés. Pour le mode local sans Docker, installer les paquets de `ml/requirements.txt` dans un environnement Python 3.12, puis exécuter `python -m uvicorn main:app --host 127.0.0.1 --port 8000` depuis ml. L’API utilise `ML_URL` et prend par défaut http://127.0.0.1:8000.

Les tests de reconstitution sont lancés par `npm test` dans backend. Pour les tests API complets, configurer la base isolée indiquée dans le README et définir ML_URL vers un service de test prêt. Les tests Python se lancent avec `docker compose exec -T ml python -m unittest test_model`.
