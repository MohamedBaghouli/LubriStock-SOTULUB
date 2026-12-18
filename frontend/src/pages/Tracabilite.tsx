import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Download, Printer, FileText } from 'lucide-react';
import { Table, Erreur, cellule } from '../components/ui';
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
  new Date(date).toLocaleString(locale(), {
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
  if (!data || !stocks) return <p role="status">{tr("Chargement des lots…")}</p>;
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
        <Erreur message={tr("Lot introuvable dans ce dépôt.")} />
        <a className="lien" href="#/lots/trace">
          {tr("Revenir au registre")}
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
          ? tr('Plusieurs lots correspondent. Sélectionnez la référence du produit.')
          : tr('Lot introuvable. Vérifiez le numéro ou le QR du dépôt.'),
      );
  }
  return (
    <>
      <BarreFiltres
        label={tr("Recherche et filtres de traçabilité")}
        recherche={{ nom: tr('Rechercher ou scanner un lot'), placeholder: tr('Lot, produit ou QR scanné…'), valeur: mot, modifier: v => { chercher(v); signaler(''); }, onEnter: scanner }}
        filtres={[{ label: tr('Disponibilité'), value: etat, onChange: v => { filtrer(v); signaler(''); }, options: [
          { value: '', label: tr('Tous les lots') }, { value: 'stock', label: tr('En stock') }, { value: 'vide', label: tr('Épuisés') },
        ] }]}
        actions={[{ label: tr('Ouvrir la fiche'), variant: 'primary', isDisabled: !mot.trim(), onClick: scanner }]}
      />
      <Erreur message={echec} />
      <section className="carte registre">
        <Table
          key={mot + etat}
          colonnes={[tr('Lot'), tr('Produit'), tr('Fournisseur'), tr('Première réception'), tr('DLUO'), tr('Stock physique'), '']}
          lignes={lignes.map((l) => [
            cellule(l.numero_lot, <a className="lien" href={'#/lots/trace/' + l.id}>
              {l.numero_lot}
            </a>),
            cellule(l.produit.code, <div className="grid gap-1">
              <strong>{l.produit.code}</strong>
              <small>{l.produit.designation}</small>
            </div>),
            l.fournisseur?.nom ?? '—',
            cellule(l.date_reception, jour(l.date_reception)),
            cellule(l.dluo, jour(l.dluo)),
            cellule(parLot.has(l.id) ? total(parLot.get(l.id)!) : 0, parLot.has(l.id) ? qte(total(parLot.get(l.id)!), l.produit.unite_base) : tr('Épuisé')),
            <a className="lien" href={'#/lots/trace/' + l.id}>
              {tr("Fiche et QR")}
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
      <BarreFiltres
        label={tr("Actions de traçabilité du lot")}
        actions={[
          { label: tr('Registre des lots'), href: '#/lots/trace', icon: <ArrowLeft className="size-4" /> },
          { label: tr('Historique CSV'), icon: <Download className="size-4" />, isDisabled: !lignes.length, onClick: exporter },
          { label: tr('Imprimer l’étiquette'), variant: 'primary', icon: <Printer className="size-4" />, onClick: () => window.print() },
        ]}
      />
      <div className="identification-lot">
        <article className="carte etiquette-lot">
          <div>
            <div className="entete-lot">
              <img src="/sotulub/logo.png" alt="" width="36" height="36" />
              <strong>SOTULUB · Bizerte</strong>
            </div>
            <h2>{p.code}</h2>
            <p>{p.designation}</p>
            <strong>{tr("Lot")} {lot.numero_lot}</strong>
            <p>{tr('DLUO ·')} {jour(lot.dluo)}</p>
          </div>
          <QRCodeSVG
            value={url(lot.id)}
            level="M"
            marginSize={4}
            size={144}
            title={tr('Fiche du lot ') + lot.numero_lot}
          />
        </article>
        <section className="carte informations-lot">
          <div className="flex justify-between flex-wrap gap-2">
            <h2 className="font-semibold">{tr("Stock physique ·")} {qte(total(stocks), p.unite_base)}</h2>
            <a className="lien" href={'#/catalogue/documents?produit=' + p.id}>
              {tr("Documents")}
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
                    {s.reserve > 0 && ' dont ' + qte(s.reserve, s.unite) + tr(' réservés')}
                  </p>
                ))
              : tr('Lot épuisé')}
          </div>
          <div className="liens-fiches">
            {p.ft_url ? (
              <a className="lien" href={p.ft_url} target="_blank" rel="noreferrer">
                <FileText size={15} />
                {tr("Fiche technique")}
              </a>
            ) : (
              <span>{tr("Fiche technique manquante")}</span>
            )}
            {p.fds_url ? (
              <a className="lien" href={p.fds_url} target="_blank" rel="noreferrer">
                <FileText size={15} />
                {tr("Fiche de sécurité")}{p.fds_revision ? ' · ' + jour(p.fds_revision) : ''}
              </a>
            ) : (
              <span>{tr("Fiche de sécurité manquante")}</span>
            )}
          </div>
        </section>
      </div>
      {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && (
        <p className="text-sm text-slate-500 no-print">
          {tr("QR local · utilisez la douchette sur ce poste. Pour un téléphone, imprimez depuis une adresse du serveur accessible sur le réseau.")}
        </p>
      )}
      <Erreur message={erreur} />
      <section className="carte registre no-print">
        <header className="barre">
          <h2 className="font-semibold">{tr("Historique du lot ·")} {lot.numero_lot}</h2>
          <small>{tr("Du plus récent au plus ancien")}</small>
        </header>
        <Table
          attente={!data && !erreur}
          colonnes={[
            tr('Date'),
            tr('Référence'),
            tr('Opération'),
            tr('Origine → Destination'),
            tr('Quantité'),
            tr('Solde'),
            tr('Utilisateur'),
          ]}
          lignes={lignes.map((m) => [
            cellule(m.date, horodatage(m.date)),
            cellule(m.reference, <button className="lien" onClick={() => voir(m)}>
              {m.reference}
            </button>),
            typeMouvement(m),
            (m.source ??
              (m.type === 'ENTREE' ? lot.fournisseur?.nom : m.type === 'RETOUR' ? m.equipement : null) ??
              '—') +
              ' → ' +
              (m.destination ?? m.equipement ?? '—'),
            cellule(m.quantite, qte(m.quantite, m.unite)),
            cellule(m.solde, <strong>{qte(m.solde, m.unite)}</strong>),
            m.utilisateur,
          ])}
        />
      </section>
      {detail && <DetailMouvement ligne={detail} fermer={() => voir(undefined)} />}
    </section>
  );
}
