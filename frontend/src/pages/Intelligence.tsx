import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
// Copyright (c) Meta Platforms, Inc. and affiliates.
// Adaptation du tableau de bord Astryx à la navigation LubriStock.
import { useState } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Layout';
import {
  BrainCircuit,
  ShoppingCart,
  RefreshCw,
  ArrowUpRight,
  Info,
  SlidersHorizontal,
  CircleAlert,
} from 'lucide-react';
import { api } from '../api';
import { useApi, qte, nombre, unite, jour } from '../lib';
import { Bouton, Carte, Champ, Erreur, Table, cellule } from '../components/ui';
import { Table as Matrice, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Modal, Confirmer, notifier } from '../components/Modal';
import { Edition } from './Commandes';
import type { User, Produit, Fournisseur } from '../types';

type Ligne = {
  id: number;
  code: string;
  designation: string;
  unite: string;
  niveau: string;
  reserve: number;
  libre: number;
  net: number;
  frequence: number;
  attendu: number;
  arrivee: number;
  risque: number;
  chemin: { variable: string; valeur: number; seuil: number; oui: boolean }[];
  achat?: { quantite: number; ouvert: number; delai: number | null; urgence: boolean };
};
type Bilan = { source: 'depot' | 'simulation'; date: string; lignes: Ligne[] };
type Noeud = {
  id: number;
  variable: string;
  seuil: number;
  effectif: number;
  risque?: number;
  oui: Noeud;
  non: Noeud;
};
type Mesures = { precision: number; rappel: number; f1: number; exactitude: number; matrice: number[][] };
type Rapport = Pick<Bilan, 'source' | 'date'> & {
  arbre: Noeud;
  historique: number;
  apprentissage: number;
  test: number;
  profondeur: number;
  mesures: Mesures;
  reference: Mesures;
};
const etats: Record<number, string> = {
  3: 'Épuisé',
  2: 'Élevé',
  1: 'Moyen',
  0: 'Faible',
  [-1]: 'Non estimé',
};
const ordre = [3, 2, 1, 0, -1];
const duree = (l: Ligne) =>
  l.libre === 0 ? tr('0 j') : l.net > 0 ? nombre(Math.floor((30 * l.libre) / l.net)) + tr(' j') : '—';
const pct = (v: number) => v.toLocaleString(locale(), { style: 'percent', maximumFractionDigits: 1 });
function Risque({ niveau }: { niveau: number }) {
  return (
    <strong className="ia-risque" data-niveau={niveau}>
      {tr(etats[niveau])}
    </strong>
  );
}
function Explication({ ligne: l }: { ligne: Ligne }) {
  return (
    <VStack gap={3}>
      <HStack hAlign="between" vAlign="center">
        <h3>{tr("Risque à 30 jours")}</h3>
        <Risque niveau={l.risque} />
      </HStack>
      <dl className="ia-reperes">
        <section>
          <dt>{tr("Stock libre")}</dt>
          <dd>{qte(l.libre, l.unite)}</dd>
        </section>
        <section>
          <dt>{tr("Sorties nettes")}</dt>
          <dd>{qte(l.net, l.unite)}</dd>
        </section>
        <section>
          <dt>{tr("Autonomie")}</dt>
          <dd>{duree(l)}</dd>
        </section>
      </dl>
      {l.risque === 3 ? (
        <p>{tr("Le stock libre est déjà épuisé. Ce constat est indépendant du modèle.")}</p>
      ) : l.risque === -1 ? (
        <p>
          {tr("Les sorties nettes des 30 derniers jours sont nulles. La consommation ne permet pas de calculer une autonomie.")}
        </p>
      ) : (
        <>
          <h3>{tr("Décisions de l’arbre")}</h3>
          <ol className="ia-chemin">
            {l.chemin.map((e, i) => (
              <li key={i}>
                <strong>{e.variable}</strong> · {nombre(e.valeur)} {e.oui ? '≤' : '>'} {nombre(e.seuil)}
              </li>
            ))}
          </ol>
          <p className="ia-note">
            {tr("Les valeurs sont arrondies pour la lecture. Le délai de 31 jours indique qu’aucune livraison datée n’est attendue dans les 30 jours.")}
          </p>
        </>
      )}
    </VStack>
  );
}
function Synthese({ lignes }: { lignes: Ligne[] }) {
  const compte = (n: number) => lignes.filter((l) => l.risque === n).length;
  const total = lignes.length;
  const prioritaires = compte(3) + compte(2);
  let cumul = 0;
  return (
    <section className="ia-synthese">
      <article className="carte ia-priorite">
        <HStack hAlign="between" vAlign="center">
          <h2>{tr("À traiter en priorité")}</h2>
          <CircleAlert size={21} />
        </HStack>
        <strong>
          {prioritaires} <small>{tr("sur")} {total}</small>
        </strong>
        <p>
          {compte(3)} {tr("en rupture ·")} {compte(2)} {tr("à risque élevé")}
        </p>
        <a href="#/ia/predictions?filtre=urgent">
          {tr("Examiner les priorités")} <ArrowUpRight size={16} />
        </a>
      </article>
      <article className="carte ia-repartition">
        <svg className="ia-anneau" viewBox="0 0 120 120" aria-hidden="true">
          {ordre.map((n) => {
            const part = (100 * compte(n)) / total;
            const offset = cumul;
            cumul += part;
            return (
              part > 0 && (
                <circle
                  key={n}
                  data-niveau={n}
                  cx="60"
                  cy="60"
                  r="49"
                  pathLength="100"
                  strokeWidth="15"
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray={part + ' ' + (100 - part)}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                />
              )
            );
          })}
          <text x="60" y="60" textAnchor="middle">
            {total}
          </text>
          <text x="60" y="77" textAnchor="middle">
            {tr("produits")}
          </text>
        </svg>
        <section>
          <h2>{tr("Répartition des risques")}</h2>
          {ordre.map((n) => (
            <a href={'#/ia/predictions?filtre=' + n} className="ia-legende" key={n}>
              <Risque niveau={n} />
              <strong>{compte(n)}</strong>
            </a>
          ))}
        </section>
      </article>
      <article className="carte ia-guide">
        <h2>{tr("Comment lire le risque")}</h2>
        <p>
          <b>{tr("Élevé")}</b> {tr("· épuisement prévu sous 7 jours.")}
        </p>
        <p>
          <b>{tr("Moyen")}</b> {tr("· entre 8 et 30 jours.")}
        </p>
        <p>
          <b>{tr("Faible")}</b> {tr("· au-delà de 30 jours.")}
        </p>
        <p className="ia-note">
          {tr("Le seuil d’alerte du catalogue décrit le stock actuel. L’arbre estime son évolution.")}
        </p>
      </article>
    </section>
  );
}
function Liste({
  lignes,
  analyse,
  gestion,
  ouvrir,
}: {
  lignes: Ligne[];
  analyse: boolean;
  gestion: boolean;
  ouvrir: (l: Ligne) => void;
}) {
  const [mot, chercher] = useState('');
  const [filtre, filtrer] = useState(
    () => new URLSearchParams(location.hash.split('?')[1]).get('filtre') ?? '',
  );
  const visibles = lignes.filter(
    (l) =>
      (!filtre || (filtre === 'urgent' ? l.risque >= 2 : String(l.risque) === filtre)) &&
      (l.code + ' ' + l.designation).toLowerCase().includes(mot.trim().toLowerCase()),
  );
  return (
    <section className="carte registre">
      <h2 className="px-4 pt-3 font-semibold">{analyse ? tr('Produits à surveiller') : tr('Prédictions par produit')}</h2>
      <BarreFiltres
        label={tr("Filtres des prédictions")}
        recherche={analyse ? undefined : { nom: tr('Code ou désignation'), valeur: mot, modifier: chercher }}
        filtres={analyse ? [] : [{ label: tr('Risque'), value: filtre, onChange: filtrer, options: [
          { value: '', label: tr('Tous les risques') }, { value: 'urgent', label: tr('Prioritaires') }, ...ordre.map(value => ({ value: String(value), label: tr(etats[value]) })),
        ] }]}
        reinitialiser={!analyse && (mot || filtre) ? () => { chercher(''); filtrer(''); } : undefined}
        actions={[analyse && { label: tr('Toutes les prédictions'), href: '#/ia/predictions' }]}
      />
      <Table
        key={mot + filtre}
        taille={analyse ? 5 : 10}
        nom="produit"
        colonnes={[
          tr('Produit'),
          tr('Stock libre'),
          tr('Sorties nettes · 30 j'),
          tr('Autonomie'),
          tr('Risque'),
          ...(gestion && !analyse ? [tr('Achat conseillé')] : []),
          '',
        ]}
        lignes={visibles.map((l) => [
          cellule(l.code, <>
            <b>{l.code}</b>
            <small>{l.designation}</small>
          </>),
          cellule(l.libre, qte(l.libre, l.unite)),
          cellule(l.net, qte(l.net, l.unite)),
          cellule(l.libre === 0 ? 0 : l.net > 0 ? 30 * l.libre / l.net : null, duree(l)),
          cellule(l.risque, <Risque niveau={l.risque} />),
          ...(gestion && !analyse ? [cellule(l.achat?.quantite, l.achat?.quantite ? qte(l.achat.quantite, l.unite) : '—')] : []),
          <button className="lien" onClick={() => ouvrir(l)} aria-label={tr('Expliquer ') + l.code}>
            {tr("Détails")} <ArrowUpRight size={15} />
          </button>,
        ])}
      />
    </section>
  );
}
function Details({ edition, l, fermer, actualiser }: { edition: boolean; l: Ligne; fermer: () => void; actualiser: () => void }) {
  const [commande, preparer] = useState(false);
  const produits = useApi<Produit[]>(commande ? '/produits' : null);
  const fournisseurs = useApi<Fournisseur[]>(commande ? '/fournisseurs' : null);
  const produit = produits.data?.find((p) => p.id === l.id && p.actif);
  const a = l.achat;
  if (commande && a && produit && fournisseurs.data)
    return (
      <Edition
        produits={[produit]}
        fournisseurs={fournisseurs.data}
        proposition={{ produit, quantite: a.quantite }}
        fermer={fermer}
        recharger={actualiser}
      />
    );
  return (
    <Modal titre={l.code + ' · ' + l.designation} icone={BrainCircuit} fermer={fermer} lecture>
      <VStack gap={3}>
        <Explication ligne={l} />
        <p>
          {tr("Réservé ·")} {qte(l.reserve, l.unite)}{tr(". Livraisons prévues sous 30 jours ·")} {qte(l.attendu, l.unite)}.
        </p>
        {a && (
          <section className="ia-conseil">
            <h3>{tr("Recommandation d’achat")}</h3>
            <p>
              {a.quantite > 0
                ? tr('Préparer une commande de ') + qte(a.quantite, l.unite) + '.'
                : tr('Aucune quantité supplémentaire selon les règles de stock.')}{' '}
              {a.urgence && tr('Vérifier la disponibilité auprès du fournisseur.')}
            </p>
            <p className="ia-note">
              {tr("Délai habituel ·")} {a.delai === null ? 'inconnu' : a.delai + tr(' j')}{tr(". Reliquats déduits ·")}{' '}
              {qte(a.ouvert, l.unite)}{tr(". Calcul basé sur le stock cible, les seuils et la consommation.")}
            </p>
          </section>
        )}
        <Erreur
          message={
            produits.erreur ||
            fournisseurs.erreur ||
            (commande && produits.data && !produit ? tr('Produit indisponible.') : '')
          }
        />
      </VStack>
      <footer className="pied-modal">
        <Bouton secondaire onClick={fermer}>
          {tr("Fermer")}
        </Bouton>
        {edition && a && (
          <a className="btn btn-2" onClick={fermer} href={'#/ia/simulation?produit=' + l.id}>
            {tr("Simuler")}
          </a>
        )}
        {edition && a && a.quantite > 0 && (
          <Bouton disabled={commande} onClick={() => preparer(true)}>
            <ShoppingCart size={16} />
            {tr("Préparer la commande")}
          </Bouton>
        )}
      </footer>
    </Modal>
  );
}
function Simulation({ lignes }: { lignes: Ligne[] }) {
  const [pid, choisir] = useState(() =>
    Number(new URLSearchParams(location.hash.split('?')[1]).get('produit')),
  );
  const l = lignes.find((x) => x.id === pid) ?? lignes[0];
  const [test, resultat] = useState<Ligne>();
  const [erreur, signaler] = useState('');
  const [attente, bloquer] = useState(false);
  function champ(name: string, label: string, defaut: number, entier = false) {
    return (
      <Champ label={label}>
        <input
          className="champ"
          required
          type="number"
          name={name}
          defaultValue={defaut}
          min={entier ? 1 : 0}
          max={entier ? 30 : 10000000}
          step={entier ? 1 : 0.001}
        />
      </Champ>
    );
  }
  const u = ' (' + unite(l.unite) + ')';
  return (
    <section className="ia-duo">
      <Carte titre={tr("Scénario de consommation")}>
        <form
          key={l.id}
          onChange={() => {
            resultat(undefined);
            signaler('');
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            const donnees = Object.fromEntries(
              Array.from(new FormData(e.currentTarget), ([k, v]) => [k, Number(v)]),
            );
            bloquer(true);
            signaler('');
            try {
              resultat((await api<Bilan>('/ia/simuler', 'POST', donnees)).lignes[0]);
            } catch (e) {
              signaler((e as Error).message);
            } finally {
              bloquer(false);
            }
          }}
        >
          <fieldset disabled={attente} className="space-y-4">
            <Champ label={tr("Produit")}>
              <select
                name="produit_id"
                value={l.id}
                className="champ"
                onChange={(e) => choisir(+e.target.value)}
              >
                {lignes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.designation}
                  </option>
                ))}
              </select>
            </Champ>
            <section className="grid gap-3 sm:grid-cols-2">
              {champ('libre', tr('Stock libre') + u, l.libre)}
              {champ('net', tr('Sorties nettes sur 30 j') + u, l.net)}
              {champ('frequence', tr('Jours avec sortie sur 30'), l.frequence || 1, true)}
              {champ('attendu', tr('Livraison prévue') + u, l.attendu)}
              {champ(
                'arrivee',
                tr('Délai de livraison en jours'),
                l.arrivee <= 30 ? l.arrivee : Math.max(1, Math.min(l.achat?.delai ?? 7, 30)),
                true,
              )}
            </section>
            <p className="ia-note">
              {tr("Le délai intervient si une quantité est attendue. Cette simulation ne crée aucun mouvement ni commande.")}
            </p>
            <HStack gap={2}>
              <button
                type="reset"
                className="btn btn-2"
                onClick={() => {
                  resultat(undefined);
                  signaler('');
                }}
              >
                {tr("Réinitialiser")}
              </button>
              <button className="btn" type="submit">
                <SlidersHorizontal size={16} />
                {attente ? tr('Calcul…') : tr('Simuler')}
              </button>
            </HStack>
            <Erreur message={erreur} />
          </fieldset>
        </form>
      </Carte>
      <Carte titre={test ? tr('Résultat de la simulation') : tr('Situation actuelle')}>
        <section aria-live="polite">
          <Explication ligne={test ?? l} />
          {test && (
            <p className="ia-conseil mt-4">
              {tr("Situation initiale ·")} {tr(etats[l.risque])} · {duree(l)} {tr("d’autonomie")}
            </p>
          )}
        </section>
      </Carte>
    </section>
  );
}
function Branche({ n, branche = '' }: { n: Noeud; branche?: string }) {
  if (n.risque !== undefined)
    return (
      <li>
        <b>{branche}</b> <Risque niveau={n.risque} /> <small>({n.effectif})</small>
      </li>
    );
  return (
    <li>
      <details open={n.id === 0}>
        <summary>
          <b>{branche}</b> {n.variable} ≤ {nombre(n.seuil)} ? <small>({n.effectif})</small>
        </summary>
        <ul>
          <Branche n={n.oui} branche={tr("Oui")} />
          <Branche n={n.non} branche={tr("Non")} />
        </ul>
      </details>
    </li>
  );
}
function Performance({ admin, actualiser }: { admin: boolean; actualiser: () => void }) {
  const { data: r, erreur, recharger } = useApi<Rapport>('/ia/performance', true);
  const [confirme, ouvrir] = useState(false);
  if (erreur) return <Erreur message={erreur} />;
  if (!r) return <p role="status">{tr("Calcul des indicateurs…")}</p>;
  const indicateurs = { exactitude: tr('Exactitude'), precision: tr('Précision'), rappel: tr('Rappel'), f1: tr('Score F1') };
  return (
    <VStack gap={4}>
      <section className="carte ia-bilan">
        <section>
          <h2>{tr("Arbre de décision · profondeur")} {r.profondeur}</h2>
          <p>
            {tr("Entraîné le")} {jour(r.date)} · {r.apprentissage} {tr("exemples d’apprentissage ·")} {r.test} {tr("de test")}
          </p>
          <p className="ia-note">
            {r.source === 'simulation'
              ? tr('Évaluation sur données simulées. Les résultats ne mesurent pas la performance à l’usine.')
              : tr('Évaluation sur le journal du dépôt.')}{' '}
            {r.historique} {tr("observations du dépôt lors du dernier entraînement.")}
          </p>
        </section>
        {admin && (
          <Bouton secondaire onClick={() => ouvrir(true)}>
            <RefreshCw size={16} />
            {tr("Réentraîner")}
          </Bouton>
        )}
      </section>
      {confirme && (
        <Confirmer
          titre={tr("Réentraîner le modèle")}
          texte={tr("Les 24 dernières périodes complètes du dépôt seront analysées. Si les données sont insuffisantes, le modèle restera en démonstration ou conservera le dernier apprentissage du dépôt.")}
          bouton={tr("Réentraîner")}
          fermer={() => ouvrir(false)}
          action={async () => {
            await api('/ia/entrainer', 'POST', {});
            notifier(tr('Entraînement terminé.'));
            recharger();
            actualiser();
          }}
        />
      )}
      <section className="ia-duo">
        <Carte titre={tr("Comparaison des méthodes")}>
          <Table
            colonnes={[tr('Indicateur'), tr('Arbre'), tr('Autonomie')]}
            lignes={(Object.keys(indicateurs) as (keyof typeof indicateurs)[]).map((k) => [
              indicateurs[k],
              cellule(r.mesures[k], pct(r.mesures[k])),
              cellule(r.reference[k], pct(r.reference[k])),
            ])}
          />
          <p className="ia-note mt-3">
            {tr("18 périodes de 30 jours pour apprendre, puis 6 pour tester. La référence utilise le stock libre divisé par les sorties nettes quotidiennes. Précision, rappel et F1 sont des moyennes par classe.")}
          </p>
        </Carte>
        <Carte titre={tr("Matrice de confusion")}>
          <Matrice className="ia-matrice" aria-label={tr("Matrice de confusion")}>
            <TableHeader>
              <TableRow>
                <TableHead>{tr("Observé ↓")}</TableHead>
                {[0, 1, 2].map((k) => (
                  <TableHead scope="col" key={k}>
                    {tr(etats[k])}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.mesures.matrice.map((ligne, i) => (
                <TableRow key={i}>
                  <TableHead scope="row">{tr(etats[i])}</TableHead>
                  {ligne.map((val, j) => (
                    <TableCell key={j} data-ok={i === j}>
                      {val}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Matrice>
          <p className="ia-note mt-3">
            {tr("Chaque colonne représente le risque prédit. La diagonale indique le nombre de classifications correctes.")}
          </p>
        </Carte>
      </section>
      <Carte titre={tr("Arbre appris")}>
        <p className="ia-note mb-3">
          {tr("Dépliez les branches pour suivre les décisions. Les effectifs d’apprentissage figurent entre parenthèses.")}
        </p>
        <ul className="ia-arbre">
          <Branche n={r.arbre} />
        </ul>
      </Carte>
    </VStack>
  );
}
export default function Intelligence({ user, onglet }: { user: User; onglet?: string }) {
  const gestion = ['ADMIN', 'GESTIONNAIRE_STOCK'].includes(user.role);
  const menus = [
    ['analyse', tr('Analyse des risques')],
    ['predictions', tr('Prédictions')],
    ...(gestion
      ? [
          ...(user.role === 'GESTIONNAIRE_STOCK' ? [['simulation', tr('Simulation')]] : []),
          ['performance', tr('Performance du modèle')],
        ]
      : []),
  ];
  const vue = onglet ?? 'analyse';
  const { data, erreur, recharger } = useApi<Bilan>(vue === 'performance' ? null : '/ia/risques', true);
  const [selection, ouvrir] = useState<Ligne>();
  return (
    <section className="ia">
      <VStack gap={4}>
        <nav className="onglets no-print" aria-label={tr("Intelligence artificielle")}>
          {menus.map(([id, titre]) => (
            <button key={id} aria-pressed={vue === id} onClick={() => (location.hash = '/ia/' + id)}>
              {titre}
            </button>
          ))}
        </nav>
        {!menus.some(([id]) => id === vue) ? (
          <Erreur message={tr("Espace non autorisé.")} />
        ) : vue === 'performance' ? (
          <Performance admin={user.role === 'ADMIN'} actualiser={recharger} />
        ) : (
          <>
            {erreur ? (
              <section className="space-y-3">
                <Erreur message={erreur} />
                <Bouton secondaire onClick={recharger}>
                  {tr("Réessayer")}
                </Bouton>
              </section>
            ) : !data ? (
              <p role="status">{tr("Analyse du stock en cours…")}</p>
            ) : (
              <>
                <aside className="ia-source">
                  <Info size={17} />
                  <p>
                    {data.source === 'simulation' ? (
                      <>
                        <b>{tr("Modèle de démonstration")}</b> {tr("· Apprentissage sur données simulées, prévisions sur le stock du dépôt.")}
                      </>
                    ) : (
                      <>
                        <b>{tr("Modèle du dépôt")}</b> {tr("· Entraîné le")} {jour(data.date)} {tr("sur l’historique local.")}
                      </>
                    )}
                  </p>
                  <button className="outil" aria-label={tr("Actualiser")} onClick={recharger}>
                    <RefreshCw size={17} />
                  </button>
                </aside>
                {!data.lignes.length ? (
                  <Carte>{tr("Aucun produit actif à analyser.")}</Carte>
                ) : vue === 'simulation' ? (
                  <Simulation lignes={data.lignes} />
                ) : (
                  <>
                    {vue === 'analyse' && <Synthese lignes={data.lignes} />}
                    <Liste
                      key={location.hash}
                      lignes={data.lignes}
                      analyse={vue === 'analyse'}
                      gestion={gestion}
                      ouvrir={ouvrir}
                    />
                    <p className="ia-note">
                      {tr("Autonomie calculée sur les sorties nettes des 30 derniers jours, sans livraison future. Les prédictions tiennent compte des livraisons datées à venir. Un produit sans consommation nette reste non estimé.")}
                    </p>
                  </>
                )}
                {selection && (
                  <Details edition={user.role === 'GESTIONNAIRE_STOCK'} l={selection} fermer={() => ouvrir(undefined)} actualiser={recharger} />
                )}
              </>
            )}
          </>
        )}
      </VStack>
    </section>
  );
}
