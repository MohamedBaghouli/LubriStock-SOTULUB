import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChartColumn, ArrowRight, RefreshCw } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Badge, Barres, Carte, Erreur, Table } from '../components/ui';
import { dinars, jour, libelle, nombre, qte, useApi } from '../lib';
import type { Groupe, Produit, Stock, User } from '../types';
import './dashboard.css';
import { Indicateurs } from '../components/Indicateurs';

type Cout = { date: string; cout: number };
type Data = {
  valeur_stock: number;
  total_l: number;
  total_kg: number;
  alertes: Produit[];
  lots_expires: Stock[];
  lots_bientot: Stock[];
  conso_categorie: Groupe[];
  top_produits: Groupe[];
  stock_zone: Groupe[];
  couts: Cout[];
};

function Courbe({ couts }: { couts: Cout[] }) {
  let cumul = 0;
  const points = couts.map(({ date, cout }) => ({ date, cout, total: (cumul += cout) }));
  const [index, setIndex] = useState<number>();
  const haut = Math.max(1, ...points.map((p) => p.total));
  const bas = Math.min(0, ...points.map((p) => p.total));
  const pas = 10 ** Math.floor(Math.log10((haut - bas) / 4));
  const max = Math.ceil(haut / pas) * pas;
  const min = Math.floor(bas / pas) * pas;
  const y = (v: number) => 96 - (92 * (v - min)) / (max - min);
  const x = (i: number) => (100 * i) / Math.max(1, points.length - 1);
  const ligne = points.map((p, i) => x(i) + ',' + y(p.total)).join(' ');
  const cible = Math.min(index ?? points.length - 1, points.length - 1);
  const actif = points[cible];
  return (
    <div className="courbe">
      <div className="chiffre">{dinars(actif.total)}</div>
      <p className="text-xs text-slate-600" aria-live="polite">
        Cumul au {jour(actif.date)} · {dinars(actif.cout)} sur la journée
      </p>
      <div className="graph">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="repere" style={{ top: 4 + 23 * i + '%' }}>
            <span>{nombre(Math.round((max - ((max - min) * i) / 4) * 100) / 100)}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="surface" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#00a291" stopOpacity=".34" />
              <stop offset="1" stopColor="#00a291" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <polygon fill="url(#surface)" points={`0,${y(0)} ${ligne} 100,${y(0)}`} />
          <polyline
            points={ligne}
            stroke="var(--teal)"
            strokeWidth="3"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            fill="none"
          />
        </svg>
        <div className="point" style={{ left: x(cible) + '%', top: y(actif.total) + '%' }} />
        <input
          type="range"
          aria-label="Jour du cumul"
          aria-valuetext={jour(actif.date) + ' ' + dinars(actif.total)}
          min="0"
          max={points.length - 1}
          value={cible}
          onChange={(e) => setIndex(+e.target.value)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setIndex(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (points.length - 1)));
          }}
          onMouseLeave={() => setIndex(undefined)}
        />
        <div className="dates">
          {[0, 1, 2, 3].map((i) => (
            <span key={i}>{jour(points[Math.round((i * (points.length - 1)) / 3)].date).slice(0, 5)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Histogramme({ couts }: { couts: Cout[] }) {
  const [index, choisir] = useState<number>();
  // Répartir les dates de la période en sept intervalles contigus sans perdre de jour.
  const nombreGroupes = Math.min(7, couts.length);
  const groupes = Array.from({ length: nombreGroupes }, (_, i) => {
    const debut = Math.floor((i * couts.length) / nombreGroupes);
    const fin = Math.floor(((i + 1) * couts.length) / nombreGroupes);
    const lignes = couts.slice(debut, fin);
    const du = jour(lignes[0].date).slice(0, 5);
    const au = jour(lignes.at(-1)!.date).slice(0, 5);
    return { du, periode: du === au ? du : du + ' – ' + au, cout: lignes.reduce((s, x) => s + x.cout, 0) };
  });
  const haut = Math.max(0, ...groupes.map((g) => g.cout));
  const bas = Math.min(0, ...groupes.map((g) => g.cout));
  const pas = 10 ** Math.floor(Math.log10(Math.max(1, haut - bas) / 4));
  const max = Math.ceil(haut / pas) * pas || (!bas ? 1 : 0);
  const min = Math.floor(bas / pas) * pas;
  const pos = (v: number) => ((v - min) / (max - min)) * 100;
  const actif = index === undefined ? undefined : groupes[index];
  return (
    <section className="histogramme">
      <strong className="chiffre">{dinars(couts.reduce((s, x) => s + x.cout, 0))}</strong>
      <p aria-live="polite">
        {actif
          ? actif.periode + ' · ' + dinars(actif.cout)
          : 'Du ' + jour(couts[0].date) + ' au ' + jour(couts.at(-1)!.date)}
      </p>
      <figure className="colonnes-cout" aria-label="Coût net par intervalle en dinars">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="repere" style={{ top: i * 25 + '%' }}>
            <span>{nombre(Math.round((max - ((max - min) * i) / 4) * 1000) / 1000)}</span>
          </div>
        ))}
        {groupes.map((g, i) => (
          <button
            type="button"
            key={g.du}
            aria-label={g.periode + ' · ' + dinars(g.cout)}
            onFocus={() => choisir(i)}
            onBlur={() => choisir(undefined)}
            onMouseEnter={() => choisir(i)}
            onMouseLeave={() => choisir(undefined)}
            onClick={() => choisir(i)}
          >
            <i
              style={{ height: Math.abs(pos(g.cout) - pos(0)) + '%', bottom: Math.min(pos(g.cout), pos(0)) + '%' }}
            />
            <small>{g.du}</small>
          </button>
        ))}
      </figure>
    </section>
  );
}

function Repartition({ produits }: { produits: Produit[] }) {
  const actifs = produits.filter((p) => p.actif);
  const compte = (statut: string) => actifs.filter((p) => p.niveau === statut).length;
  const ok = compte('OK'),
    bas = compte('ALERTE'),
    critique = compte('SECURITE');
  const pct = (n: number) => (100 * n) / actifs.length + '%';
  if (!actifs.length) return <p className="vide">Aucun produit actif</p>;
  return (
    <section className="repartition">
      <a
        className="anneau"
        href="#/catalogue"
        style={{
          background: `conic-gradient(var(--teal) ${pct(ok)},var(--gold) ${pct(ok)} ${pct(ok + bas)},var(--rouge) ${pct(ok + bas)})`,
        }}
      >
        <section>
          <strong>{actifs.length}</strong>
          {actifs.length > 1 ? 'produits' : 'produit'}
        </section>
      </a>
      <nav aria-label="Filtrer le catalogue par état">
        <a href="#/catalogue?etat=OK">
          Disponibles <b>{ok}</b>
        </a>
        <a href="#/catalogue?etat=ALERTE">
          Stock bas <b>{bas}</b>
        </a>
        {critique > 0 && (
          <a href="#/catalogue?etat=SECURITE">
            Stock critique <b>{critique}</b>
          </a>
        )}
      </nav>
    </section>
  );
}

export default function Dashboard({ user }: { user: User }) {
  const [analyse, ouvrir] = useState(false);
  const produits = useApi<Produit[]>('/produits');
  const [jours, setJours] = useState(30);
  const [groupe, setGroupe] = useState<'top_produits' | 'conso_categorie' | 'stock_zone'>('top_produits');
  const { data: d, erreur, recharger } = useApi<Data>('/dashboard?jours=' + jours);
  const magasin = user.role !== 'MAINTENANCE';
  if (!d)
    return erreur ? (
      <>
        <Erreur message={erreur} />
        <button className="btn mt-3" onClick={recharger}>
          Réessayer
        </button>
      </>
    ) : (
      <p role="status">Chargement du stock…</p>
    );
  const kpis = [
    {
      label: 'Valeur du stock',
      valeur: dinars(d.valeur_stock),
      legende: 'Coût moyen pondéré',
      href: '#/rapports/valeur',
    },
    {
      label: 'Volume en stock',
      valeur: qte(d.total_l, 'L'),
      legende: 'Huiles et fluides',
      href: '#/lots?unite=L',
    },
    { label: 'Masse en stock', valeur: qte(d.total_kg, 'KG'), legende: 'Graisses', href: '#/lots?unite=KG' },
    {
      label: 'Produits en alerte',
      valeur: d.alertes.length,
      legende: 'Sous le seuil',
      href: '#/catalogue?etat=SEUIL',
    },
  ];
  return (
    <div className="dashboard">
      <Erreur message={erreur} />
      <header className="page-head">
        <section>
          <h1>Vue du stock</h1>
          <a className="lien" href="#/">
            ← Tableau de bord
          </a>
        </section>
        <nav className="flex flex-wrap items-center gap-2 no-print">
          {!magasin && (
            <a className="btn" href="#/demandes/nouvelle">
              Nouvelle demande
            </a>
          )}
          {magasin && (
            <>
              <a className="btn" href="#/mouvements/reception">
                <ArrowDownLeft size={18} />
                Réception
              </a>
              <a className="btn btn-2" href="#/mouvements/sortie">
                <ArrowUpRight size={18} />
                Sortie
              </a>
            </>
          )}
          <button
            className="btn btn-2 outil"
            aria-label="Actualiser les indicateurs"
            title="Actualiser"
            onClick={() => {
              recharger();
              produits.recharger();
              window.dispatchEvent(new Event('stock-modifie'));
            }}
          >
            <RefreshCw size={16} />
          </button>
          <select
            aria-label="Période de consommation"
            className="champ w-auto"
            value={jours}
            onChange={(e) => setJours(+e.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n} derniers jours
              </option>
            ))}
          </select>
        </nav>
      </header>
      <Indicateurs kpis={kpis} />
      <div className="analyses">
        <Carte
          titre="Coût de la consommation"
          actions={
            <button
              className="outil"
              aria-label="Analyses détaillées"
              title="Analyses détaillées"
              onClick={() => ouvrir(true)}
            >
              <ChartColumn />
            </button>
          }
        >
          {d.couts.length ? <Histogramme key={jours} couts={d.couts} /> : <p className="vide">Aucun mouvement</p>}
        </Carte>
        <Carte titre="État des stocks">
          <Erreur message={produits.erreur} />
          {produits.data && <Repartition produits={produits.data} />}
        </Carte>
      </div>
      {analyse && (
        <Modal lecture fermer={() => ouvrir(false)} icone={ChartColumn} titre={'Analyses sur ' + jours + ' jours'}>
          <Carte titre="Coût net cumulé">
            {d.couts.length ? (
              <Courbe key={jours} couts={d.couts} />
            ) : (
              <p className="vide">Aucun mouvement sur cette période</p>
            )}
          </Carte>
          <Carte
            titre={groupe === 'stock_zone' ? 'Stock actuel' : 'Consommation'}
            actions={
              <select
                className="champ w-auto text-xs"
                aria-label="Regroupement"
                value={groupe}
                onChange={(e) => setGroupe(e.target.value as typeof groupe)}
              >
                <option value="top_produits">Top 5 par coût</option>
                <option value="conso_categorie">Par catégorie</option>
                <option value="stock_zone">Stock par zone</option>
              </select>
            }
          >
            {groupe === 'top_produits' ? (
              <Barres
                donnees={d.top_produits.map((g) => ({ nom: g.nom, unite: 'TND', valeur: g.cout }))}
                format={dinars}
              />
            ) : (
              <Barres
                donnees={d[groupe].map((g) => ({
                  nom: groupe === 'conso_categorie' ? libelle(g.nom) : g.nom,
                  unite: g.unite,
                  valeur: g.quantite,
                }))}
                format={qte}
              />
            )}
          </Carte>
        </Modal>
      )}
      <div className="alertes">
        <Carte
          titre="Alertes de stock"
          actions={
            <>
              {magasin && (
                <a className="lien" href="#/fournisseurs">
                  Approvisionner <ArrowRight size={15} />
                </a>
              )}
              <a className="lien" href="#/catalogue?etat=SEUIL">
                Voir le catalogue <ArrowUpRight size={17} />
              </a>
            </>
          }
        >
          <Table
            vide="Aucun produit sous le seuil"
            colonnes={['Produit', 'Stock actuel', 'Seuil', 'État']}
            lignes={d.alertes.map((p) => [
              p.designation,
              qte(p.quantite, p.unite_base),
              qte(p.seuil_alerte, p.unite_base),
              <Badge statut={p.niveau} />,
            ])}
          />
        </Carte>
        <Carte
          titre="Lots expirés ou à échéance sous 90 jours"
          actions={
            <a className="lien" href="#/lots">
              Voir les lots <ArrowRight size={15} />
            </a>
          }
        >
          <Table
            vide="Aucun lot à échéance"
            colonnes={['Produit', 'Lot', 'DLUO', 'État']}
            lignes={[...d.lots_expires, ...d.lots_bientot].map((s) => [
              s.designation,
              s.numero_lot,
              jour(s.dluo),
              <Badge statut={s.statut} />,
            ])}
          />
        </Carte>
      </div>
    </div>
  );
}
