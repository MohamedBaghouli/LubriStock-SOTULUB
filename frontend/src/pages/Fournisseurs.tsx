import { Truck, Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Recherche, Bouton, Champ, Erreur, Formulaire, Table } from '../components/ui';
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
  const fournisseurs = useApi<Fournisseur[]>('/fournisseurs');
  const produits = useApi<Produit[]>('/produits');
  const bons = useApi<Commande[]>('/commandes');
  const [vue, afficher] = useState(section === 'devis' ? 3 : section === 'achats' ? 4 : enCours ? 1 : 0);
  const [ouvertes, limiter] = useState(enCours);
  const [nouveau, ouvrir] = useState(false);
  const [mot, chercher] = useState('');
  const [proposition, setProposition] = useState<{ produit: Produit; quantite: number }>();
  const [edition, setEdition] = useState<Fournisseur>();
  const peutModifier = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';

  const champ = (name: keyof Fournisseur, label: string, type = 'text', requis = false) => (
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
          'Besoins et prévisions',
          'Commandes',
          'Fournisseurs',
          ...(peutModifier ? ['Devis', 'Analyse des achats'] : []),
        ].map((nom, i) => (
          <button key={nom} aria-pressed={vue === i} onClick={() => afficher(i)}>
            {nom}
          </button>
        ))}
      </nav>
      <Erreur message={bons.erreur || produits.erreur || fournisseurs.erreur} />
      {bons.data && produits.data && fournisseurs.data && (
        <>
          {vue >= 3 && !peutModifier && <Erreur message="Accès réservé à la gestion des achats." />}
          {vue === 3 && peutModifier && (
            <Devis produits={produits.data} fournisseurs={fournisseurs.data} recharger={bons.recharger} />
          )}
          {vue === 4 && peutModifier && (
            <Achats produits={produits.data} fournisseurs={fournisseurs.data} commandes={bons.data} />
          )}
          {vue === 0 && (
            <Previsions
              commander={
                peutModifier
                  ? (produit, quantite) => {
                      setProposition({ produit, quantite });
                      afficher(1);
                    }
                  : undefined
              }
            />
          )}
          {vue === 1 && (
            <label className="flex gap-2 items-center text-sm">
              <input type="checkbox" checked={ouvertes} onChange={(e) => limiter(e.target.checked)} />
              Commandes à réceptionner uniquement
            </label>
          )}
          {vue === 1 && (
            <Commandes
              key={proposition?.produit.id ?? 0}
              commandes={ouvertes ? bons.data.filter((c) => c.reste > 0) : bons.data}
              fournisseurs={fournisseurs.data}
              produits={produits.data}
              recharger={bons.recharger}
              gestion={peutModifier}
              proposition={proposition}
              fermer={() => setProposition(undefined)}
            />
          )}
        </>
      )}
      {vue === 2 && (
        <>
          <section className="barre">
            <Recherche nom="Rechercher un fournisseur" valeur={mot} modifier={chercher} />
            {peutModifier && (
              <Bouton onClick={() => ouvrir(true)}>
                <Plus size={18} />
                Nouveau fournisseur
              </Bouton>
            )}
          </section>
          <section className="carte registre">
            <Table
              key={mot}
              colonnes={['Nom', 'Contact', 'Téléphone', 'E-mail', 'Délai', '']}
              lignes={(fournisseurs.data ?? [])
                .filter((f) =>
                  [f.nom, f.contact, f.telephone, f.email]
                    .join(' ')
                    .toLowerCase()
                    .includes(mot.toLowerCase()),
                )
                .map((f) => [
                  f.nom,
                  f.contact ?? '—',
                  f.telephone ?? '—',
                  f.email ?? '—',
                  `${f.delai_livraison_jours} j`,
                  peutModifier && (
                    <Bouton secondaire onClick={() => setEdition(f)}>
                      Modifier
                    </Bouton>
                  ),
                ])}
            />
          </section>
        </>
      )}
      {peutModifier && (nouveau || edition) && (
        <Modal
          titre={edition ? `Modifier ${edition.nom}` : 'Nouveau fournisseur'}
          icone={Truck}
          fermer={() => {
            ouvrir(false);
            setEdition(undefined);
          }}
        >
          <Formulaire
            key={edition?.id ?? 0}
            bouton="Enregistrer"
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
            {champ('nom', 'Nom', 'text', true)}
            {champ('contact', 'Contact')}
            {champ('telephone', 'Téléphone', 'tel')}
            {champ('email', 'E-mail', 'email')}
            {champ('adresse', 'Adresse')}
            {champ('delai_livraison_jours', 'Délai de livraison (jours)', 'number', true)}
          </Formulaire>
        </Modal>
      )}
    </div>
  );
}
