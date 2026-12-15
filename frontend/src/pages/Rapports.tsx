import Finances from './Finances';
import { DetailMouvement, typeMouvement } from '../components/DetailMouvement';
import { Printer, Download } from 'lucide-react';
import { useState } from 'react';
import { Bouton, Carte, Erreur, Table } from '../components/ui';
import { dinars, exporterCsv, jour, qte, useApi } from '../lib';
import type { Groupe, Mouvement, Produit, Stock } from '../types';

const actions = (nom: string, lignes: Record<string, unknown>[]) => (
  <>
    <Bouton secondaire disabled={!lignes.length} onClick={() => exporterCsv(nom, lignes)}>
      <Download size={16} />
      Exporter en CSV
    </Bouton>
    <Bouton secondaire onClick={() => print()}>
      <Printer size={16} />
      Imprimer
    </Bouton>
  </>
);

export default function Rapports({ onglet: vue, finances }: { onglet?: string; finances: boolean }) {
  const [detail, voir] = useState<Mouvement>();
  const onglet = vue === 'conso' || vue === 'valeur' || (vue === 'finances' && finances) ? vue : 'fiche';
  const [jours, setJours] = useState(90);
  const [produitId, setProduit] = useState('');
  const produits = useApi<Produit[]>(onglet === 'fiche' ? '/produits' : null);
  const mouvements = useApi<Mouvement[]>(
    onglet !== 'fiche' ? null : produitId ? `/mouvements?produit_id=${produitId}` : '/mouvements',
  );
  const conso = useApi<Groupe[]>(onglet === 'conso' ? '/rapports/consommation?jours=' + jours : null);
  const stocks = useApi<Stock[]>(onglet === 'valeur' ? '/stocks' : null);

  // Running balance (only meaningful for one product). A transfer does not change the total.
  let solde = 0;
  const fiche = [...(mouvements.data ?? [])].reverse().map((m) => {
    solde =
      Math.round((solde + (m.destination ? m.quantite : 0) - (m.source ? m.quantite : 0)) * 1000) / 1000;
    return { ...m, solde };
  });
  const total = (stocks.data ?? []).reduce((a, s) => a + s.valeur, 0);

  return (
    <div className="space-y-4">
      {detail && <DetailMouvement ligne={detail} fermer={() => voir(undefined)} />}
      <nav className="onglets no-print">
        {(
          [
            ['fiche', 'Fiche de stock'],
            ['conso', 'Consommation par équipement'],
            ['valeur', 'Valorisation'],
            ...(finances ? [['finances', 'Bilan mensuel']] : []),
          ] as const
        ).map(([k, t]) => (
          <button key={k} aria-pressed={k === onglet} onClick={() => (location.hash = '/rapports/' + k)}>
            {t}
          </button>
        ))}
      </nav>
      <Erreur message={mouvements.erreur || conso.erreur || stocks.erreur} />
      {onglet === 'finances' && <Finances />}
      {onglet === 'fiche' && (
        <Carte
          titre="Fiche de stock"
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
              'Prix unitaire TND': m.prix_unitaire,
              ...(produitId ? { Solde: m.solde } : {}),
            })),
          )}
        >
          <select
            aria-label="Filtrer par produit"
            className="champ mb-3"
            value={produitId}
            onChange={(e) => setProduit(e.target.value)}
          >
            <option value="">Tous les produits (500 derniers mouvements)</option>
            {produits.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.designation}
              </option>
            ))}
          </select>
          <Table
            key={produitId}
            colonnes={[
              'Date',
              'Référence',
              'Type',
              'Produit / lot',
              'Quantité',
              'Origine → Destination',
              'Utilisateur',
              ...(produitId ? ['Solde'] : []),
            ]}
            lignes={fiche.map((m) => [
              jour(m.date),
              <button className="lien" onClick={() => voir(m)}>
                {m.reference}
              </button>,
              <>
                {typeMouvement(m)}
                {m.derogation_fefo && <span> · hors FEFO</span>}
                {m.motif && <p className="text-xs text-slate-600">{m.motif}</p>}
              </>,
              `${m.code} · ${m.numero_lot}`,
              qte(m.quantite, m.unite),
              `${m.source ?? '—'} → ${m.destination ?? m.equipement ?? '—'}`,
              m.utilisateur,
              ...(produitId ? [qte(m.solde, m.unite)] : []),
            ])}
          />
        </Carte>
      )}
      {onglet === 'conso' && (
        <Carte
          titre={`Consommation nette par équipement (${jours} jours)`}
          actions={actions(
            'consommation-equipement-' + jours + 'j',
            (conso.data ?? []).map((g) => ({
              'Équipement — produit': g.nom,
              Quantité: g.quantite,
              Unité: g.unite,
              'Coût TND': Math.round(g.cout * 1000) / 1000,
            })),
          )}
        >
          <select
            className="champ mb-3 w-auto no-print"
            aria-label="Durée"
            value={jours}
            onChange={(e) => setJours(+e.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option value={n} key={n}>
                {n} derniers jours
              </option>
            ))}
          </select>
          <Table
            colonnes={['Équipement — produit', 'Quantité', 'Coût']}
            lignes={(conso.data ?? []).map((g) => [g.nom, qte(g.quantite, g.unite), dinars(g.cout)])}
          />
        </Carte>
      )}
      {onglet === 'valeur' && (
        <Carte
          titre={`Valorisation du stock · ${dinars(total)}`}
          actions={actions(
            'valorisation',
            (stocks.data ?? []).map((s) => ({
              Code: s.code,
              Produit: s.designation,
              Lot: s.numero_lot,
              Emplacement: s.emplacement,
              Quantité: s.quantite,
              Unité: s.unite,
              'Valeur TND': Math.round(s.valeur * 1000) / 1000,
              DLUO: jour(s.dluo),
            })),
          )}
        >
          <p className="mb-2 text-sm text-slate-500">
            Coût moyen pondéré par lot, arrondi pour l’affichage. Les lots expirés encore présents sont
            inclus.
          </p>
          <Table
            colonnes={['Produit', 'Lot', 'Emplacement', 'Quantité', 'Coût unitaire', 'Valeur']}
            lignes={(stocks.data ?? []).map((s) => [
              s.designation,
              s.numero_lot,
              s.emplacement,
              qte(s.quantite, s.unite),
              dinars(s.cout_unitaire),
              dinars(s.valeur),
            ])}
          />
        </Carte>
      )}
    </div>
  );
}
