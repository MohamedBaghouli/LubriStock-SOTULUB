import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChartColumn, ChartSpline, Expand, ArrowRight, RefreshCw } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Badge, Barres, Carte, Erreur, Table, cellule } from '../components/ui';
import { dinars, jour, libelle, qte, useApi } from '../lib';
import type { Groupe, Produit, Stock, User } from '../types';
import { AttenteRepartition, ChargementDashboard } from '../components/ChargementDashboard';
import Courbe, { Histogramme, type Cout } from '../components/GraphiquesCouts';
import './dashboard.css';
import { Indicateurs } from '../components/Indicateurs';

type Data = {
  valeur_stock?: number;
  total_l: number;
  total_kg: number;
  alertes: Produit[];
  lots_expires: Stock[];
  lots_bientot: Stock[];
  conso_categorie: Groupe[];
  top_produits: Groupe[];
  stock_zone: Groupe[];
  couts?: Cout[];
};

function Repartition({ produits }: { produits: Produit[] }) {
  const actifs = produits.filter((p) => p.actif);
  const compte = (statut: string) => actifs.filter((p) => p.niveau === statut).length;
  const ok = compte('OK'),
    bas = compte('ALERTE'),
    critique = compte('SECURITE');
  const pct = (n: number) => (100 * n) / actifs.length + '%';
  if (!actifs.length) return <p className="vide">{tr("Aucun produit actif")}</p>;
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
      <nav aria-label={tr("Filtrer le catalogue par état")}>
        <a href="#/catalogue?etat=OK">
          {tr("Disponibles")} <b>{ok}</b>
        </a>
        <a href="#/catalogue?etat=ALERTE">
          {tr("Stock bas")} <b>{bas}</b>
        </a>
        {critique > 0 && (
          <a href="#/catalogue?etat=SECURITE">
            {tr("Stock critique")} <b>{critique}</b>
          </a>
        )}
      </nav>
    </section>
  );
}

export default function Dashboard({ user }: { user: User }) {
  const [barres, setBarres] = useState(false);
  const [analyse, ouvrir] = useState(false);
  const produits = useApi<Produit[]>('/produits');
  const [jours, setJours] = useState(30);
  const [groupe, setGroupe] = useState<'top_produits' | 'conso_categorie' | 'stock_zone'>('top_produits');
  const { data: d, erreur, recharger } = useApi<Data>('/dashboard?jours=' + jours);
  const gestion = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';
  const magasin = user.role === 'MAGASINIER';
  const filtres = (
    <BarreFiltres
      label={tr("Filtres et actions de la vue du stock")}
      filtres={[{ label: tr('Période de consommation'), value: jours, onChange: v => setJours(+v), options: [7, 30, 90].map(n => ({ value: String(n), label: tr('{n} derniers jours', { n }) })) }]}
      actions={[
        { label: tr('Tableau de bord'), href: '#/' },
        { label: tr('Actualiser les indicateurs'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: () => { recharger(); produits.recharger(); window.dispatchEvent(new Event('stock-modifie')); } },
        user.role === 'MAINTENANCE' && { label: tr('Nouvelle demande'), variant: 'primary', href: '#/demandes/nouvelle' },
        magasin && { label: tr('Réception'), variant: 'primary', href: '#/mouvements/reception', icon: <ArrowDownLeft className="size-4" /> },
        magasin && { label: tr('Sortie'), href: '#/mouvements/sortie', icon: <ArrowUpRight className="size-4" /> },
      ]}
    />
  );
  if (!d)
    return erreur ? (
      <>
        <Erreur message={erreur} />
        <button className="btn mt-3" onClick={recharger}>
          {tr("Réessayer")}
        </button>
      </>
    ) : (
      <section className="dashboard">
        {filtres}
        <ChargementDashboard stock courbe={gestion} />
      </section>
    );
  const kpis = [
    !gestion || d.valeur_stock === undefined ? {
      label: tr('Lots à surveiller'),
      valeur: d.lots_expires.length + d.lots_bientot.length,
      legende: tr('Lots expirés ou à échéance sous 90 jours'),
      href: '#/lots',
    } : {
      label: tr('Valeur du stock'),
      valeur: dinars(d.valeur_stock),
      legende: tr('Coût moyen pondéré'),
      href: '#/rapports/valeur',
    },
    {
      label: tr('Volume en stock'),
      valeur: qte(d.total_l, 'L'),
      legende: tr('Huiles et fluides'),
      href: '#/lots?unite=L',
    },
    { label: tr('Masse en stock'), valeur: qte(d.total_kg, 'KG'), legende: tr('Graisses'), href: '#/lots?unite=KG' },
    {
      label: tr('Produits en alerte'),
      valeur: d.alertes.length,
      legende: tr('Sous le seuil'),
      href: '#/catalogue?etat=SEUIL',
    },
  ];
  return (
    <section className="dashboard">
      <Erreur message={erreur} />
      {filtres}
      <Indicateurs kpis={kpis} />
      <section className="analyses">
        {!gestion || !d.couts ? (
          <Carte titre={tr('Consommation par catégorie')} actions={user.role !== 'MAGASINIER' && <a className="lien" href="#/rapports/conso">{tr('Par équipement')}</a>}>
            <Barres donnees={d.conso_categorie.map(g => ({ nom: libelle(g.nom), unite:g.unite, valeur:g.quantite }))} format={qte} />
          </Carte>
        ) : <Carte
          titre={tr("Coût de la consommation")}
          actions={
            <>
              <button
                className="outil"
                aria-label={barres ? tr('Afficher les courbes') : tr('Afficher l’histogramme')}
                title={barres ? tr('Afficher les courbes') : tr('Afficher l’histogramme')}
                onClick={() => setBarres(!barres)}
              >
                {barres ? <ChartSpline /> : <ChartColumn />}
              </button>
              <button
                className="outil"
                aria-label={tr("Analyses détaillées")}
                title={tr("Analyses détaillées")}
                onClick={() => ouvrir(true)}
              >
                <Expand />
              </button>
            </>
          }
        >
          {barres && d.couts.length ? <Histogramme couts={d.couts} /> : <Courbe couts={d.couts} />}
        </Carte>}
        <Carte titre={tr("État des stocks")}>
          <Erreur message={produits.erreur} />
          {!produits.data && !produits.erreur && <AttenteRepartition />}
          {produits.data && <Repartition produits={produits.data} />}
        </Carte>
      </section>
      {analyse && gestion && d.couts && (
        <Modal lecture fermer={() => ouvrir(false)} icone={ChartColumn} titre={tr('Analyses sur ') + jours + tr(' jours')}>
          <Carte titre={tr("Coût net cumulé")}>
            <Courbe couts={d.couts} cumulee />
          </Carte>
          <Carte
            titre={groupe === 'stock_zone' ? tr('Stock actuel') : tr('Consommation')}
            actions={
              <select
                className="champ w-auto text-xs"
                aria-label={tr("Regroupement")}
                value={groupe}
                onChange={(e) => setGroupe(e.target.value as typeof groupe)}
              >
                <option value="top_produits">{tr("Top 5 par coût")}</option>
                <option value="conso_categorie">{tr("Par catégorie")}</option>
                <option value="stock_zone">{tr("Stock par zone")}</option>
              </select>
            }
          >
            {groupe === 'top_produits' ? (
              <Barres
                donnees={d.top_produits.map((g) => ({ nom: g.nom, unite: 'TND', valeur: g.cout ?? 0 }))}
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
      <section className="alertes">
        <Carte
          titre={tr("Alertes de stock")}
          actions={
            <>
              {user.role === 'GESTIONNAIRE_STOCK' && (
                <a className="lien" href="#/fournisseurs">
                  {tr("Approvisionner")} <ArrowRight size={15} />
                </a>
              )}
              <a className="lien" href="#/catalogue?etat=SEUIL">
                {tr("Voir le catalogue")} <ArrowUpRight size={17} />
              </a>
            </>
          }
        >
          <Table
            vide={tr("Aucun produit sous le seuil")}
            colonnes={[tr('Produit'), tr('Stock actuel'), tr('Seuil'), tr('État')]}
            lignes={d.alertes.map((p) => [
              p.designation,
              cellule(p.quantite, qte(p.quantite, p.unite_base)),
              cellule(p.seuil_alerte, qte(p.seuil_alerte, p.unite_base)),
              cellule(p.niveau, <Badge statut={p.niveau} />),
            ])}
          />
        </Carte>
        <Carte
          titre={tr("Lots expirés ou à échéance sous 90 jours")}
          actions={
            <a className="lien" href="#/lots">
              {tr("Voir les lots")} <ArrowRight size={15} />
            </a>
          }
        >
          <Table
            vide={tr("Aucun lot à échéance")}
            colonnes={[tr('Produit'), tr('Lot'), tr('DLUO'), tr('État')]}
            lignes={[...d.lots_expires, ...d.lots_bientot].map((s) => [
              s.designation,
              s.numero_lot,
              cellule(s.dluo, jour(s.dluo)),
              cellule(s.statut, <Badge statut={s.statut} />),
            ])}
          />
        </Carte>
      </section>
    </section>
  );
}
