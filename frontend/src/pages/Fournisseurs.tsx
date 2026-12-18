import Archiver, { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { Truck, Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Bouton, Champ, Erreur, Formulaire, cellule } from '../components/ui';
import Commandes from './Commandes';
import Devis from './Devis';
import Achats from './Achats';
import './achats.css';
import type { Commande } from '../types';
import Previsions from './Previsions';
import { useApi } from '../lib';
import type { Fournisseur, Produit, User } from '../types';

export default function Fournisseurs({
  user,
  enCours,
  section,
}: {
  user: User;
  enCours: boolean;
  section?: string;
}) {
  const fournisseurs = useApi<(Fournisseur & { archivable?: boolean })[]>('/fournisseurs?archivage=1');
  const produits = useApi<Produit[]>('/produits');
  const bons = useApi<Commande[]>('/commandes');
  const peutModifier = user.role === 'GESTIONNAIRE_STOCK';
  const analyse = peutModifier || user.role === 'ADMIN';
  const [vue, afficher] = useState(section === 'devis' ? 3 : section === 'achats' ? 4 : enCours || !analyse ? 1 : 0);
  const [ouvertes, limiter] = useState(enCours);
  const [nouveau, ouvrir] = useState(false);
  const [mot, chercher] = useState('');
  const [proposition, setProposition] = useState<{ produit: Produit; quantite: number }>();
  const [edition, setEdition] = useState<Fournisseur>();

  const champ = (name: Exclude<keyof Fournisseur, 'actif'>, label: string, type = 'text', requis = false) => (
    <Champ label={label}>
      <input
        className="champ"
        name={name}
        type={type}
        required={requis}
        min={type === 'number' ? 0 : undefined}
        defaultValue={edition?.[name] ?? ''}
      />
    </Champ>
  );

  return (
    <div className="space-y-4">
      <nav className="onglets no-print">
        {[
          analyse && tr('Besoins et prévisions'),
          tr('Commandes'),
          tr('Fournisseurs'),
          ...(analyse ? [tr('Devis'), tr('Analyse des achats')] : []),
        ].map((nom, i) => nom && (
          <button key={nom} aria-pressed={vue === i} onClick={() => { if (i === 2) fournisseurs.recharger(); afficher(i); }}>
            {nom}
          </button>
        ))}
      </nav>
      <Erreur message={bons.erreur || produits.erreur || fournisseurs.erreur} />
      {bons.data && produits.data && fournisseurs.data && (
        <>
          {vue >= 3 && !analyse && <Erreur message={tr("Accès réservé à la gestion des achats.")} />}
          {vue === 3 && analyse && (
            <Devis edition={peutModifier} produits={produits.data} fournisseurs={fournisseurs.data} recharger={bons.recharger} />
          )}
          {vue === 4 && analyse && (
            <Achats produits={produits.data} fournisseurs={fournisseurs.data} commandes={bons.data} />
          )}
          {vue === 0 && analyse && (
            <Previsions
              commander={peutModifier ? (produit, quantite) => {
                setProposition({ produit, quantite });
                afficher(1);
              } : undefined}
            />
          )}
          {vue === 1 && (
            <Commandes
              uniquementOuvertes={ouvertes}
              changerOuvertes={limiter}
              key={proposition?.produit.id ?? 0}
              commandes={ouvertes ? bons.data.filter((c) => c.reste > 0) : bons.data}
              fournisseurs={fournisseurs.data}
              produits={produits.data}
              recharger={bons.recharger}
              gestion={peutModifier}
              role={user.role}
              proposition={proposition}
              fermer={() => setProposition(undefined)}
            />
          )}
        </>
      )}
      {vue === 2 && (
        <>
          <BarreFiltres
            label={tr("Filtres et actions des fournisseurs")}
            recherche={{ nom: tr('Rechercher un fournisseur'), valeur: mot, modifier: chercher }}
            reinitialiser={mot ? () => chercher('') : undefined}
            actions={[peutModifier && { label: tr('Nouveau fournisseur'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => ouvrir(true) }]}
          />
          <section className="carte registre">
            <TableSelection
              module="Fournisseur" libelle={f => f.nom} actualiser={fournisseurs.recharger} autorise={peutModifier}
              admissible={f => !!f.archivable}
              key={mot}
              colonnes={[tr('Nom'), tr('Contact'), tr('Téléphone'), tr('E-mail'), tr('Délai'), '']}
              donnees={(fournisseurs.data ?? [])
                .filter((f) => f.actif &&
                  [f.nom, f.contact, f.telephone, f.email]
                    .join(' ')
                    .toLowerCase()
                    .includes(mot.toLowerCase()),
                )}
              cellules={(f) => [
                  f.nom,
                  f.contact ?? '—',
                  f.telephone ?? '—',
                  f.email ?? '—',
                  cellule(f.delai_livraison_jours, `${f.delai_livraison_jours} j`),
                  peutModifier && (
                    <section className="flex items-center gap-2"><Bouton secondaire onClick={() => setEdition(f)}>
                      {tr("Modifier")}
                    </Bouton>
                  <Archiver module="Fournisseur" indisponible={!f.archivable} id={f.id} libelle={f.nom} actualiser={fournisseurs.recharger} />
                </section>
                  ),
                ]}
            />
          </section>
        </>
      )}
      {peutModifier && (nouveau || edition) && (
        <Modal
          titre={edition ? `Modifier ${edition.nom}` : tr('Nouveau fournisseur')}
          icone={Truck}
          fermer={() => {
            ouvrir(false);
            setEdition(undefined);
          }}
        >
          <Formulaire
            key={edition?.id ?? 0}
            bouton={tr("Enregistrer")}
            apres={() => {
              ouvrir(false);
              setEdition(undefined);
              fournisseurs.recharger();
              produits.recharger();
            }}
            action={async (v) => {
              await api(
                edition ? `/fournisseurs/${edition.id}` : '/fournisseurs',
                edition ? 'PUT' : 'POST',
                v,
              );
            }}
          >
            {champ('nom', tr('Nom'), 'text', true)}
            {champ('contact', tr('Contact'))}
            {champ('telephone', tr('Téléphone'), 'tel')}
            {champ('email', tr('E-mail'), 'email')}
            {champ('adresse', tr('Adresse'))}
            {champ('delai_livraison_jours', tr('Délai de livraison (jours)'), 'number', true)}
          </Formulaire>
        </Modal>
      )}
    </div>
  );
}
