GATE: FAIL 25 — contrôle initial du gabarit de site vitrine ; ce contrôle n’est pas une validation finale de l’écran de connexion.

# Vérification de la page de connexion

Le périmètre demandé est un écran de connexion centré, sans image dans le formulaire, sur les animations SOTULUB fournies. La palette et la police Inter de l’application sont conservées. Le formulaire conserve les appels d’authentification et la gestion du mot de passe déjà présents.

## Contrôles réalisés

- Vérification TypeScript, construction Vite et contrôle Astryx : réussis (27 contrôles Astryx, aucune erreur).
- Captures navigateur à 1440, 1024, 768, 390 et 320 pixels : formulaire centré et champs visibles.
- Le contrôle géométrique initial indique PASS pour débordement, collisions, texte coupé et taille des cibles tactiles.
- Fond vidéo local obtenu à partir des quatre GIF fournis ; aucune image distante. Affiche fixe en cas de réduction des animations ; arrêt de lecture lorsque l’onglet est masqué. Le bouton de pause a été retiré à la demande de l’utilisateur. Chaque GIF est lu une seule fois pendant 3 secondes ; la boucle complète dure 12 secondes.
- API accessible après redémarrage du service web.

## Résultat du contrôle générique

Le contrôle de site vitrine attend des sections marketing plein écran, une navigation commerciale, un titre décrivant une offre et des marges de page uniformes. Ces attentes sont incompatibles avec le formulaire étroit et centré demandé. Elles n’ont pas été appliquées à l’application et aucun contrôle n’a été désactivé ou modifié. Aucune dérogation automatique n’a été ajoutée.

Les familles signalées FAIL dans le contrôle initial sont :

- `hero-fill`
- `flush`
- `nav`
- `text-only`
- `cta`
- `copy-headline`
- `text-contrast`
- `photo-upscale`
- `hero-screen`
- `section-height`
- `section-air`
- `one-section`
- `container-edges`
- `focus-ring`

Les contrastes du nom de société et du pied de page ont été corrigés après ce contrôle. Le libellé LubriStock utilise désormais la couleur foncée du thème. Des contours de focus explicites sont présents sur les contrôles de connexion. Les captures finales ont été inspectées après ces corrections ; le contrôle marketing complet n’a pas été relancé.

Les GIF fournis mesurent 640 × 360 pixels : leur rendu en plein écran est plus doux qu’une vidéo haute définition. La résolution native a été conservée. Les règles de focus signalées dans le bundle Astryx et dans les écrans métier préexistants restent hors du périmètre de cette refonte.

La validation du formulaire par de véritables identifiants n’ont pas fait l’objet d’un test navigateur automatisé dans cette intervention. Le contrat de connexion côté API reste inchangé.

## Ajout des transitions GSAP

Le composant `FondConnexion` prépare le calque de transition pendant les 300 dernières millisecondes de chaque scène. Il recopie les images de la vidéo sur le calque déjà opaque, pour éviter que la nouvelle scène apparaisse avant le fondu. À 3, 6 et 9 secondes et au retour à zéro, GSAP fait disparaître le calque en 450 ms avec la courbe `power2.inOut`. La vidéo continue à sa vitesse normale.

Sans `requestVideoFrameCallback`, le composant utilise `currentTime` et arrête les copies 150 ms avant la coupure pour tenir compte du décalage possible entre l’horloge et l’image affichée. Si le navigateur saute toute la préparation, la vidéo continue sans restaurer une ancienne image.

Les événements vidéo et les rappels d’image sont retirés au démontage. Le hook `useGSAP` annule ses styles et son tween dans son contexte local, également lors d’un changement de préférence de mouvement. Les callbacks ne créent aucun tween supplémentaire. Le rendu initial fixe ne dépend pas d’un accès aux API navigateur pendant le rendu React.

Dans Chromium à 1280 pixels, l’opacité mesurée du calque à la première image des scènes à 3, 6, 9 et 0 secondes est passée de 0 avant correction à 1 après correction. Elle décroît ensuite jusqu’à 0. Un second essai à 390 pixels a simulé l’absence de `requestVideoFrameCallback`. Les deux essais ont validé les quatre fondus, la boucle de 12 secondes, la stabilité du formulaire, la conservation du focus, l’absence de bouton de pause et la reprise après masquage de l’onglet. L’application est rendue sous React StrictMode. Les démontages et remontages répétés ont été vérifiés par lecture du code de nettoyage, sans scénario navigateur distinct.

Le scénario navigateur « réduire les animations » a également validé trois assertions : absence du bouton de pause, vidéo sans source et arrêtée, et opacité du calque de transition à zéro. Vérification TypeScript, build Vite, construction Docker et contrôle Astryx réussis après l’ajout de GSAP.
