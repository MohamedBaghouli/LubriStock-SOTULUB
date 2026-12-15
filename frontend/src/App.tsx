import BarreSuperieure, { ThemeBouton } from './components/BarreSuperieure';
import { Notifications } from './components/Modal';
// Authentication state, hash-based routing and role-aware navigation.
import { lazy, Suspense, useEffect, useState, type JSX } from 'react';
import { api, jeton } from './api';
import Marque, { APropos, EnteteDocument } from './components/Marque';
import {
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

const MAGASIN: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER'];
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
  ['ia', 'Intelligence artificielle', TOUS, BrainCircuit],
  ['rapports', 'Rapports', TOUS, ChartColumn],
  ['utilisateurs', 'Utilisateurs', ['ADMIN'], Users],
];

const descriptions: Record<string, string> = {
  maintenance: 'Équipements, vidanges et graissages',
  demandes: 'Demandes internes de lubrifiants par équipement',
  mouvements: 'Entrées, sorties, transferts et retours de lubrifiants',
  lots: 'Traçabilité des lots, échéances et occupation du dépôt',
  inventaire: 'Comptage physique et contrôle des écarts de stock',
  fournisseurs: 'Besoins de réapprovisionnement, commandes et fournisseurs',
  rapports: 'Historique, consommation et valorisation du stock',
  ia: 'Risque de rupture du stock libre dans les 30 prochains jours',
  utilisateurs: 'Comptes et droits d’accès à LubriStock',
};

export default function App({ sombre, changer }: { sombre: boolean; changer: () => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [pret, setPret] = useState(!jeton.lire());
  const [hash, setHash] = useState(location.hash);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    const surChangement = () => {
      window.scrollTo(0, 0);
      setHash(location.hash);
      setOuvert(false);
    };
    addEventListener('hashchange', surChangement);
    if (jeton.lire())
      api<User>('/auth/me')
        .then(setUser)
        .catch(() => jeton.effacer())
        .finally(() => setPret(true));
    return () => removeEventListener('hashchange', surChangement);
  }, []);

  if (!pret) return <p className="p-6">Chargement…</p>;
  if (!user)
    return (
      <>
        <aside className="theme-login">
          <ThemeBouton sombre={sombre} changer={changer} />
        </aside>
        <Login onConnexion={setUser} />
      </>
    );

  function sortir() {
    void api('/auth/logout', 'POST').catch(() => {});
    jeton.effacer();
    location.hash = '';
    setUser(null);
    setOuvert(false);
  }
  const [route, requete] = hash.split('?');
  const params = new URLSearchParams(requete);
  const [, page = '', onglet, id] = route.split('/');
  const autorise = MENU.some(([chemin, , roles]) => chemin === page && roles.includes(user.role));
  const vues: Record<string, JSX.Element> = {
    '': params.get('vue') === 'stock' ? <Dashboard user={user} /> : <Priorites user={user} />,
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
    mouvements: <Mouvements user={user} onglet={onglet} commandeId={id} />,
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
      <Rapports onglet={onglet} finances={user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK'} />
    ),
    utilisateurs: (
      <Utilisateurs
        key={hash}
        journal={onglet === 'journal'}
        acteur={params.get('acteur') ?? ''}
        user={user}
        filtreRole={params.get('role')}
        actifs={params.get('actifs') === '1'}
      />
    ),
  };

  return (
    <div
      className="shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOuvert(false);
      }}
    >
      <Notifications />
      <a
        className="saut"
        href="#contenu"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenu')?.focus();
        }}
      >
        Aller au contenu
      </a>
      <aside className="no-print sidebar">
        <div className="brand-line">
          <Marque />
          <button
            className="lg:hidden p-2"
            aria-expanded={ouvert}
            aria-controls="navigation"
            aria-label="Menu"
            onClick={() => setOuvert(!ouvert)}
          >
            {ouvert ? <X /> : <Menu />}
          </button>
        </div>
        <div id="navigation" className={`${ouvert ? 'flex' : 'hidden'} lg:flex flex-1 flex-col`}>
          <p className="rubrique">Menu</p>
          <nav className="menu" aria-label="Navigation principale">
            {MENU.filter(([, , r]) => r.includes(user.role)).map(([chemin, titre, , Icon]) => (
              <section key={chemin}>
                {chemin === 'utilisateurs' && <p className="rubrique">Administration</p>}
                <a
                  href={`#/${chemin}`}
                  onClick={() => setOuvert(false)}
                  aria-current={chemin === page ? 'page' : undefined}
                >
                  <Icon size={19} />
                  {titre}
                </a>
              </section>
            ))}
          </nav>
          <APropos />
          <button className="sortir" aria-label="Se déconnecter" onClick={sortir}>
            <LogOut size={19} />
            Déconnexion
          </button>
        </div>
      </aside>
      <main className="workspace" id="contenu" tabIndex={-1}>
        <EnteteDocument />
        <BarreSuperieure user={user} sortir={sortir} sombre={sombre} changer={changer} />
        {page && page !== 'catalogue' && (
          <header className="page-head no-print">
            <section>
              <h1>{MENU.find(([k]) => k === page)?.[1]}</h1>
              <p>{descriptions[page]}</p>
            </section>
          </header>
        )}
        {autorise ? (
          <Suspense fallback={<p role="status">Chargement…</p>}>{vues[page]}</Suspense>
        ) : (
          <p>Accès non autorisé.</p>
        )}
      </main>
    </div>
  );
}
