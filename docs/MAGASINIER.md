# Magasinier — actions et droits dans LubriStock

Le magasinier suit les quantités physiques, enregistre les mouvements et remet les produits réservés. Le gestionnaire de stock décide des achats et valide les inventaires. L’administrateur peut assurer une validation exceptionnelle justifiée.

## Actions disponibles

| Espace | Actions du magasinier |
| --- | --- |
| Tableau de bord | Consulter les demandes à préparer ou à remettre, les commandes à recevoir, les comptages ouverts, les ruptures réelles, les lots proches de la péremption, les bons du jour et les derniers mouvements. Actualiser les indicateurs et ouvrir les fiches concernées. |
| Vue du stock | Suivre les quantités en litres et en kilogrammes, la consommation par catégorie sur 7, 30 ou 90 jours, les produits sous le seuil et les lots expirés ou proches de leur échéance. |
| Catalogue | Rechercher et filtrer les produits. Consulter les seuils, le stock utilisable, les réservations, le disponible et les fournisseurs. Ouvrir les fiches techniques et de sécurité, repérer les documents manquants et exporter les listes en CSV. |
| Demandes de maintenance | Consulter les demandes approuvées, prêtes et livrées, les lots réservés et l’historique. Préparer les lots, marquer la demande prête, confirmer la remise et consulter le bon de sortie. La remise décrémente le stock. |
| Réception | Enregistrer une livraison complète ou partielle avec ou sans commande. Justifier toute réception sans commande. Renseigner le produit et le fournisseur si nécessaire, le bon de livraison, le lot, les dates, le conditionnement, la quantité et l’emplacement. Imprimer le bon de réception. |
| Sortie | Indiquer le produit, la quantité, le demandeur, l’équipement et le motif de la sortie directe. Vérifier la proposition FEFO et confirmer la sortie. Imprimer le bon. Les lots dont la date limite est la plus proche sont servis en priorité. |
| Transfert et retour | Transférer une quantité entre deux emplacements. Retrouver la sortie d’origine, vérifier le solde retournable et réintégrer la quantité dans le lot correspondant. |
| Journal des mouvements | Rechercher par référence, lot ou produit, filtrer par opération, ouvrir le détail et imprimer les justificatifs. La vue générale affiche les 500 derniers mouvements. |
| Lots et dépôt | Filtrer les lots par état et unité, consulter le plan et les emplacements, rechercher ou scanner un lot, consulter sa traçabilité même après épuisement, exporter son historique et imprimer son étiquette QR. |
| Inventaires | Créer une feuille pour le dépôt ou une zone. Saisir les contenants pleins et les quantités entamées, sauvegarder un brouillon, contrôler les écarts, imprimer et soumettre. Corriger une feuille rouverte par un responsable. |
| Approvisionnement | Consulter les fournisseurs et les commandes, vérifier les retards et reliquats, imprimer le détail et ouvrir la réception. |
| Notifications | Consulter ses alertes, les marquer vues ou non vues, les masquer et restaurer les alertes masquées encore actives. Consulter ses notifications archivées. |
| Archives | Consulter et filtrer les archives de produits, fournisseurs, commandes, inventaires, demandes livrées et notifications personnelles du rôle. Le magasinier ne peut pas archiver les dossiers métier. |
| Profil et aide | Modifier son nom, sa photo, son adresse électronique et son mot de passe. Changer la langue et le thème, consulter l’assistant et se déconnecter. |

## Limites du rôle

- **Achats** — consultation des fournisseurs et suivi des commandes. Aucun circuit distinct de demande interne de réapprovisionnement n’est activé. La création de commandes, l’annulation d’un reliquat, les devis, l’analyse des achats et la modification des fournisseurs sont réservés à la gestion.
- **Prix et finances** — les prix, coûts, budgets, valorisations et bilans financiers sont exclus des écrans, impressions, exports et réponses de l’API du magasinier. À la réception, le serveur applique le prix de la commande ou, sans commande, celui du catalogue. Le magasinier ne peut pas le remplacer.
- **IA et rapports** — le magasinier n’a accès ni aux rapports ni aux prévisions ou aux alertes prédictives. Les alertes de seuil et de péremption restent disponibles dans la vue du stock.
- **Stock** — aucune modification des produits, seuils ou documents techniques, aucune mise au rebut, dérogation FEFO, validation, réouverture ou annulation d’inventaire.
- **Demandes** — aucune création, approbation, annulation, libération de réservation ou décision de refus. Le magasinier prépare et remet les demandes déjà approuvées.
- **Administration** — aucun accès à la gestion des utilisateurs, au journal d’audit ou au planning de maintenance. Aucune restauration de dossier métier ni suppression définitive d’archive.
