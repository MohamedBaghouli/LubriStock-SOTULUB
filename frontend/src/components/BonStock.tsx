import { tr, locale } from '../i18';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Bouton, Erreur } from './ui';
import { EnteteDocument } from './Marque';
import { dinars, jour, qte, useApi } from '../lib';
import type { Mouvement } from '../types';
import './bon-stock.css';

export default function BonStock({ reference }: { reference: string }) {
  const { data, erreur } = useApi<Mouvement[]>('/mouvements?reference=' + encodeURIComponent(reference));
  const [page, choisir] = useState(0);
  if (erreur) return <Erreur message={erreur} />;
  if (!data) return <p role="status">{tr("Préparation du bon…")}</p>;
  const m = data[0];
  if (!m) return <Erreur message={tr("Bon introuvable.")} />;
  const entree = m.type === 'ENTREE';
  const total = data.reduce((n, l) => n + Math.round(l.quantite * 1000), 0) / 1000;
  const cout = data.reduce<number | null>((somme, l) =>
    somme === null || l.prix_unitaire === undefined ? null : somme + l.quantite * l.prix_unitaire, 0);
  const date = new Date(m.date).toLocaleString(locale(), {
    timeZone: 'Africa/Tunis',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return (
    <article className="print-area bon-stock">
      <EnteteDocument />
      <header>
        <h3>
          {entree ? tr('Bon de réception') : tr('Bon de sortie')} · {reference}
        </h3>
        <time>{date}</time>
      </header>
      <div className="donnees-bon">
        <div>
          <small>{entree ? tr('Fournisseur') : tr('Équipement')}</small>
          <strong>{entree ? m.fournisseur : m.equipement}</strong>
        </div>
        <div>
          <small>{entree ? tr('Bon de livraison') : tr('Demandeur')}</small>
          <strong>{entree ? m.document_ref : m.demandeur}</strong>
        </div>
        <div>
          <small>{tr("Enregistré par")}</small>
          <strong>{m.utilisateur}</strong>
        </div>
        {m.commande_id && (
          <div>
            <small>{tr("Commande")}</small>
            <strong>BC-{m.commande_id}</strong>
          </div>
        )}
        {!entree && m.document_ref && (
          <div>
            <small>{tr("Demande")}</small>
            <strong>{m.document_ref}</strong>
          </div>
        )}
      </div>
      <p>
        <strong>{m.code}</strong> · {m.designation}
      </p>
      {m.motif && <p>{tr("Motif")} · {m.motif}</p>}
      <div className="lignes-bon">
        <div className="entete-bon">
          <span>{tr("Lot · DLUO")}</span>
          <span>{tr("Emplacement")}</span>
          <span>{tr("Quantité")}</span>
          {cout !== null && <span>{tr("Prix unitaire")}</span>}
        </div>
        {data.map((l, i) => (
          <div key={l.id} className={i === page ? 'visible-bon' : 'autre-bon'}>
            <span>
              {location.hash === '#/lots/trace/' + l.lot_id ? (
                <strong>{l.numero_lot}</strong>
              ) : (
                <a className="lien" href={'#/lots/trace/' + l.lot_id}>
                  {l.numero_lot}
                </a>
              )}
              <small>{tr('DLUO ·')} {jour(l.dluo)}</small>
            </span>
            <span>
              {l.destination ?? l.source}
              <small>{l.conditionnement}</small>
            </span>
            <span data-label={tr('Quantité')}>{qte(l.quantite, l.unite)}</span>
            {cout !== null && l.prix_unitaire !== undefined && <span data-label={tr('Prix unitaire')}>{dinars(l.prix_unitaire)}</span>}
          </div>
        ))}
      </div>
      {m.derogation_fefo && <p>{tr("Dérogation FEFO ·")} {m.motif}</p>}
      <div className="total-bon">
        <span>{tr("Total ·")} {qte(total, m.unite)}</span>
        {cout !== null && <strong>{dinars(cout)}</strong>}
      </div>
      <div className="visas-bon">
        <div>{tr("Visa du magasinier")}</div>
        <div>{entree ? tr('Visa du livreur') : tr('Visa du demandeur')}</div>
      </div>
      <footer className="pied-modal no-print">
        {data.length > 1 && (
          <div className="pagination">
            <button
              type="button"
              disabled={!page}
              aria-label={tr("Ligne précédente")}
              onClick={() => choisir(page - 1)}
            >
              ‹
            </button>
            <small>
              {tr("Ligne")} {page + 1}/{data.length}
            </small>
            <button
              type="button"
              disabled={page === data.length - 1}
              aria-label={tr("Ligne suivante")}
              onClick={() => choisir(page + 1)}
            >
              ›
            </button>
          </div>
        )}
        <Bouton onClick={() => window.print()}>
          <Printer size={16} />
          {tr("Imprimer")}
        </Bouton>
      </footer>
    </article>
  );
}
