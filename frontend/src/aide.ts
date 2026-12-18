import type { Role } from './types';

export type Fiche = {
  question: string;
  reponse: string;
  alias: string[];
  route?: string;
  roles?: Role[];
  accueil?: boolean;
};

const gestion: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK'];
const demandeurs: Role[] = ['MAINTENANCE'];
const magasin: Role[] = ['MAGASINIER'];
const responsable: Role[] = ['GESTIONNAIRE_STOCK'];
const depot: Role[] = ['GESTIONNAIRE_STOCK', 'MAGASINIER'];

export const debut: Fiche = {
  question: 'Comment utiliser LubriStock ?',
  alias: ['aide', 'bonjour', 'salut', 'démarrer', 'application', 'guide', 'premiers pas', 'prise en main'],
  reponse: 'Commencez par le tableau de bord pour repérer vos priorités. Ouvrez le menu latéral pour choisir un espace, puis utilisez sa recherche et ses filtres. Les actions disponibles dépendent de votre rôle.',
  route: '',
};
export const espaces: Fiche = {
  question: 'Quels sont les différents espaces ?',
  alias: ['menu', 'modules', 'rubriques', 'espaces', 'navigation', 'fonctionnalités'],
  reponse: 'Choisissez un espace de votre menu pour découvrir son utilité et les actions disponibles.',
};
const stock: Fiche = {
  question: 'Comment consulter le stock ?',
  alias: ['stock', 'quantités disponibles', 'vue du stock', 'niveau de stock'],
  reponse: 'Ouvrez « Vue du stock » depuis le tableau de bord pour consulter les totaux et la consommation. Pour une référence précise, recherchez son code dans le Catalogue.',
  route: '?vue=stock',
};
const profil: Fiche = {
  question: 'Comment modifier mon profil ?',
  alias: ['profil', 'compte', 'modifier nom', 'adresse email', 'changer mail', 'photo de profil', 'importer une photo', 'avatar'],
  reponse: 'Cliquez sur votre photo ou vos initiales en haut à droite, puis sur « Profil ». Dans « Informations », importez une photo ou modifiez votre nom ou votre adresse e-mail, puis enregistrez. Un changement d’adresse nécessite votre mot de passe actuel.',
};

const generales: Fiche[] = [
  debut, espaces, stock, profil,
  {
    question: 'Comment changer la langue ?', alias: ['langue', 'traduction', 'language', 'اللغة'],
    reponse: 'Ouvrez le bouton de langue à côté du thème et choisissez Français, العربية ou English. Votre navigateur mémorise votre choix.',
  },
  {
    question: 'Comment changer mon mot de passe ?', alias: ['mot de passe', 'mdp'],
    reponse: 'Ouvrez « Profil » depuis le menu du compte, puis « Mot de passe ». Saisissez votre mot de passe actuel et deux fois le nouveau (10 caractères minimum). Confirmez puis reconnectez-vous. Ne saisissez aucun mot de passe dans ce chat.',
  },
  {
    question: 'Comment me déconnecter ?', alias: ['déconnexion', 'quitter session'],
    reponse: 'Cliquez sur votre photo ou vos initiales en haut à droite. Choisissez « Déconnexion » et confirmez pour quitter votre session.',
  },
  {
    question: 'Comment changer le thème ?', alias: ['mode sombre', 'mode clair', 'dark', 'light'],
    reponse: 'Utilisez le bouton de thème à côté de la cloche dans la barre supérieure. Le navigateur conserve votre choix pour vos prochaines visites.',
  },
  {
    question: 'Pourquoi certaines actions sont-elles absentes ?', alias: ['rôle', 'droits', 'accès', 'permissions', 'bouton absent'],
    reponse: 'Votre rôle détermine les espaces et les boutons disponibles. Certaines actions dépendent aussi de l’état du dossier. Vérifiez votre rôle dans « Profil » et contactez votre administrateur si nécessaire.',
  },
];

type Sujet = {
  definition: string;
  alias?: string[];
  fiches: Fiche[];
};

const sujets: Record<string, Sujet> = {
  '': {
    definition: 'Le tableau de bord rassemble vos priorités et les raccourcis associés à votre rôle. Sélectionnez un indicateur pour examiner les éléments concernés.',
    alias: ['accueil', 'priorités', 'dashboard'],
    fiches: [{
      question: 'Où voir les alertes ?', alias: ['notifications', 'cloche', 'alerte stock'],
      reponse: 'Cliquez sur la cloche en haut à droite. Parcourez les alertes disponibles et sélectionnez une ligne pour ouvrir le détail correspondant.',
    }],
  },
  archives: {
    definition: 'Les archives regroupent les éléments désactivés, annulés, refusés, expirés ou archivés dans votre périmètre.',
    fiches: [{
      question: 'Qui peut supprimer une archive ?', alias: ['archiver', 'suppression des archives'],
      reponse: 'Seul un administrateur peut retirer une archive du registre. Les dossiers métier et leur historique sont conservés.',
    }],
  },
  notifications: {
    definition: 'La cloche affiche les cinq dernières notifications. « Afficher tout » ouvre la liste avec les filtres et les actions groupées.',
    fiches: [{
      question: 'Comment restaurer une notification masquée ?', alias: ['masquées', 'restaurer une alerte'],
      reponse: 'Dans Notifications, ouvrez Masquées, sélectionnez les lignes et choisissez Restaurer. Une alerte résolue reste consultable dans Archives.',
    }],
  },
  catalogue: {
    definition: 'Le Catalogue regroupe les références de lubrifiants. Recherchez un produit pour consulter ses caractéristiques, son stock et ses documents.',
    alias: ['produits', 'lubrifiants', 'liste produits'],
    fiches: [
      {
        question: 'Comment ajouter un produit ?', alias: ['créer produit', 'nouveau produit', 'ajout produit'], accueil: true, roles: responsable,
        reponse: 'Dans Catalogue, cliquez sur « Nouveau produit ». Renseignez le code, la désignation, la marque, la classification et l’unité. Complétez le prix et les seuils de stock, puis enregistrez et confirmez.',
      },
      {
        question: 'Comment modifier un produit ?', alias: ['éditer produit', 'modifier seuil'], roles: responsable,
        reponse: 'Recherchez la référence dans le Catalogue. Choisissez « Modifier » sur sa ligne, corrigez les informations, puis enregistrez et confirmez.',
      },
      {
        question: 'Comment rechercher un produit ?', alias: ['trouver produit', 'filtrer catalogue', 'chercher huile'],
        reponse: 'Saisissez le code, le nom ou la marque dans le Catalogue. Affinez les résultats avec « Catégorie » et « État du stock ». Effacez les filtres pour retrouver la liste complète.',
      },
      {
        question: 'Comment exporter le catalogue ?', alias: ['exporter produits', 'csv catalogue'],
        reponse: 'Appliquez les filtres souhaités et cliquez sur « Exporter ». Le fichier CSV contient uniquement les résultats filtrés. Si le bouton est désactivé, vérifiez qu’il reste des lignes.',
      },
      {
        question: 'Où trouver la fiche de sécurité ?', alias: ['fds', 'fiche technique', 'documents produit'],
        reponse: 'Ouvrez la fiche du produit dans le Catalogue. Les boutons « Fiche de sécurité » et « Fiche technique » apparaissent lorsque les liens ont été renseignés.',
      },
    ],
  },
  demandes: {
    definition: 'Demandes permet de suivre les besoins internes en lubrifiants, de la demande initiale jusqu’à la remise. Ouvrez une référence pour voir son état et son historique.',
    fiches: [
      {
        question: 'Comment effectuer une demande ?', alias: ['nouvelle demande', 'créer demande', 'faire demande', 'envoyer demande', 'demander lubrifiant'], accueil: true, roles: demandeurs,
        reponse: 'Dans Demandes, choisissez « Nouvelle demande ». Sélectionnez le produit et l’équipement, saisissez la quantité et le motif. Cliquez sur « Envoyer la demande » puis confirmez.',
      },
      {
        question: 'Comment suivre une demande ?', alias: ['statut demande', 'historique demande', 'état demande', 'consulter demandes'],
        reponse: 'Recherchez la référence, le produit ou l’équipement dans Demandes. Filtrez par état, puis ouvrez la référence pour consulter les étapes et les commentaires.',
      },
      {
        question: 'Comment modifier ou annuler ma demande ?', alias: ['annuler demande', 'modifier demande'], roles: demandeurs,
        reponse: 'Ouvrez une demande dont vous êtes l’auteur et qui est encore en attente. Choisissez « Modifier » ou « Annuler la demande », puis confirmez votre choix.',
      },
      {
        question: 'Comment approuver une demande ?', alias: ['valider demande', 'refuser demande'], roles: responsable,
        reponse: 'Ouvrez une demande en attente et contrôlez la quantité et le motif. « Approuver » réserve les lots sans déduire le stock physique. Pour refuser, choisissez « Refuser » et indiquez la raison.',
      },
      {
        question: 'Comment préparer et remettre une demande ?', alias: ['préparer demande', 'livrer demande', 'remettre demande'], roles: magasin,
        reponse: 'Ouvrez une demande approuvée et préparez les lots réservés. Choisissez « Marquer comme prête ». Au retrait, utilisez « Confirmer la remise » pour déduire le stock et générer le bon de sortie.',
      },
      {
        question: 'Comment imprimer un bon de sortie ?', alias: ['bon de sortie', 'imprimer bon'],
        reponse: 'Ouvrez une demande remise. Si le numéro du bon apparaît, cliquez sur « Imprimer le bon » et choisissez votre imprimante ou la sortie PDF.',
      },
    ],
  },
  maintenance: {
    definition: 'Maintenance regroupe les équipements, le planning et l’historique des interventions. Dans Planning, filtrez les échéances pour repérer les retards.',
    alias: ['entretien', 'planning'],
    fiches: [
      {
        question: 'Comment ajouter un équipement ?', alias: ['nouvelle machine', 'créer équipement'], roles: demandeurs,
        reponse: 'Dans Maintenance, ouvrez « Équipements » puis « Nouvel équipement ». Indiquez le code, le nom de la machine et son atelier, puis enregistrez.',
      },
      {
        question: 'Comment planifier une intervention ?', alias: ['planifier maintenance', 'nouvelle intervention'], roles: demandeurs,
        reponse: 'Dans Planning, cliquez sur « Planifier ». Choisissez l’équipement et le lubrifiant, complétez les quantités et l’échéance, puis confirmez. Il faut au moins un équipement enregistré.',
      },
      {
        question: 'Comment demander le lubrifiant d’une intervention ?', alias: ['demande intervention'], roles: demandeurs,
        reponse: 'Ouvrez l’intervention planifiée et choisissez « Demander le lubrifiant » si aucune demande n’est liée. Vérifiez les valeurs préremplies, complétez le motif et envoyez la demande.',
      },
    ],
  },
  mouvements: {
    definition: 'Mouvements enregistre les opérations physiques du dépôt. Le journal permet de retrouver une opération par recherche ou par type de mouvement.',
    alias: ['journal mouvements'],
    fiches: [
      {
        question: 'Comment enregistrer une réception ?', alias: ['entrée stock', 'réception', 'réceptionner'], roles: depot,
        reponse: 'Sélectionnez « Réception ». Sans commande, indiquez un motif. Renseignez le produit, le fournisseur, le bon de livraison et le lot. Vérifiez le conditionnement, la quantité et l’emplacement, puis confirmez l’enregistrement.',
      },
      {
        question: 'Comment enregistrer une sortie ?', alias: ['sortie stock', 'sortir produit'], roles: depot,
        reponse: 'Choisissez « Sortie », puis indiquez le produit, la quantité, le motif, le demandeur et l’équipement. Vérifiez les lots proposés, puis cliquez sur « Valider la sortie » et confirmez.',
      },
      {
        question: 'Comment transférer du stock ?', alias: ['transfert', 'déplacer lot'], roles: depot,
        reponse: 'Choisissez « Transfert », le stock d’origine et la destination. Indiquez la quantité dans l’unité de base, puis confirmez. Le total du dépôt reste identique.',
      },
      {
        question: 'Comment enregistrer un retour ?', alias: ['retour stock', 'retourner produit'], roles: depot,
        reponse: 'Choisissez « Retour » et recherchez la sortie d’origine. Sélectionnez l’emplacement de retour, saisissez une quantité ne dépassant pas le solde et confirmez.',
      },
    ],
  },
  lots: {
    definition: 'Lots et dépôt indique où se trouvent les lots et quand ils arrivent à échéance. Recherchez un numéro de lot, un produit ou un emplacement.',
    alias: ['lots', 'dépôt'],
    fiches: [
      {
        question: 'Comment tracer un lot ?', alias: ['traçabilité', 'historique lot', 'scanner lot'], route: 'lots/trace',
        reponse: 'Dans Traçabilité, saisissez ou scannez la référence et cliquez sur « Ouvrir la fiche ». Consultez les mouvements du lot ou téléchargez « Historique CSV ».',
      },
      {
        question: 'Comment imprimer une étiquette ?', alias: ['qr code', 'étiquette lot'], route: 'lots/trace',
        reponse: 'Ouvrez la fiche du lot dans Traçabilité, vérifiez son numéro, puis cliquez sur « Imprimer l’étiquette ».',
      },
      {
        question: 'Comment repérer les lots expirés ?', alias: ['péremption', 'dluo', 'date limite', 'expiration'],
        reponse: 'Dans Suivi des lots, ouvrez « État des lots ». Sélectionnez « Expirés » ou « Échéance sous 90 jours » pour anticiper la date limite d’utilisation optimale (DLUO).',
      },
      {
        question: 'Où se trouve le plan du dépôt ?', alias: ['emplacement', 'zone dépôt'], route: 'lots/plan',
        reponse: 'Dans Lots et dépôt, choisissez « Plan du dépôt ». Pour rechercher un emplacement par son code, revenez dans « Suivi des lots ».',
      },
    ],
  },
  inventaire: {
    definition: 'L’inventaire compare le stock compté au dépôt avec les quantités enregistrées. Filtrez les feuilles par état pour retrouver un comptage.',
    fiches: [
      {
        question: 'Comment créer un inventaire ?', alias: ['nouvelle feuille', 'faire inventaire', 'créer feuille'], roles: depot,
        reponse: 'Cliquez sur « Nouvelle feuille ». Donnez un libellé au comptage, choisissez une zone ou tout le dépôt, puis cliquez sur « Créer la feuille ».',
      },
      {
        question: 'Comment saisir un comptage ?', alias: ['soumettre inventaire', 'compter', 'enregistrer inventaire'], roles: depot,
        reponse: 'Ouvrez un brouillon. Renseignez les conditionnements pleins et les quantités entamées selon chaque ligne. Enregistrez votre progression. Une fois toutes les lignes complétées, choisissez « Soumettre ».',
      },
      {
        question: 'Comment valider un inventaire ?', alias: ['ajuster stock', 'corriger écarts'], roles: gestion,
        reponse: 'Filtrez sur « À valider », ouvrez la feuille et vérifiez les écarts. Sélectionnez « Renvoyer en correction » ou « Valider et ajuster » pour appliquer les ajustements après confirmation.',
      },
    ],
  },
  fournisseurs: {
    definition: 'Approvisionnement regroupe les besoins prévus, les commandes et le répertoire des fournisseurs. Ouvrez l’onglet correspondant à votre recherche.',
    alias: ['fournisseurs', 'achats', 'gestion fournisseurs'],
    fiches: [
      {
        question: 'Comment consulter les prévisions ?', alias: ['besoins', 'réapprovisionnement'], roles: gestion,
        reponse: 'Dans « Besoins et prévisions », choisissez la période de consommation et filtrez les besoins. Actualisez les résultats avant de consulter les quantités proposées.',
      },
      {
        question: 'Comment ajouter un fournisseur ?', alias: ['nouveau fournisseur', 'créer fournisseur'], roles: responsable,
        reponse: 'Dans Approvisionnement, choisissez « Fournisseurs », puis « Nouveau fournisseur ». Renseignez ses coordonnées et le délai de livraison, puis enregistrez.',
      },
      {
        question: 'Comment créer une commande ?', alias: ['nouvelle commande', 'commander produit'], roles: responsable, route: 'fournisseurs/commandes',
        reponse: 'Dans Commandes, choisissez « Nouvelle commande ». Indiquez le produit, le fournisseur, la quantité et le prix. Vérifiez les dates et validez. Aucun envoi automatique au fournisseur n’est effectué.',
      },
      {
        question: 'Comment suivre les commandes ?', alias: ['retard livraison', 'commandes'], route: 'fournisseurs/commandes',
        reponse: 'Dans Commandes, cochez « Livraisons en retard » pour les isoler. Décochez « Commandes à réceptionner uniquement » pour inclure aussi les commandes terminées.',
      },
      {
        question: 'Comment comparer les devis ?', alias: ['devis', 'offres'], roles: gestion, route: 'fournisseurs/devis',
        reponse: 'Dans Devis, sélectionnez le même produit et la même quantité dans « Comparer les devis ». Filtrez les offres ouvertes et choisissez « Examiner » pour consulter les conditions.',
      },
    ],
  },
  ia: {
    definition: 'Intelligence artificielle présente les risques de rupture et les prévisions par produit. Consultez les prédictions pour identifier les références prioritaires.',
    alias: ['ia', 'risques', 'rupture'],
    fiches: [
      {
        question: 'Comment consulter les prédictions ?', alias: ['prédictions', 'risque rupture'], route: 'ia/predictions',
        reponse: 'Dans Prédictions, ouvrez le filtre « Risque » et choisissez « Prioritaires ». Sélectionnez un produit pour examiner le détail de sa prévision.',
      },
      {
        question: 'Comment simuler un scénario ?', alias: ['simulation'], roles: responsable, route: 'ia/simulation',
        reponse: 'Ouvrez « Simulation », sélectionnez un produit, modifiez les hypothèses et comparez le risque obtenu. Une simulation ne modifie pas le stock.',
      },
    ],
  },
  rapports: {
    definition: 'Rapports permet de consulter la fiche de stock, la consommation par équipement et la valorisation. Choisissez un onglet puis appliquez ses filtres.',
    fiches: [
      {
        question: 'Comment exporter un rapport ?', alias: ['csv rapport', 'imprimer rapport'],
        reponse: 'Ouvrez le rapport souhaité et appliquez les filtres. Choisissez « Exporter en CSV » pour récupérer les lignes ou « Imprimer » pour ouvrir les options d’impression.',
      },
      {
        question: 'Comment lire une fiche de stock ?', alias: ['fiche stock', 'solde produit'],
        reponse: 'Dans Fiche de stock, filtrez par produit pour voir le solde après chaque mouvement. Sélectionnez une référence pour consulter son détail.',
      },
      {
        question: 'Comment suivre la consommation ?', alias: ['consommation machine'], route: 'rapports/conso',
        reponse: 'Dans « Consommation par équipement », choisissez 7, 30 ou 90 jours et comparez les quantités nettes par équipement.',
      },
      {
        question: 'Où consulter le bilan mensuel ?', alias: ['finances', 'bilan'], roles: gestion, route: 'rapports/finances',
        reponse: 'Dans Rapports, ouvrez « Bilan mensuel ». Choisissez le mois puis, si nécessaire, un atelier. Utilisez les actions d’export ou d’impression pour garder une copie.',
      },
    ],
  },
  utilisateurs: {
    definition: 'Utilisateurs permet d’administrer les comptes et de consulter le journal d’activité. Recherchez un nom et filtrez par rôle ou par état du compte.',
    alias: ['administration', 'comptes utilisateurs'],
    fiches: [
      {
        question: 'Comment créer un utilisateur ?', alias: ['ajouter utilisateur', 'nouveau compte', 'nouvel utilisateur'],
        reponse: 'Choisissez « Nouvel utilisateur ». Indiquez le nom, l’e-mail, le rôle et un mot de passe temporaire d’au moins 10 caractères. Enregistrez et confirmez.',
      },
      {
        question: 'Comment modifier le rôle d’un utilisateur ?', alias: ['changer rôle', 'modifier utilisateur'],
        reponse: 'Recherchez le compte et cliquez sur « Modifier ». Dans « Informations et e-mail », sélectionnez le rôle, vérifiez les informations et confirmez.',
      },
      {
        question: 'Comment consulter le journal d’activité ?', alias: ['journal', 'audit', 'activité utilisateur'], route: 'utilisateurs/journal',
        reponse: 'Ouvrez le journal dans Utilisateurs. Filtrez par domaine, utilisateur ou dates. Pour cibler directement un compte, utilisez le bouton d’activité de sa ligne.',
      },
    ],
  },
};

// Le menu déjà filtré par l’application détermine les espaces disponibles.
export function guide(role: Role, menu: [string, string, ...unknown[]][]) {
  const definitions: Fiche[] = [];
  const actions: Fiche[] = [];
  for (const [route, titre] of menu) {
    if (route === 'ia' && !gestion.includes(role)) continue;
    if (route === 'rapports' && role === 'MAGASINIER') continue;
    const sujet = sujets[route];
    if (!sujet) continue;
    let reponse = sujet.definition;
    if (role === 'MAGASINIER' && route === 'fournisseurs')
      reponse = 'Dans Approvisionnement, consultez les commandes et le répertoire des fournisseurs.';
    if (role === 'MAINTENANCE' && route === 'rapports')
      reponse = 'Dans Rapports, consultez la fiche de stock et les quantités consommées par équipement.';
    if (role === 'ADMIN' && route === 'mouvements')
      reponse = 'Consultez le journal des mouvements et ouvrez les bons pour vérifier les opérations.';
    definitions.push({ question: titre, reponse, alias: sujet.alias ?? [], route });
    for (const fiche of sujet.fiches) {
      if (fiche.roles && !fiche.roles.includes(role)) continue;
      const action = { route, ...fiche };
      if (route === 'mouvements' && role === 'GESTIONNAIRE_STOCK')
        action.reponse += ' Justifiez le remplacement du magasinier.';
      if (fiche.question === 'Comment valider un inventaire ?')
        action.reponse = role === 'ADMIN'
          ? 'Pour une validation exceptionnelle, ouvrez une feuille soumise et précisez votre motif. Vous ne pouvez pas valider votre propre comptage.'
          : 'Ouvrez une feuille soumise. Vérifiez les écarts, puis validez ou renvoyez la feuille en correction. Vous ne pouvez pas valider votre propre comptage.';
      actions.push(action);
    }
  }
  const accueil = [debut, espaces, stock, ...actions.filter(f => f.accueil), profil];
  return { accueil, definitions, fiches: [...generales, ...definitions, ...actions] };
}

const ignorer = new Set([
  'how', 'what', 'where', 'the', 'do', 'can', 'my', 'is', 'to', 'are', 'كيف', 'ما', 'اين', 'هل',
  'comment', 'que', 'quoi', 'qui', 'quel', 'quelle', 'quels', 'quelles', 'ou', 'est', 'ce', 'sont',
  'le', 'la', 'les', 'de', 'des', 'du', 'dans', 'une', 'un', 'pour', 'et', 'sur', 'avec', 'mon', 'ma', 'mes',
  'je', 'me', 'puis', 'peux', 'pouvez', 'vous', 'sert', 'utiliser', 'svp', 'veux', 'voudrais', 'cette',
  'cet', 'ces', 'son', 'sa', 'ses', 'definition', 'signifie', 'fonctionne', 'trouver', 'differents',
]);
const synonymes = new Map([
  ['ajout', 'creer'], ['ajouter', 'creer'], ['nouveau', 'creer'], ['nouvel', 'creer'], ['nouvelle', 'creer'],
  ['faire', 'creer'], ['creation', 'creer'], ['effectuer', 'creer'], ['changer', 'modifier'], ['export', 'exporter'],
  ['application', 'lubristock'], ['app', 'lubristock'], ['voir', 'consulter'], ['afficher', 'consulter'],
]);

function mots(texte: string) {
  const tokens = texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('e-mail', 'email')
    .match(/[\p{L}0-9]+/gu) ?? [];
  return new Set(tokens.filter(t => t.length > 1 && !ignorer.has(t)).map(t => {
    const mot = t.length > 3 && !t.endsWith('ss') ? t.replace(/s$/, '') : t;
    return synonymes.get(mot) ?? mot;
  }));
}

export type Reponse = { texte: string; route?: string; choix: Fiche[] };
type Guide = ReturnType<typeof guide>;

export function expliquer(fiche: Fiche, aide: Guide): Reponse {
  if (fiche === espaces) return { texte: fiche.reponse, choix: aide.definitions };
  const page = fiche.route?.split(/[/?]/)[0];
  const choix = aide.fiches.filter(f => f.question !== fiche.question && f.route?.split(/[/?]/)[0] === page);
  if (!choix.includes(espaces)) choix.push(espaces);
  return { texte: fiche.reponse, route: fiche.route, choix };
}

export function rechercher(texte: string, aide: Guide, traduire = (s: string) => s): Reponse {
  const requete = mots(texte);
  for (const terme of ['module', 'espace', 'bonjour']) {
    if (requete.size > 1) requete.delete(terme);
  }
  // Une expression complète prime sur un mot isolé. Les ex æquo restent des choix.
  const resultats = aide.fiches.map(fiche => {
    let score = 0;
    for (const expression of [fiche.question, traduire(fiche.question), ...fiche.alias]) {
      const termes = mots(expression);
      const communs = [...termes].filter(t => requete.has(t)).length;
      if (communs) score = Math.max(score, communs * 2 + Number(communs === termes.size));
    }
    return { fiche, score };
  }).sort((a, b) => b.score - a.score);
  const meilleur = resultats[0].score;
  if (!meilleur || (meilleur === 2 && requete.size > 1)) return {
    texte: 'Je n’ai pas trouvé de réponse. Essayez le nom d’un espace ou choisissez une question.',
    choix: aide.accueil,
  };
  const candidats = resultats.filter(r => r.score === meilleur).map(r => r.fiche);
  if (candidats.length === 1 && (meilleur >= 4 || requete.size === 1)) return expliquer(candidats[0], aide);
  return {
    texte: 'Quel sujet vous intéresse ?',
    choix: candidats.slice(0, 6),
  };
}
