import { Archive, UserRoundX } from 'lucide-react';
import { type ComponentProps, useState } from 'react';
import { tr } from '../i18';
import { api } from '../api';
import { Confirmer, Modal, notifier } from './Modal';
import { Champ, Formulaire, Table } from './ui';
import type { Cible } from './ui/data-table';

type Module = 'Produit' | 'Equipement' | 'Fournisseur' | 'Demande' | 'Commande' | 'Inventaire' | 'Intervention' | 'Devis';
const restrictions = {
  Produit: 'Les produits en stock ou liés à une opération en cours sont exclus de l’archivage.',
  Equipement: 'Les équipements liés à une opération en cours sont exclus de l’archivage.',
  Fournisseur: 'Les fournisseurs liés à un produit actif ou à une opération en cours sont exclus de l’archivage.',
  Demande: 'Seules les demandes livrées peuvent être archivées.',
  Commande: 'Seules les commandes livrées peuvent être archivées.',
  Inventaire: 'Seuls les inventaires validés peuvent être archivés.',
  Intervention: 'Seules les interventions réalisées peuvent être archivées.',
  Devis: 'Seuls les devis acceptés peuvent être archivés.',
  Utilisateur: 'Votre compte est exclu de la désactivation.',
};
type Props = { indisponible?: boolean; module: Module; id: number; libelle: string; actualiser: () => void };

export default function Archiver({ indisponible, module, id, libelle, actualiser }: Props) {
  return <Action module={module} elements={[{id, libelle, disponible:!indisponible}]} actualiser={actualiser} />;
}

function Action({ module, elements, actualiser, groupe = false }: {
  module: Module | 'Utilisateur'; elements: Cible[]; actualiser: () => void; groupe?: boolean;
}) {
  // Figer les cibles pendant la confirmation, même si la liste est actualisée.
  const [cibles, ouvrir] = useState<Cible[]>();
  const comptes = module === 'Utilisateur';
  const label = tr(comptes ? 'Désactiver' : 'Archiver');
  const Icone = comptes ? UserRoundX : Archive;
  const titre = groupe ? label + ' (' + elements.length + ')' : label + ' · ' + elements[0].libelle;
  const bloque = !groupe && !elements[0].disponible;
  const fermer = () => ouvrir(undefined);
  return <>
    <button type="button" className={groupe ? 'action-avis' : 'outil'} disabled={bloque} aria-label={titre}
      title={bloque ? tr(restrictions[module]) : titre}
      onClick={() => ouvrir(elements)}>
      <Icone size={17} />{groupe && titre}
    </button>
    {cibles && (comptes
      ? <Confirmer danger titre={tr('Désactiver la sélection ?')} fermer={fermer} bouton={label}
          texte={cibles.map(c => c.libelle).join(', ') + ' · ' + tr('Les comptes seront archivés et les sessions révoquées.')}
          action={async () => {
            await api('/utilisateurs/desactiver', 'POST', { ids:cibles.map(c => c.id) });
            actualiser();
            notifier(tr('Accès mis à jour.'));
          }} />
      : <Modal compacte titre={groupe ? label + ' (' + cibles.length + ')' : titre} icone={Archive} fermer={fermer}>
          <Formulaire bouton={label} confirmation={false} apres={() => { fermer(); actualiser(); }}
            action={async ({motif}) => {
              const cible = groupe ? { ids:cibles.map(c => c.id) } : { id:cibles[0].id };
              await api('/archives', 'POST', { module, ...cible, motif });
              return tr(groupe ? 'Sélection archivée.' : 'Élément archivé.');
            }}>
            {groupe && <ul className="max-h-36 overflow-y-auto list-disc pl-5">
              {cibles.map(c => <li key={c.id}>{c.libelle}</li>)}
            </ul>}
            <p>{tr(groupe
              ? 'Le même motif sera appliqué à toute la sélection. Si un élément est indisponible, aucun ne sera archivé.'
              : 'Cet élément quittera les listes courantes. Son historique sera conservé.')}</p>
            <Champ label={tr('Motif de l’archivage')}>
              <textarea className="champ" required name="motif" rows={3} minLength={3} maxLength={500} />
            </Champ>
          </Formulaire>
        </Modal>)}
  </>;
}

type Liste = ComponentProps<typeof Table>;
type ListeSelection<T> = Omit<Liste, 'lignes' | 'selection'> & {
  module: Module | 'Utilisateur';
  donnees: T[];
  cellules: (ligne: T) => Liste['lignes'][number];
  libelle: (ligne: T) => string;
  admissible?: (ligne: T) => boolean;
  autorise?: boolean;
  actualiser: () => void;
};

export function TableSelection<T extends { id:number }>({
  donnees, cellules, module, libelle, admissible, autorise = true, actualiser, ...props
}: ListeSelection<T>) {
  return <Table {...props} lignes={donnees.map(cellules)} selection={autorise ? {
    elements: donnees.map(l => ({ id:l.id, libelle:libelle(l), disponible:admissible?.(l) ?? true })),
    actions: (elements, annuler) => {
      const cibles = elements.filter(e => e.disponible);
      return <>
        {cibles.length > 0 && <Action groupe module={module} elements={cibles}
          actualiser={() => { annuler(); actualiser(); }} />}
        {cibles.length < elements.length && <small role="status">{tr(restrictions[module])}</small>}
      </>;
    },
  } : undefined} />;
}
