import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  ChevronDown,
  LogOut,
  Moon,
  Package,
  Search,
  Sun,
  UserRound,
  Warehouse,
} from 'lucide-react';
import { Modal } from './Modal';
import { Badge, Erreur } from './ui';
import { jour, libelle, qte, useApi } from '../lib';
import type { Produit, Stock, User } from '../types';

export function ThemeBouton({ sombre, changer }: { sombre: boolean; changer: () => void }) {
  const label = sombre ? 'Activer le mode clair' : 'Activer le mode sombre';
  return (
    <button className="outil theme" onClick={changer} type="button" aria-label={label} title={label}>
      {sombre ? <Sun /> : <Moon />}
    </button>
  );
}

type Avertissements = { alertes: Produit[]; lots_expires: Stock[]; lots_bientot: Stock[] };
const normaliser = (s: string) =>
  s
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
type Fermer = { fermer: () => void };

function RechercheGlobale({ fermer }: Fermer) {
  const [mot, chercher] = useState('');
  const produits = useApi<Produit[]>('/produits');
  const stocks = useApi<Stock[]>('/stocks');
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => champ.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  const contient = (s: string) => normaliser(s).includes(normaliser(mot.trim()));
  const articles = (produits.data ?? []).filter((p) =>
    contient([p.code, p.designation, p.marque, p.grade].join(' ')),
  );
  const lots = (stocks.data ?? []).filter((l) =>
    contient([l.numero_lot, l.designation, l.code, l.emplacement].join(' ')),
  );
  const [limite, augmenter] = useState(6);
  return (
    <Modal titre="Recherche globale" icone={Search} lecture fermer={fermer}>
      <input
        className="champ"
        aria-label="Produit, lot ou emplacement"
        placeholder="Code, désignation, lot ou emplacement…"
        type="search"
        ref={champ}
        value={mot}
        onChange={(e) => {
          chercher(e.target.value);
          augmenter(6);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing)
            e.currentTarget.closest('dialog')?.querySelector<HTMLAnchorElement>('.resultats a')?.click();
        }}
      />
      <Erreur message={produits.erreur || stocks.erreur} />
      {(!produits.data || !stocks.data) && !produits.erreur && !stocks.erreur ? (
        <p className="vide" role="status">
          Recherche en cours…
        </p>
      ) : (
        !articles.length &&
        !lots.length && (
          <p className="vide" role="status">
            Aucun produit ou lot correspondant.
          </p>
        )
      )}
      <section className="resultats">
        {!!articles.length && <h3>Produits ({articles.length})</h3>}
        {articles.slice(0, limite).map((p) => (
          <a key={p.id} href={'#/catalogue?produit=' + p.id} onClick={fermer}>
            <Package />
            <section>
              <b>{p.designation}</b>
              <small>
                {p.code} · {p.marque}
              </small>
            </section>
            {qte(p.quantite, p.unite_base)}
            <ArrowUpRight />
          </a>
        ))}
        {!!lots.length && <h3>Lots ({lots.length})</h3>}
        {lots.slice(0, limite).map((l) => (
          <a key={'lot-' + l.id} href={'#/lots?lot=' + l.id} onClick={fermer}>
            <Warehouse />
            <section>
              <b>{l.numero_lot}</b>
              <small>
                {l.code} · {l.emplacement}
              </small>
            </section>
            {qte(l.quantite, l.unite)}
            <ArrowUpRight />
          </a>
        ))}
        {(lots.length > limite || articles.length > limite) && (
          <button className="btn btn-2 mt-3" onClick={() => augmenter(limite + 15)}>
            Voir plus de résultats
          </button>
        )}
      </section>
    </Modal>
  );
}

export default function BarreSuperieure({
  user,
  sortir,
  sombre,
  changer,
}: {
  user: User;
  sortir: () => void;
  sombre: boolean;
  changer: () => void;
}) {
  const [vue, ouvrir] = useState<'recherche' | 'alertes' | 'profil'>();
  const fermer = () => ouvrir(undefined);
  const { data, erreur, recharger } = useApi<Avertissements>('/dashboard/alertes');
  const lots = [...(data?.lots_expires ?? []), ...(data?.lots_bientot ?? [])];
  const suivi = useApi<Record<string, number>>('/demandes/suivi');
  const planning = useApi<{ total: number }>(user.role === 'MAGASINIER' ? null : '/interventions/echeances');
  const { recharger: relirePlanning } = planning;
  const { recharger: relireDemandes } = suivi;
  const actualiserDemandes = useCallback(() => {
    relireDemandes();
    relirePlanning();
  }, [relireDemandes, relirePlanning]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) actualiserDemandes();
    }, 60000);
    window.addEventListener('focus', actualiserDemandes);
    window.addEventListener('demande-lue', actualiserDemandes);
    window.addEventListener('stock-modifie', actualiserDemandes);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', actualiserDemandes);
      window.removeEventListener('demande-lue', actualiserDemandes);
      window.removeEventListener('stock-modifie', actualiserDemandes);
    };
  }, [actualiserDemandes]);
  const aTraiter = Object.entries(suivi.data ?? {});
  const libellesSuivi: Record<string, string> =
    user.role === 'MAINTENANCE'
      ? {
          APPROUVEE: 'Approbation',
          PRETE: 'À retirer',
          REFUSEE: 'Refus',
          ANNULEE: 'Réservation annulée',
          LIVREE: 'Remise effectuée',
        }
      : { EN_ATTENTE: 'À examiner', APPROUVEE: 'À préparer', PRETE: 'À remettre' };
  const total =
    (planning.data?.total ?? 0) +
    lots.length +
    (data?.alertes.length ?? 0) +
    aTraiter.reduce((n, [, c]) => n + c, 0);
  const declencheur = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function raccourci(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        declencheur.current?.focus();
        ouvrir('recherche');
      }
    }
    window.addEventListener('keydown', raccourci);
    window.addEventListener('stock-modifie', recharger);
    window.addEventListener('focus', recharger);
    window.addEventListener('hashchange', fermer);
    return () => {
      window.removeEventListener('keydown', raccourci);
      window.removeEventListener('stock-modifie', recharger);
      window.removeEventListener('focus', recharger);
      window.removeEventListener('hashchange', fermer);
    };
  }, [recharger]);
  return (
    <header className="outils-globaux no-print">
      <button
        type="button"
        className="lanceur"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        ref={declencheur}
        onClick={() => ouvrir('recherche')}
      >
        <Search size={19} />
        <span className="long">Rechercher un produit, un lot…</span>
        <span className="court">Rechercher…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <ThemeBouton sombre={sombre} changer={changer} />
      <button
        className="outil cloche"
        title="Demandes, stocks et lots"
        aria-label={'Alertes (' + total + ')'}
        aria-haspopup="dialog"
        data-alerte={total > 0 || !!erreur}
        onClick={() => {
          recharger();
          actualiserDemandes();
          ouvrir('alertes');
        }}
      >
        <Bell />
      </button>
      <button className="compte" aria-label="Mon profil" aria-haspopup="dialog" onClick={() => ouvrir('profil')}>
        <span className="avatar">{user.nom.slice(0, 2).toUpperCase()}</span>
        <span className="nom-compte">
          <b>{user.nom}</b>
          <small>Usine de Bizerte</small>
        </span>
        <ChevronDown size={18} />
      </button>
      {vue === 'recherche' && <RechercheGlobale fermer={fermer} />}
      {vue === 'profil' && (
        <Modal icone={UserRound} titre="Mon profil" compacte lecture fermer={fermer}>
          <dl className="fiche">
            <section>
              <dt>Nom</dt>
              <dd>{user.nom}</dd>
            </section>
            <section>
              <dt>Rôle</dt>
              <dd>{libelle(user.role)}</dd>
            </section>
            <section>
              <dt>Site</dt>
              <dd>SOTULUB · Usine de Bizerte</dd>
            </section>
          </dl>
          <footer className="pied-modal">
            <button className="btn btn-2" onClick={sortir}>
              <LogOut size={17} />
              Se déconnecter
            </button>
          </footer>
        </Modal>
      )}
      {vue === 'alertes' && (
        <Modal icone={Bell} titre="Alertes" fermer={fermer} lecture>
          <Erreur message={erreur} />
          {!erreur && !total && <p className="vide">{data ? 'Aucune alerte en cours.' : 'Chargement…'}</p>}
          <Erreur message={suivi.erreur || planning.erreur} />
          <section className="resultats">
            {!!planning.data?.total && (
              <>
                <h3>Maintenance</h3>
                <a href="#/maintenance/echeances" onClick={fermer}>
                  <section>
                    <b>Interventions à suivre · {planning.data.total}</b>
                    <small>En retard ou prévues sous 7 jours</small>
                  </section>
                  <ArrowUpRight />
                </a>
              </>
            )}
            {!!aTraiter.length && <h3>Demandes internes</h3>}
            {aTraiter.map(([etat, n]) => (
              <a key={etat} href={'#/demandes?etat=' + etat} onClick={fermer}>
                <section>
                  <b>
                    {libellesSuivi[etat]} · {n} {n > 1 ? 'demandes' : 'demande'}
                  </b>
                </section>
                <ArrowUpRight />
              </a>
            ))}
            {!!data?.alertes.length && <h3>Stocks à surveiller</h3>}
            {data?.alertes.map((p) => (
              <a key={p.id} href={'#/catalogue?produit=' + p.id} onClick={fermer}>
                <section>
                  <b>{p.designation}</b>
                  <small>
                    {qte(p.quantite, p.unite_base)} en stock · Seuil de {qte(p.seuil_alerte, p.unite_base)}
                  </small>
                </section>
                <Badge statut={p.niveau} />
                <ArrowUpRight />
              </a>
            ))}
            {!!lots.length && <h3>Lots expirés ou à échéance sous 90 jours</h3>}
            {lots.map((l) => (
              <a key={'lot-' + l.id} href={'#/lots?lot=' + l.id} onClick={fermer}>
                <section>
                  <b>
                    {l.numero_lot} · {l.designation}
                  </b>
                  <small>
                    {l.emplacement} · {jour(l.dluo)}
                  </small>
                </section>
                <Badge statut={l.statut} />
                <ArrowUpRight />
              </a>
            ))}
          </section>
        </Modal>
      )}
    </header>
  );
}
