import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import BonStock from '../components/BonStock';
import { Modal } from '../components/Modal';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Table, Erreur, cellule } from '../components/ui';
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
const date = (d: string) => new Date(d).toLocaleDateString(locale(), { timeZone: 'Africa/Tunis' });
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
  const nom = (id: number | null) => vendeurs.get(id ?? 0) ?? tr('Non renseigné');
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
        <Modal lecture icone={FileText} titre={tr("Réception")} fermer={() => ouvrir('')}>
          <BonStock reference={bon} />
        </Modal>
      )}
      <BarreFiltres
        label={tr("Filtres et actions des achats")}
        filtres={[
          { label: tr('Période des achats'), value: jours, onChange: v => periode(+v), options: [30, 90, 365].map(n => ({ value: String(n), label: tr('{n} derniers jours', { n }) })) },
          { label: tr('Produit acheté'), value: pid, onChange: filtrer, hasSearch: true, options: [
            { value: '', label: tr('Tous les produits') }, ...produits.map(p => ({ value: String(p.id), label: `${p.code} · ${p.designation}` })),
          ] },
          { label: tr('Fournisseur des achats'), value: fid, onChange: selectionner, hasSearch: true, options: [
            { value: '', label: tr('Tous les fournisseurs') }, ...fournisseurs.map(f => ({ value: String(f.id), label: f.nom })),
          ] },
        ]}
        reinitialiser={pid || fid ? () => { filtrer(''); selectionner(''); } : undefined}
        actions={[
          { label: tr('Exporter'), icon: <Download className="size-4" />, isDisabled: historique ? !lignes.length : !synthese.length, onClick: exporter },
          { label: tr('Imprimer les achats'), icon: <Printer className="size-4" />, isDisabled: !data, onClick: () => window.print() },
        ]}
      />
      <Erreur message={erreur} />
      {data && (
        <>
          <h2 className="font-semibold">
            {tr("Achats sur")} {jours} {tr("jours ·")} {pid ? articles.get(+pid)?.code : tr('Tous les produits')}
            {fid ? ' · ' + nom(+fid) : ''}
          </h2>
          <div className="comparatif-achats">
            <div>
              <small>{tr("Valeur réceptionnée")}</small>
              <strong>{dinars(somme(lignes))}</strong>
              <small>
                {lignes.length} {tr(lignes.length > 1 ? 'réceptions' : 'réception')}
              </small>
            </div>
            <div>
              <small>{tr("Livraisons à temps")}</small>
              <strong>{taux(mesures)}</strong>
              <small>
                {mesures.length} {mesures.length > 1 ? tr('bons évalués') : tr('bon évalué')}
              </small>
            </div>
            <div>
              <small>{tr("Montant restant à recevoir")}</small>
              <strong>{dinars(bons.reduce((t, b) => t + b.reste * (b.prix_unitaire ?? 0), 0))}</strong>
              <small>
                {retards.length} {tr(retards.length > 1 ? 'commandes' : 'commande')} {tr("en retard")}
              </small>
            </div>
          </div>
          <section className="carte registre">
            <header className="barre">
              <h2 className="font-semibold">
                {historique ? tr('Historique des prix') : tr('Évaluation des fournisseurs')}
              </h2>
              <button className="lien" onClick={() => detail(!historique)}>
                {historique ? tr('Évaluer les fournisseurs') : tr('Historique des prix')}
              </button>
            </header>
            {historique ? (
              <Table
                key={'h' + pid + fid + jours}
                colonnes={[
                  tr('Date'),
                  tr('Réception'),
                  tr('Fournisseur'),
                  tr('Produit'),
                  tr('Quantité'),
                  tr('Prix unitaire'),
                  tr('Montant'),
                ]}
                lignes={lignes.map((l) => [
                  cellule(l.date, date(l.date)),
                  cellule(l.reference, <button className="lien" onClick={() => ouvrir(l.reference)}>
                    {l.reference}
                  </button>),
                  nom(l.fournisseur_id),
                  articles.get(l.produit_id)?.code,
                  cellule(l.quantite, qte(l.quantite, articles.get(l.produit_id)?.unite_base ?? 'L')),
                  cellule(l.prix, dinars(l.prix)),
                  cellule(l.montant, dinars(l.montant)),
                ])}
              />
            ) : (
              <Table
                key={'s' + pid + fid + jours}
                colonnes={[
                  tr('Fournisseur'),
                  tr('Réceptions'),
                  ...(pid ? [tr('Prix moyen'), tr('Dernier prix')] : []),
                  tr('Montant reçu'),
                  tr('Bons évalués'),
                  tr('À temps'),
                  tr('Retards en cours'),
                ]}
                lignes={synthese.map((s) => [
                  s.nom,
                  s.n,
                  ...(pid
                    ? [cellule(s.prix, s.prix === null ? '—' : dinars(s.prix)), cellule(s.derniere?.prix, s.derniere ? dinars(s.derniere.prix) : '—')]
                    : []),
                  cellule(s.valeur, <div className="montant-achat">
                    {dinars(s.valeur)}
                    <span style={{ width: (100 * s.valeur) / max + '%' }} />
                  </div>),
                  s.livrees,
                  s.taux,
                  s.retards,
                ])}
              />
            )}
          </section>
          <p className="text-sm text-slate-500">
            {pid
              ? tr('Prix moyen pondéré par les quantités reçues.')
              : tr('Sélectionnez un produit pour comparer les prix unitaires.')}{' '}
            {tr("La ponctualité compare la dernière réception à la date prévue des bons soldés sur la période. Les retards en cours couvrent toutes les commandes ouvertes.")}
          </p>
        </>
      )}
    </section>
  );
}
