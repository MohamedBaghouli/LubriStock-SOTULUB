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
  if (!data) return <p role="status">Préparation du bon…</p>;
  const m = data[0];
  if (!m) return <Erreur message="Bon introuvable." />;
  const entree = m.type === 'ENTREE';
  const total = data.reduce((n, l) => n + Math.round(l.quantite * 1000), 0) / 1000;
  const cout = data.reduce((n, l) => n + l.quantite * l.prix_unitaire, 0);
  const date = new Date(m.date).toLocaleString('fr-FR', {
    timeZone: 'Africa/Tunis',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return (
    <article className="print-area bon-stock">
      <EnteteDocument />
      <header>
        <h3>
          {entree ? 'Bon de réception' : 'Bon de sortie'} · {reference}
        </h3>
        <time>{date}</time>
      </header>
      <div className="donnees-bon">
        <div>
          <small>{entree ? 'Fournisseur' : 'Équipement'}</small>
          <strong>{entree ? m.fournisseur : m.equipement}</strong>
        </div>
        <div>
          <small>{entree ? 'Bon de livraison' : 'Demandeur'}</small>
          <strong>{entree ? m.document_ref : m.demandeur}</strong>
        </div>
        <div>
          <small>Enregistré par</small>
          <strong>{m.utilisateur}</strong>
        </div>
        {m.commande_id && (
          <div>
            <small>Commande</small>
            <strong>BC-{m.commande_id}</strong>
          </div>
        )}
        {!entree && m.document_ref && (
          <div>
            <small>Demande</small>
            <strong>{m.document_ref}</strong>
          </div>
        )}
      </div>
      <p>
        <strong>{m.code}</strong> · {m.designation}
      </p>
      <div className="lignes-bon">
        <div className="entete-bon">
          <span>Lot · DLUO</span>
          <span>Emplacement</span>
          <span>Quantité</span>
          <span>Prix unitaire</span>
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
              <small>DLUO · {jour(l.dluo)}</small>
            </span>
            <span>
              {l.destination ?? l.source}
              <small>{l.conditionnement}</small>
            </span>
            <span>{qte(l.quantite, l.unite)}</span>
            <span>{dinars(l.prix_unitaire)}</span>
          </div>
        ))}
      </div>
      {m.derogation_fefo && <p>Dérogation FEFO · {m.motif}</p>}
      <div className="total-bon">
        <span>Total · {qte(total, m.unite)}</span>
        <strong>{dinars(cout)}</strong>
      </div>
      <div className="visas-bon">
        <div>Visa du magasinier</div>
        <div>{entree ? 'Visa du livreur' : 'Visa du demandeur'}</div>
      </div>
      <footer className="pied-modal no-print">
        {data.length > 1 && (
          <div className="pagination">
            <button
              type="button"
              disabled={!page}
              aria-label="Ligne précédente"
              onClick={() => choisir(page - 1)}
            >
              ‹
            </button>
            <small>
              Ligne {page + 1}/{data.length}
            </small>
            <button
              type="button"
              disabled={page === data.length - 1}
              aria-label="Ligne suivante"
              onClick={() => choisir(page + 1)}
            >
              ›
            </button>
          </div>
        )}
        <Bouton onClick={() => window.print()}>
          <Printer size={16} />
          Imprimer
        </Bouton>
      </footer>
    </article>
  );
}
