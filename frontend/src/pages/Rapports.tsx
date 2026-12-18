import { tr } from '../i18';
import BarreFiltres, { type ActionFiltre } from '../components/BarreFiltres';
import Finances from './Finances';
import { DetailMouvement, typeMouvement } from '../components/DetailMouvement';
import { Printer, Download } from 'lucide-react';
import { useState } from 'react';
import { Carte, Erreur, Table, cellule } from '../components/ui';
import { dinars, exporterCsv, jour, qte, useApi } from '../lib';
import { ecartComptage, type Resume, type Detail } from './Inventaire';
import type { Groupe, Mouvement, Produit, Stock } from '../types';

const actions = (nom: string, lignes: Record<string, unknown>[]): ActionFiltre[] => [
  { label: tr('Exporter en CSV'), icon: <Download className="size-4" />, isDisabled: !lignes.length, onClick: () => exporterCsv(nom, lignes) },
  { label: tr('Imprimer'), icon: <Printer className="size-4" />, onClick: () => print() },
];

export default function Rapports({ onglet: vue, gestion }: { onglet?: string; gestion: boolean }) {
  const [detail, voir] = useState<Mouvement>();
  const onglet = vue === 'conso' || (gestion && (vue === 'valeur' || vue === 'finances' || vue === 'stocks' || vue === 'ecarts'))
    ? vue : 'fiche';
  const [jours, setJours] = useState(90);
  const [produitId, setProduit] = useState('');
  const produits = useApi<Produit[]>(onglet === 'fiche' ? '/produits' : null);
  const mouvements = useApi<Mouvement[]>(
    onglet !== 'fiche' ? null : produitId ? `/mouvements?produit_id=${produitId}` : '/mouvements',
  );
  const conso = useApi<Groupe[]>(onglet === 'conso' ? '/rapports/consommation?jours=' + jours : null);
  const stocks = useApi<Stock[]>(onglet === 'valeur' || onglet === 'stocks' ? '/stocks' : null);

  // Running balance (only meaningful for one product). A transfer does not change the total.
  let solde = 0;
  const fiche = [...(mouvements.data ?? [])].reverse().map((m) => {
    solde =
      Math.round((solde + (m.destination ? m.quantite : 0) - (m.source ? m.quantite : 0)) * 1000) / 1000;
    return { ...m, solde };
  });
  const total = (stocks.data ?? []).reduce((a, s) => a + (s.valeur ?? 0), 0);

  return (
    <section className="space-y-4 min-w-0 wrap-anywhere">
      {detail && <DetailMouvement ligne={detail} fermer={() => voir(undefined)} />}
      <nav className="onglets no-print">
        {(
          [
            ['fiche', tr('Fiche de stock')],
            ['conso', tr('Consommation par équipement')],
            ...(gestion ? [
              ['stocks', tr('Stocks et lots')], ['ecarts', tr('Écarts d’inventaire')],
              ['valeur', tr('Valorisation')], ['finances', tr('Bilan mensuel')],
            ] : []),
          ] as const
        ).map(([k, t]) => (
          <button key={k} aria-pressed={k === onglet} onClick={() => (location.hash = '/rapports/' + k)}>
            {t}
          </button>
        ))}
      </nav>
      <Erreur message={mouvements.erreur || conso.erreur || stocks.erreur} />
      {onglet === 'finances' && <Finances />}
      {onglet === 'ecarts' && <Ecarts />}
      {onglet === 'stocks' && !stocks.erreur && <EtatStocks lignes={stocks.data} />}
      {onglet === 'fiche' && (
        <Carte titre={tr("Fiche de stock")}>
          <BarreFiltres
            label={tr("Filtres et actions de la fiche de stock")}
            filtres={[{ label: tr('Filtrer par produit'), value: produitId, onChange: setProduit, hasSearch: true, options: [
              { value: '', label: tr('Tous les produits (500 derniers mouvements)') }, ...(produits.data ?? []).map(p => ({ value: String(p.id), label: `${p.code} — ${p.designation}` })),
            ] }]}
            actions={actions(
              'fiche-de-stock',
              fiche.map((m) => ({
                Date: jour(m.date),
                Référence: m.reference,
                Type: m.type,
                Produit: m.code,
                Lot: m.numero_lot,
                Quantité: m.quantite,
                Unité: m.unite,
                Origine: m.source,
                Destination: m.destination,
                Équipement: m.equipement,
                Document: m.document_ref,
                Utilisateur: m.utilisateur,
                Motif: m.motif,
                Commande: m.commande_id ? 'BC-' + m.commande_id : '',
                ...(gestion && { 'Prix unitaire TND': m.prix_unitaire }),
                ...(produitId ? { Solde: m.solde } : {}),
              })),
            )}
          />
          <Table
            key={produitId}
            colonnes={[
              tr('Date'),
              tr('Référence'),
              tr('Type'),
              tr('Produit / lot'),
              tr('Quantité'),
              tr('Origine → Destination'),
              tr('Utilisateur'),
              ...(produitId ? [tr('Solde')] : []),
            ]}
            lignes={fiche.map((m) => [
              cellule(m.date, jour(m.date)),
              cellule(m.reference, <button className="lien" onClick={() => voir(m)}>
                {m.reference}
              </button>),
              cellule(typeMouvement(m), <>
                {typeMouvement(m)}
                {m.derogation_fefo && <span> {tr("· hors FEFO")}</span>}
                {m.motif && <p className="text-xs text-slate-600">{m.motif}</p>}
              </>),
              `${m.code} · ${m.numero_lot}`,
              cellule(m.quantite, qte(m.quantite, m.unite)),
              `${m.source ?? '—'} → ${m.destination ?? m.equipement ?? '—'}`,
              m.utilisateur,
              ...(produitId ? [cellule(m.solde, qte(m.solde, m.unite))] : []),
            ])}
          />
        </Carte>
      )}
      {onglet === 'conso' && (
        <Carte titre={tr('Consommation nette par équipement ({n} jours)', { n: jours })}>
          <BarreFiltres
            label={tr("Filtres et actions de la consommation")}
            filtres={[{ label: tr('Durée'), value: jours, onChange: v => setJours(+v), options: [7, 30, 90].map(n => ({ value: String(n), label: tr('{n} derniers jours', { n }) })) }]}
            actions={actions(
              'consommation-equipement-' + jours + 'j',
              (conso.data ?? []).map((g) => ({
                'Équipement — produit': g.nom,
                Quantité: g.quantite,
                Unité: g.unite,
                ...(gestion && g.cout !== undefined && { 'Coût TND': Math.round(g.cout * 1000) / 1000 }),
              })),
            )}
          />
          <Table
            colonnes={[tr('Équipement — produit'), tr('Quantité'), ...(gestion ? [tr('Coût')] : [])]}
            lignes={(conso.data ?? []).map((g) => [g.nom, cellule(g.quantite, qte(g.quantite, g.unite)), ...(gestion ? [g.cout === undefined ? '—' : cellule(g.cout, dinars(g.cout))] : [])])}
          />
        </Carte>
      )}
      {onglet === 'valeur' && (
        <Carte titre={`${tr('Valorisation du stock')} · ${dinars(total)}`}>
          <BarreFiltres
            label={tr("Actions de valorisation du stock")}
            filtres={[]}
            actions={actions(
              'valorisation',
              (stocks.data ?? []).map((s) => ({
                Code: s.code,
                Produit: s.designation,
                Lot: s.numero_lot,
                Emplacement: s.emplacement,
                Quantité: s.quantite,
                Unité: s.unite,
                'Valeur TND': s.valeur === undefined ? '' : Math.round(s.valeur * 1000) / 1000,
                DLUO: jour(s.dluo),
              })),
            )}
          />
          <p className="mb-2 text-sm text-slate-500">
            {tr("Coût moyen pondéré par lot, arrondi pour l’affichage. Les lots expirés encore présents sont inclus.")}
          </p>
          <Table
            colonnes={[tr('Produit'), tr('Lot'), tr('Emplacement'), tr('Quantité'), tr('Coût unitaire'), tr('Valeur')]}
            lignes={(stocks.data ?? []).map((s) => [
              s.designation,
              s.numero_lot,
              s.emplacement,
              cellule(s.quantite, qte(s.quantite, s.unite)),
              s.cout_unitaire === undefined ? '—' : cellule(s.cout_unitaire, dinars(s.cout_unitaire)),
              s.valeur === undefined ? '—' : cellule(s.valeur, dinars(s.valeur)),
            ])}
          />
        </Carte>
      )}
    </section>
  );
}

function EtatStocks({ lignes }: { lignes?: Stock[] }) {
  const [mot, chercher] = useState('');
  const stocks = (lignes ?? []).filter(s =>
    [s.code, s.designation, s.numero_lot, s.emplacement].join(' ').toLowerCase().includes(mot.trim().toLowerCase()));
  return <Carte titre={tr('Stocks et lots')}>
    <BarreFiltres label={tr('Stocks et lots')}
      recherche={{ nom: tr('Lot, produit ou emplacement'), valeur: mot, modifier: chercher }}
      actions={actions('stocks-lots', stocks.map(s => ({
        Code:s.code, Produit:s.designation, Lot:s.numero_lot, Emplacement:s.emplacement, DLUO:jour(s.dluo),
        Quantité:s.quantite, Réservé:s.reserve, Libre:s.statut === 'EXPIRE' ? 0 : s.libre, Unité:s.unite,
      })))} />
    <Table key={mot} attente={!lignes}
      colonnes={['Produit','Lot','Emplacement','DLUO','Quantité','Réservé','Stock libre'].map(t => tr(t))}
      lignes={stocks.map(s => {
        const libre = s.statut === 'EXPIRE' ? 0 : s.libre;
        return [
          s.code + ' · ' + s.designation,
          cellule(s.numero_lot, <a className="lien" href={'#/lots/trace/' + s.lot_id}>{s.numero_lot}</a>),
          s.emplacement, cellule(s.dluo, jour(s.dluo)), cellule(s.quantite, qte(s.quantite, s.unite)),
          cellule(s.reserve, qte(s.reserve, s.unite)), cellule(libre, qte(libre, s.unite)),
        ];
      })} />
  </Carte>;
}

function Ecarts() {
  const [choix, choisir] = useState('');
  const liste = useApi<Resume[]>('/inventaires');
  const feuilles = (liste.data ?? []).filter(i => !i.archive && i.statut !== 'ANNULE');
  const feuille = feuilles.find(i => String(i.id) === choix) ?? feuilles[0];
  const detail = useApi<Detail>(feuille ? '/inventaires/' + feuille.id : null);
  const lignes = (detail.data?.lignes ?? []).map(l => {
    const theorique = Math.round((l.theorique_pleins * l.contenance + l.theorique_entame) * 1000) / 1000;
    const ecart = ecartComptage(l);
    const compte = ecart === null ? null : Math.round((theorique + ecart) * 1000) / 1000;
    return { ...l, theorique, compte, ecart };
  });
  const erreur = liste.erreur || detail.erreur;
  const statut: Record<string, string> = { BROUILLON:'Brouillon', SOUMIS:'À valider', VALIDE:'Validé' };
  return <Carte titre={tr('Écarts d’inventaire') + (feuille ? ' · #' + feuille.id : '')}>
    <Erreur message={erreur} />
    {feuille && <p className="mb-3 text-sm wrap-anywhere">
      {feuille.libelle} · {jour(feuille.created_at)} · {tr(statut[feuille.statut] ?? feuille.statut)}
    </p>}
    {feuille && <BarreFiltres label={tr('Écarts d’inventaire')}
      filtres={[{ label:tr('Inventaire'), value:String(feuille.id), onChange:choisir, hasSearch:true,
        options:feuilles.map(i => ({value:String(i.id), label:'#' + i.id + ' · ' + jour(i.created_at) + ' · ' + i.libelle})) }]}
      actions={actions('ecarts-inventaire-' + feuille.id, lignes.map(l => ({
        Inventaire:feuille.libelle, Code:l.code, Lot:l.numero_lot, Emplacement:l.emplacement,
        Théorique:l.theorique, Compté:l.compte, Écart:l.ecart, Unité:l.unite,
      })))} />}
    <Table key={feuille?.id} attente={!erreur && (!liste.data || (!!feuille && !detail.data))}
      colonnes={['Produit','Lot','Emplacement','Théorique','Compté','Écart'].map(t => tr(t))}
      lignes={lignes.map(l => [
        l.code + ' · ' + l.designation, l.numero_lot, l.emplacement,
        cellule(l.theorique, qte(l.theorique,l.unite)),
        cellule(l.compte, l.compte === null ? '—' : qte(l.compte,l.unite)),
        cellule(l.ecart, l.ecart === null ? '—' : qte(l.ecart,l.unite)),
      ])} />
  </Carte>;
}
