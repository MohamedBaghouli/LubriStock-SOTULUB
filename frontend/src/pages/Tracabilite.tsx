import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Download, Printer, ScanLine, FileText } from 'lucide-react';
import { Bouton, Table, Erreur } from '../components/ui';
import { DetailMouvement, typeMouvement } from '../components/DetailMouvement';
import { jour, qte, useApi, exporterCsv } from '../lib';
import type { Produit, Stock, Mouvement } from '../types';
import './tracabilite.css';

type Lot = {
  id: number;
  numero_lot: string;
  date_reception: string;
  date_fabrication: string | null;
  dluo: string | null;
  produit: Pick<
    Produit,
    'id' | 'code' | 'designation' | 'marque' | 'unite_base' | 'fds_url' | 'ft_url' | 'fds_revision'
  >;
  fournisseur: { nom: string } | null;
};
const url = (id: number) => location.origin + location.pathname + '#/lots/trace/' + id;
const total = (lignes: Stock[]) => lignes.reduce((n, l) => n + Math.round(l.quantite * 1000), 0) / 1000;
const horodatage = (date: string) =>
  new Date(date).toLocaleString('fr-FR', {
    timeZone: 'Africa/Tunis',
    dateStyle: 'short',
    timeStyle: 'short',
  });

export default function Tracabilite({ trace, stocks }: { trace: string; stocks?: Stock[] }) {
  const { data, erreur } = useApi<Lot[]>('/lots');
  const [mot, chercher] = useState('');
  const [etat, filtrer] = useState('');
  const [echec, signaler] = useState('');
  if (erreur) return <Erreur message={erreur} />;
  if (!data || !stocks) return <p role="status">Chargement des lots…</p>;
  const parLot = new Map<number, Stock[]>();
  for (const s of stocks) {
    if (!parLot.has(s.lot_id)) parLot.set(s.lot_id, []);
    parLot.get(s.lot_id)!.push(s);
  }
  if (trace) {
    const lot = data.find((l) => String(l.id) === trace);
    return lot ? (
      <Fiche lot={lot} stocks={parLot.get(lot.id) ?? []} />
    ) : (
      <>
        <Erreur message="Lot introuvable dans ce dépôt." />
        <a className="lien" href="#/lots/trace">
          Revenir au registre
        </a>
      </>
    );
  }
  const lignes = data.filter(
    (l) =>
      (!etat || (etat === 'stock') === parLot.has(l.id)) &&
      [l.numero_lot, l.produit.code, l.produit.designation, l.fournisseur?.nom]
        .join(' ')
        .toLowerCase()
        .includes(mot.trim().toLowerCase()),
  );
  function scanner() {
    const id = mot.trim().match(/#\/lots\/trace\/(\d+)$/)?.[1];
    const cible = id ? data?.find((l) => String(l.id) === id) : lignes.length === 1 ? lignes[0] : null;
    if (cible) location.hash = '/lots/trace/' + cible.id;
    else
      signaler(
        lignes.length
          ? 'Plusieurs lots correspondent. Sélectionnez la référence du produit.'
          : 'Lot introuvable. Vérifiez le numéro ou le QR du dépôt.',
      );
  }
  return (
    <>
      <form
        className="barre no-print"
        onSubmit={(e) => {
          e.preventDefault();
          scanner();
        }}
      >
        <label className="recherche">
          <ScanLine size={18} />
          <input
            type="search"
            className="champ"
            aria-label="Rechercher ou scanner un lot"
            placeholder="Lot, produit ou QR scanné…"
            value={mot}
            onChange={(e) => {
              chercher(e.target.value);
              signaler('');
            }}
          />
        </label>
        <select
          className="champ"
          value={etat}
          aria-label="Disponibilité"
          onChange={(e) => {
            filtrer(e.target.value);
            signaler('');
          }}
        >
          <option value="">Tous les lots</option>
          <option value="stock">En stock</option>
          <option value="vide">Épuisés</option>
        </select>
        <Bouton type="submit" disabled={!mot.trim()}>
          Ouvrir la fiche
        </Bouton>
      </form>
      <Erreur message={echec} />
      <section className="carte registre">
        <Table
          key={mot + etat}
          colonnes={['Lot', 'Produit', 'Fournisseur', 'Première réception', 'DLUO', 'Stock physique', '']}
          lignes={lignes.map((l) => [
            <a className="lien" href={'#/lots/trace/' + l.id}>
              {l.numero_lot}
            </a>,
            <div className="grid gap-1">
              <strong>{l.produit.code}</strong>
              <small>{l.produit.designation}</small>
            </div>,
            l.fournisseur?.nom ?? '—',
            jour(l.date_reception),
            jour(l.dluo),
            parLot.has(l.id) ? qte(total(parLot.get(l.id)!), l.produit.unite_base) : 'Épuisé',
            <a className="lien" href={'#/lots/trace/' + l.id}>
              Fiche et QR
            </a>,
          ])}
        />
      </section>
    </>
  );
}

function Fiche({ lot, stocks }: { lot: Lot; stocks: Stock[] }) {
  const p = lot.produit;
  const { data, erreur } = useApi<Mouvement[]>('/mouvements?lot_id=' + lot.id);
  const [detail, voir] = useState<Mouvement>();
  let solde = 0;
  const lignes = [...(data ?? [])]
    .reverse()
    .map((m) => {
      const variation = (Number(!!m.destination) - Number(!!m.source)) * Math.round(m.quantite * 1000);
      solde += variation;
      return { ...m, variation: variation / 1000, solde: solde / 1000 };
    })
    .reverse();
  const exporter = () =>
    exporterCsv(
      'historique-lot-' + lot.id,
      lignes.map((l) => ({
        Date: horodatage(l.date),
        Référence: l.reference,
        Opération: typeMouvement(l),
        Produit: p.code,
        Lot: l.numero_lot,
        Origine: l.source,
        Destination: l.destination ?? l.equipement,
        Quantité: l.quantite,
        Variation: l.variation,
        Solde: l.solde,
        Unité: l.unite,
        Document: l.document_ref,
        Utilisateur: l.utilisateur,
        Motif: l.motif,
      })),
    );
  return (
    <section className="fiche-lot space-y-3">
      <header className="barre no-print">
        <a className="lien inline-flex gap-2 items-center" href="#/lots/trace">
          <ArrowLeft size={16} />
          Registre des lots
        </a>
        <Bouton secondaire disabled={!lignes.length} onClick={exporter}>
          <Download size={16} />
          Historique CSV
        </Bouton>
        <Bouton onClick={() => window.print()}>
          <Printer size={16} />
          Imprimer l’étiquette
        </Bouton>
      </header>
      <div className="identification-lot">
        <article className="carte etiquette-lot">
          <div>
            <div className="entete-lot">
              <img src="/sotulub/logo.png" alt="" width="36" height="36" />
              <strong>SOTULUB · Bizerte</strong>
            </div>
            <h2>{p.code}</h2>
            <p>{p.designation}</p>
            <strong>Lot {lot.numero_lot}</strong>
            <p>DLUO · {jour(lot.dluo)}</p>
          </div>
          <QRCodeSVG
            value={url(lot.id)}
            level="M"
            marginSize={4}
            size={144}
            title={'Fiche du lot ' + lot.numero_lot}
          />
        </article>
        <section className="carte informations-lot">
          <div className="flex justify-between flex-wrap gap-2">
            <h2 className="font-semibold">Stock physique · {qte(total(stocks), p.unite_base)}</h2>
            <a className="lien" href={'#/catalogue/documents?produit=' + p.id}>
              Documents
            </a>
          </div>
          <dl className="fiche">
            {Object.entries({
              Fournisseur: lot.fournisseur?.nom ?? '—',
              Fabrication: jour(lot.date_fabrication),
              'Première réception': jour(lot.date_reception),
            }).map(([cle, val]) => (
              <div key={cle}>
                <dt>{cle}</dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
          <div>
            {stocks.length
              ? stocks.map((s) => (
                  <p key={s.id}>
                    {s.emplacement} · {s.conditionnement} · <strong>{qte(s.quantite, s.unite)}</strong>
                    {s.reserve > 0 && ' dont ' + qte(s.reserve, s.unite) + ' réservés'}
                  </p>
                ))
              : 'Lot épuisé'}
          </div>
          <div className="liens-fiches">
            {p.ft_url ? (
              <a className="lien" href={p.ft_url} target="_blank" rel="noreferrer">
                <FileText size={15} />
                Fiche technique
              </a>
            ) : (
              <span>Fiche technique manquante</span>
            )}
            {p.fds_url ? (
              <a className="lien" href={p.fds_url} target="_blank" rel="noreferrer">
                <FileText size={15} />
                Fiche de sécurité{p.fds_revision ? ' · ' + jour(p.fds_revision) : ''}
              </a>
            ) : (
              <span>Fiche de sécurité manquante</span>
            )}
          </div>
        </section>
      </div>
      {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && (
        <p className="text-sm text-slate-500 no-print">
          QR local · utilisez la douchette sur ce poste. Pour un téléphone, imprimez depuis une adresse du
          serveur accessible sur le réseau.
        </p>
      )}
      <Erreur message={erreur} />
      <section className="carte registre no-print">
        <header className="barre">
          <h2 className="font-semibold">Historique du lot · {lot.numero_lot}</h2>
          <small>Du plus récent au plus ancien</small>
        </header>
        <Table
          attente={!data && !erreur}
          colonnes={[
            'Date',
            'Référence',
            'Opération',
            'Origine → Destination',
            'Quantité',
            'Solde',
            'Utilisateur',
          ]}
          lignes={lignes.map((m) => [
            horodatage(m.date),
            <button className="lien" onClick={() => voir(m)}>
              {m.reference}
            </button>,
            typeMouvement(m),
            (m.source ??
              (m.type === 'ENTREE' ? lot.fournisseur?.nom : m.type === 'RETOUR' ? m.equipement : null) ??
              '—') +
              ' → ' +
              (m.destination ?? m.equipement ?? '—'),
            qte(m.quantite, m.unite),
            <strong>{qte(m.solde, m.unite)}</strong>,
            m.utilisateur,
          ])}
        />
      </section>
      {detail && <DetailMouvement ligne={detail} fermer={() => voir(undefined)} />}
    </section>
  );
}
