import BonStock from '../components/BonStock';
import { Modal } from '../components/Modal';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Bouton, Table, Erreur } from '../components/ui';
import { dinars, exporterCsv, qte, useApi } from '../lib';
import type { Commande, Fournisseur, Produit } from '../types';

type Reception = {
  reference: string;
  date: string;
  produit_id: number;
  fournisseur_id: number | null;
  prix: number;
  quantite: number;
  montant: number;
  commande_id: number | null;
};
type Props = { produits: Produit[]; fournisseurs: Fournisseur[]; commandes: Commande[] };
const arrondir = (n: number) => Number(n.toFixed(3));
const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' });
const somme = (l: Reception[]) => l.reduce((t, r) => t + r.montant, 0);

export default function Achats({ produits, fournisseurs, commandes }: Props) {
  const [bon, ouvrir] = useState('');
  const [jours, periode] = useState(90);
  const [pid, filtrer] = useState('');
  const [fid, selectionner] = useState('');
  const [historique, detail] = useState(false);
  const { data, erreur } = useApi<Reception[]>('/achats?jours=' + jours);
  const articles = new Map(produits.map((p) => [p.id, p]));
  const vendeurs = new Map(fournisseurs.map((f) => [f.id, f.nom]));
  const nom = (id: number | null) => vendeurs.get(id ?? 0) ?? 'Non renseigné';
  const lignes = (data ?? []).filter(
    (l) => (!pid || +pid === l.produit_id) && (!fid || +fid === l.fournisseur_id),
  );
  const bons = commandes.filter(
    (b) => (!pid || +pid === b.produit_id) && (!fid || +fid === b.fournisseur_id),
  );
  const recus = new Set(lignes.map((l) => l.commande_id));
  const mesures = bons.filter((b) => recus.has(b.id) && b.statut === 'LIVREE' && b.retard !== null);
  const retards = bons.filter((b) => b.reste > 0 && Number(b.retard) > 0);
  const taux = (liste: Commande[]) =>
    liste.length ? Math.round((100 * liste.filter((b) => b.retard === 0).length) / liste.length) + ' %' : '—';
  const groupes = new Map<number | null, Reception[]>();
  for (const l of lignes) {
    if (!groupes.has(l.fournisseur_id)) groupes.set(l.fournisseur_id, []);
    groupes.get(l.fournisseur_id)!.push(l);
  }
  for (const c of retards) if (!groupes.has(c.fournisseur_id)) groupes.set(c.fournisseur_id, []);
  const synthese = Array.from(groupes, ([id, receptions]) => {
    const livrees = mesures.filter((c) => c.fournisseur_id === id);
    const valeur = somme(receptions);
    return {
      nom: nom(id),
      n: receptions.length,
      valeur,
      prix: receptions.length ? valeur / receptions.reduce((s, r) => s + r.quantite, 0) : null,
      derniere: receptions[0],
      livrees: livrees.length,
      taux: taux(livrees),
      retards: retards.filter((c) => c.fournisseur_id === id).length,
    };
  }).sort((a, b) => (pid ? (a.prix ?? Infinity) - (b.prix ?? Infinity) : b.valeur - a.valeur));
  const max = Math.max(1, ...synthese.map((l) => l.valeur));
  function exporter() {
    const csv = historique
      ? lignes.map((l) => ({
          Date: date(l.date),
          Réception: l.reference,
          Commande: l.commande_id ? 'BC-' + l.commande_id : '',
          Fournisseur: nom(l.fournisseur_id),
          Produit: articles.get(l.produit_id)?.code,
          Quantité: l.quantite,
          Unité: articles.get(l.produit_id)?.unite_base,
          'Prix unitaire TND': arrondir(l.prix),
          'Montant TND': arrondir(l.montant),
        }))
      : synthese.map((s) => ({
          Fournisseur: s.nom,
          Réceptions: s.n,
          'Montant TND': arrondir(s.valeur),
          ...(pid
            ? {
                Produit: articles.get(+pid)?.code,
                'Prix moyen pondéré TND': s.prix === null ? '' : arrondir(s.prix),
                'Dernier prix TND': s.derniere ? arrondir(s.derniere.prix) : '',
              }
            : {}),
          'Bons évalués': s.livrees,
          Ponctualité: s.taux,
          'Retards en cours': s.retards,
        }));
    exporterCsv((historique ? 'prix-' : 'achats-') + jours + 'j', csv);
  }
  return (
    <section className="space-y-3">
      {bon && (
        <Modal lecture icone={FileText} titre="Réception" fermer={() => ouvrir('')}>
          <BonStock reference={bon} />
        </Modal>
      )}
      <section className="barre no-print filtres-achats">
        <select
          className="champ"
          aria-label="Période des achats"
          value={jours}
          onChange={(e) => periode(+e.target.value)}
        >
          {[30, 90, 365].map((n) => (
            <option key={n} value={n}>
              {n} derniers jours
            </option>
          ))}
        </select>
        <select
          className="champ"
          aria-label="Produit acheté"
          value={pid}
          onChange={(e) => filtrer(e.target.value)}
        >
          <option value="">Tous les produits</option>
          {produits.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.designation}
            </option>
          ))}
        </select>
        <select
          className="champ"
          aria-label="Fournisseur des achats"
          value={fid}
          onChange={(e) => selectionner(e.target.value)}
        >
          <option value="">Tous les fournisseurs</option>
          {fournisseurs.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nom}
            </option>
          ))}
        </select>
        <Bouton secondaire disabled={historique ? !lignes.length : !synthese.length} onClick={exporter}>
          <Download size={16} />
          Exporter
        </Bouton>
        <button
          className="outil"
          aria-label="Imprimer les achats"
          disabled={!data}
          onClick={() => window.print()}
        >
          <Printer size={18} />
        </button>
      </section>
      <Erreur message={erreur} />
      {data && (
        <>
          <h2 className="font-semibold">
            Achats sur {jours} jours · {pid ? articles.get(+pid)?.code : 'Tous les produits'}
            {fid ? ' · ' + nom(+fid) : ''}
          </h2>
          <div className="comparatif-achats">
            <div>
              <small>Valeur réceptionnée</small>
              <strong>{dinars(somme(lignes))}</strong>
              <small>
                {lignes.length} réception{lignes.length > 1 ? 's' : ''}
              </small>
            </div>
            <div>
              <small>Livraisons à temps</small>
              <strong>{taux(mesures)}</strong>
              <small>
                {mesures.length} {mesures.length > 1 ? 'bons évalués' : 'bon évalué'}
              </small>
            </div>
            <div>
              <small>Montant restant à recevoir</small>
              <strong>{dinars(bons.reduce((t, b) => t + b.reste * b.prix_unitaire, 0))}</strong>
              <small>
                {retards.length} commande{retards.length > 1 ? 's' : ''} en retard
              </small>
            </div>
          </div>
          <section className="carte registre">
            <header className="barre">
              <h2 className="font-semibold">
                {historique ? 'Historique des prix' : 'Évaluation des fournisseurs'}
              </h2>
              <button className="lien" onClick={() => detail(!historique)}>
                {historique ? 'Évaluer les fournisseurs' : 'Historique des prix'}
              </button>
            </header>
            {historique ? (
              <Table
                key={'h' + pid + fid + jours}
                colonnes={[
                  'Date',
                  'Réception',
                  'Fournisseur',
                  'Produit',
                  'Quantité',
                  'Prix unitaire',
                  'Montant',
                ]}
                lignes={lignes.map((l) => [
                  date(l.date),
                  <button className="lien" onClick={() => ouvrir(l.reference)}>
                    {l.reference}
                  </button>,
                  nom(l.fournisseur_id),
                  articles.get(l.produit_id)?.code,
                  qte(l.quantite, articles.get(l.produit_id)?.unite_base ?? 'L'),
                  dinars(l.prix),
                  dinars(l.montant),
                ])}
              />
            ) : (
              <Table
                key={'s' + pid + fid + jours}
                colonnes={[
                  'Fournisseur',
                  'Réceptions',
                  ...(pid ? ['Prix moyen', 'Dernier prix'] : []),
                  'Montant reçu',
                  'Bons évalués',
                  'À temps',
                  'Retards en cours',
                ]}
                lignes={synthese.map((s) => [
                  s.nom,
                  s.n,
                  ...(pid
                    ? [s.prix === null ? '—' : dinars(s.prix), s.derniere ? dinars(s.derniere.prix) : '—']
                    : []),
                  <div className="montant-achat">
                    {dinars(s.valeur)}
                    <span style={{ width: (100 * s.valeur) / max + '%' }} />
                  </div>,
                  s.livrees,
                  s.taux,
                  s.retards,
                ])}
              />
            )}
          </section>
          <p className="text-sm text-slate-500">
            {pid
              ? 'Prix moyen pondéré par les quantités reçues.'
              : 'Sélectionnez un produit pour comparer les prix unitaires.'}{' '}
            La ponctualité compare la dernière réception à la date prévue des bons soldés sur la période. Les
            retards en cours couvrent toutes les commandes ouvertes.
          </p>
        </>
      )}
    </section>
  );
}
