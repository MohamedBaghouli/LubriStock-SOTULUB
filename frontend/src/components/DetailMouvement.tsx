import { tr } from '../i18';
import BonStock from './BonStock';
import { FileText, Printer } from 'lucide-react';
import type { Mouvement } from '../types';
import { jour, libelle, dinars, qte } from '../lib';
import { EnteteDocument } from './Marque';
import { Modal } from './Modal';
import { Bouton } from './ui';

export function typeMouvement(m: Mouvement) {
  return m.reference.startsWith('RB-') ? tr('Rebut') : m.type === 'RECEPTION' ? tr('Réception') : libelle(m.type);
}

export function DetailMouvement({ ligne: m, fermer }: { ligne: Mouvement; fermer: () => void }) {
  if (m.type === 'ENTREE' || m.type === 'SORTIE')
    return (
      <Modal icone={FileText} titre={m.type === 'ENTREE' ? tr('Réception') : tr('Sortie')} lecture fermer={fermer}>
        <BonStock reference={m.reference} />
      </Modal>
    );
  return (
    <Modal icone={FileText} titre={tr("Détail du mouvement")} lecture fermer={fermer}>
      <article className="print-area space-y-4">
        <EnteteDocument />
        <h3 className="section-form">
          {typeMouvement(m)} · {m.reference}
        </h3>
        <p>
          <a className="lien" href={'#/lots/trace/' + m.lot_id}>
            {m.code} · {m.designation}
          </a>
        </p>
        <dl className="fiche">
          {Object.entries({
            Date: jour(m.date),
            Lot: m.numero_lot,
            Quantité: qte(m.quantite, m.unite),
            'Prix unitaire': m.prix_unitaire === undefined ? null : dinars(m.prix_unitaire),
            Origine: m.source,
            Destination: m.destination,
            Équipement: m.equipement,
            Demandeur: m.demandeur,
            Document: m.document_ref,
            Commande: m.commande_id ? 'BC-' + m.commande_id : null,
            Utilisateur: m.utilisateur,
            Motif: m.motif,
            'Dérogation FEFO': m.derogation_fefo ? tr('Oui') : null,
          }).map(
            ([nom, v]) =>
              v && (
                <section key={nom}>
                  <dt>{nom}</dt>
                  <dd>{v}</dd>
                </section>
              ),
          )}
        </dl>
        <footer className="pied-modal no-print">
          <Bouton secondaire onClick={fermer}>
            {tr("Fermer")}
          </Bouton>
          <Bouton onClick={() => print()}>
            <Printer size={18} />
            {tr("Imprimer")}
          </Bouton>
        </footer>
      </article>
    </Modal>
  );
}
