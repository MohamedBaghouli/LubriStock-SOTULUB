import { tr } from './i18';
import { LangueBouton } from './components/LangueBouton';
import Assistant from './components/Assistant';
import { ChargementDashboard } from './components/ChargementDashboard';
import { Skeleton } from './components/ui/skeleton';
import { MotDePasseInitial } from './components/MonProfil';
import BarreSuperieure, { ThemeBouton } from './components/BarreSuperieure';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from './components/ui/alert-dialog';
// Authentication state, hash-based routing and role-aware navigation.
import { lazy, Suspense, useEffect, useState, type JSX, type ReactNode } from 'react';
import { api, jeton } from './api';
import { arreterAudio } from './sons';
import Marque, { APropos, EnteteDocument } from './components/Marque';
import {
  Archive,
  Bell,
  LayoutDashboard,
  Package,
  ArrowLeftRight,
  Warehouse,
  ClipboardList,
  ClipboardPenLine,
  Wrench,
  Truck,
  ChartColumn,
  BrainCircuit,
  Users,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';

import type { Role, User } from './types';
import Login from './pages/Login';
import Priorites from './pages/Priorites';
const Archives = lazy(() => import('./pages/Archives'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
import Catalogue from './pages/Catalogue';
const Lots = lazy(() => import('./pages/Lots'));
const Maintenance = lazy(() => import('./pages/Maintenance'));
const Demandes = lazy(() => import('./pages/Demandes'));
const Mouvements = lazy(() => import('./pages/Mouvements'));
const Inventaire = lazy(() => import('./pages/Inventaire'));
const Fournisseurs = lazy(() => import('./pages/Fournisseurs'));
const Rapports = lazy(() => import('./pages/Rapports'));
const Intelligence = lazy(() => import('./pages/Intelligence'));
const Utilisateurs = lazy(() => import('./pages/Utilisateurs'));

const GESTION: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK'];
const MAGASIN: Role[] = [...GESTION, 'MAGASINIER'];
const TOUS: Role[] = [...MAGASIN, 'MAINTENANCE'];
const MENU: [string, string, Role[], LucideIcon][] = [
  ['', 'Tableau de bord', TOUS, LayoutDashboard],
  ['catalogue', 'Catalogue', TOUS, Package],
  ['demandes', 'Demandes', TOUS, ClipboardPenLine],
  ['maintenance', 'Maintenance', ['ADMIN', 'MAINTENANCE', 'GESTIONNAIRE_STOCK'], Wrench],
  ['mouvements', 'Mouvements', MAGASIN, ArrowLeftRight],
  ['lots', 'Lots et dépôt', TOUS, Warehouse],
  ['inventaire', 'Inventaires', MAGASIN, ClipboardList],
  ['fournisseurs', 'Approvisionnement', MAGASIN, Truck],
  ['ia', 'Intelligence artificielle', GESTION, BrainCircuit],
  ['rapports', 'Rapports', ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAINTENANCE'], ChartColumn],
  ['notifications', 'Notifications', TOUS, Bell],
  ['archives', 'Archives', TOUS, Archive],
  ['utilisateurs', 'Utilisateurs', ['ADMIN'], Users],
];

const sections: Record<string, string> = {
  reception: 'Réception', sortie: 'Sortie', transfert: 'Transfert', retour: 'Retour',
  nouvelle: 'Nouvelle demande', journal: 'Journal d’activité', trace: 'Traçabilité du lot',
  echeances: 'Échéances', commandes: 'Commandes', devis: 'Devis', achats: 'Analyse des achats',
  analyse: 'Analyse des risques', predictions: 'Prédictions', simulation: 'Simulation',
  performance: 'Performance du modèle', fiche: 'Fiche de stock',
  stocks: 'Stocks et lots', ecarts: 'Écarts d’inventaire',
  conso: 'Consommation par équipement', valeur: 'Valorisation', finances: 'Bilan mensuel',
};

function BarreLaterale({ utilisateur, children }: { utilisateur: number; children: ReactNode }) {
  const cle = 'lubristock-menu-fixe-' + utilisateur;
  const [deployee, deplier] = useState(() => {
    try {
      return localStorage.getItem(cle) === '1';
    } catch {
      return false;
    }
  });
  const libelle = deployee ? tr('Réduire la barre latérale') : tr('Déployer la barre latérale');
  function basculer() {
    deplier(!deployee);
    try {
      localStorage.setItem(cle, deployee ? '0' : '1');
    } catch {
      // Le bouton reste utilisable si le navigateur refuse le stockage.
    }
  }
  return (
    <section className="navigation-laterale no-print">
      <button
        type="button"
        className="fixation-menu"
        aria-controls="navigation"
        aria-label={libelle}
        aria-expanded={deployee}
        title={libelle}
        onClick={basculer}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
          <rect x="1.5" y="1.5" width="13" height="13" rx="3" />
          <path d="M5.5 4.5v7" />
        </svg>
      </button>
      <aside className="sidebar">{children}</aside>
    </section>
  );
}

function ChargementPage() {
  return (
    <section className="grid gap-4 p-6" role="status" aria-label={tr("Chargement de la page")}>
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-48 w-full" />
    </section>
  );
}

export default function App({ sombre, changer }: { sombre: boolean; changer: () => void }) {
  const [messageCompte, afficherMessageCompte] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [pret, setPret] = useState(!jeton.lire());
  const [hash, setHash] = useState(location.hash);
  const [ouvert, setOuvert] = useState(false);
  const [confirmation, afficherConfirmation] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const surChangement = () => {
      window.scrollTo(0, 0);
      setHash(location.hash);
      setOuvert(false);
      afficherConfirmation(null);
    };
    addEventListener('hashchange', surChangement);
    if (jeton.lire())
      api<User>('/auth/me')
        .then(setUser)
        .catch(() => jeton.effacer())
        .finally(() => setPret(true));
    return () => removeEventListener('hashchange', surChangement);
  }, []);

  if (!pret) return <ChargementPage />;
  if (!user)
    return (
      <>
        <aside className="theme-login">
          <LangueBouton />
          <ThemeBouton sombre={sombre} changer={changer} />
        </aside>
        <Login message={messageCompte} onConnexion={u => { afficherMessageCompte(''); setUser(u); }} />
      </>
    );

  function sortir() {
    afficherConfirmation(document.querySelector<HTMLDialogElement>('dialog[open]') ?? document.body);
  }
  function deconnecter() {
    arreterAudio();
    afficherConfirmation(null);
    void api('/auth/logout', 'POST').catch(() => {});
    jeton.effacer();
    location.hash = '';
    setUser(null);
    setOuvert(false);
  }
  function motDePasseModifie() {
    arreterAudio();
    jeton.effacer();
    setUser(null);
    setOuvert(false);
    afficherMessageCompte('Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe.');
    location.hash = '';
  }
  const confirmationDeconnexion = (
    <AlertDialog open={!!confirmation} onOpenChange={open => { if (!open) afficherConfirmation(null); }}>
      <AlertDialogContent className="confirmation-action" container={confirmation}>
        <AlertDialogHeader>
          <AlertDialogTitle>{tr("Se déconnecter de LubriStock ?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tr("Vous devrez vous reconnecter pour accéder à votre espace.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="btn-2">{tr("Annuler")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="suppression" onClick={deconnecter}>
            <LogOut aria-hidden="true" />
            {tr("Se déconnecter")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  if (user.changement_mdp_requis) return <main className="workspace">
    <LangueBouton />
    <h1>{tr("Choisissez votre mot de passe personnel")}</h1>
    <p>{tr("Remplacez votre mot de passe initial pour accéder à LubriStock.")}</p>
    <MotDePasseInitial terminer={motDePasseModifie} />
    <button className="sortir" onClick={sortir}>{tr("Se déconnecter")}</button>
    {confirmationDeconnexion}
  </main>;
  const [route, requete] = hash.split('?');
  const params = new URLSearchParams(requete);
  const [, chemin = '', onglet, id] = route.split('/');
  // Les anciens favoris du compte reviennent au tableau de bord.
  const page = chemin === 'mon-compte' ? '' : chemin;
  const gestion = GESTION.includes(user.role);
  const menu = MENU.filter(([, , roles]) => roles.includes(user.role));
  const autorise = menu.some(([chemin]) => chemin === page)
    && !(user.role === 'ADMIN' && ((page === 'mouvements' && onglet) || (page === 'ia' && onglet === 'simulation')))
    && !(page === 'demandes' && onglet === 'nouvelle' && user.role !== 'MAINTENANCE')
    && (page !== 'rapports' || gestion || !onglet || onglet === 'fiche' || onglet === 'conso');
  const navigation = [{ titre: tr('Tableau de bord'), href: '#/' }];
  if (page && autorise) navigation.push({ titre: tr(menu.find(([k]) => k === page)?.[1] ?? 'Page inconnue'), href: `#/${page}` });
  if (!page && params.get('vue') === 'stock') navigation.push({ titre: tr('Vue du stock'), href: '#/?vue=stock' });
  if (page && autorise && onglet && sections[onglet]) navigation.push({ titre: tr(sections[onglet]), href: `#/${page}/${onglet}` });
  const vues: Record<string, JSX.Element> = {
    '': params.get('vue') === 'stock' ? <Dashboard user={user} /> : <Priorites user={user} />,
    archives: <Archives key={user.id} user={user} />,
    notifications: <Notifications key={user.id} user={user} />,
    catalogue: (
      <Catalogue
        key={hash}
        user={user}
        produitId={Number(params.get('produit'))}
        etatInitial={params.get('etat') ?? ''}
      />
    ),
    maintenance: (
      <Maintenance
        key={hash}
        user={user}
        vue={onglet}
        intervention={Number(params.get('intervention'))}
        recherche={params.get('machine') ?? ''}
      />
    ),
    demandes: (
      <Demandes
        key={hash}
        user={user}
        filtre={params.get('etat')}
        reference={params.get('ref') ?? ''}
        nouvelle={onglet === 'nouvelle'}
      />
    ),
    mouvements: <Mouvements key={hash} user={user} onglet={onglet} commandeId={id} />,
    lots: (
      <Lots
        key={hash}
        user={user}
        lotId={Number(params.get('lot'))}
        unite={params.get('unite') ?? ''}
        trace={onglet === 'trace' ? (id ?? '') : undefined}
      />
    ),
    inventaire: <Inventaire key={hash} user={user} etat={params.get('etat')} />,
    fournisseurs: <Fournisseurs key={hash} user={user} enCours={onglet === 'commandes'} section={onglet} />,
    ia: <Intelligence user={user} onglet={onglet} />,
    rapports: (
      <Rapports onglet={onglet} gestion={gestion} />
    ),
    utilisateurs: (
      <Utilisateurs
        key={hash}
        journal={onglet === 'journal'}
        acteur={params.get('acteur') ?? ''}
        user={user}
        filtreRole={params.get('role')}
      />
    ),
  };

  return (
    <div
      className="shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !(e.target as HTMLElement).closest('dialog')) setOuvert(false);
      }}
    >
      {confirmationDeconnexion}
      <a
        className="saut"
        href="#contenu"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenu')?.focus();
        }}
      >
        {tr("Aller au contenu")}
      </a>
      <BarreLaterale key={user.id} utilisateur={user.id}>
        <div className="brand-line">
          <Marque />
          <button
            className="lg:hidden p-2"
            aria-expanded={ouvert}
            aria-controls="navigation"
            aria-label={tr("Menu")}
            onClick={() => setOuvert(!ouvert)}
          >
            {ouvert ? <X /> : <Menu />}
          </button>
        </div>
        <div id="navigation" className={`${ouvert ? 'flex' : 'hidden'} lg:flex flex-1 flex-col`}>
          <p className="rubrique">{tr("Menu")}</p>
          <nav className="menu" aria-label={tr("Navigation principale")}>
            {menu.map(([chemin, titre, , Icon]) => (
              <section key={chemin}>
                {chemin === 'utilisateurs' && <p className="rubrique">{tr("Administration")}</p>}
                <a
                  href={`#/${chemin}`}
                  title={tr(titre)}
                  onClick={() => setOuvert(false)}
                  aria-current={chemin === page ? 'page' : undefined}
                >
                  <Icon size={19} />
                  {tr(titre)}
                </a>
              </section>
            ))}
          </nav>
          <footer className="aide-menu">
            <Assistant key={user.role} role={user.role} menu={menu} fermerMenu={() => setOuvert(false)} />
            <APropos />
          </footer>
        </div>
      </BarreLaterale>
      <main className="workspace" id="contenu" tabIndex={-1}>
        <EnteteDocument />
        <BarreSuperieure
          user={user}
          navigation={navigation}
          actualiser={setUser}
          motDePasseModifie={motDePasseModifie}
          sortir={sortir}
          sombre={sombre}
          changer={changer}
        />
        {autorise ? (
          <Suspense fallback={page ? <ChargementPage /> : (
            <section className="dashboard">
              <Skeleton className="h-14 w-full" />
              <ChargementDashboard stock courbe={gestion} />
            </section>
          )}>
            {vues[page]}
          </Suspense>
        ) : (
          <p>{tr("Accès non autorisé.")}</p>
        )}
      </main>
    </div>
  );
}
