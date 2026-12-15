import { ShoppingCart, Plus, Printer } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import { EnteteDocument } from '../components/Marque';
import { useState } from 'react';
import { api } from '../api';
import { Bouton, Carte, Champ, Formulaire, Table } from '../components/ui';
import { dinars, jour, qte } from '../lib';
import type { Commande, Fournisseur, Produit } from '../types';

type Props = {
  commandes: Commande[];
  produits: Produit[];
  fournisseurs: Fournisseur[];
  gestion: boolean;
  recharger: () => void;
  proposition?: { produit: Produit; quantite: number };
  fermer: () => void;
};
const etats = { OUVERTE: 'À recevoir', PARTIELLE: 'Partielle', LIVREE: 'Livrée', ANNULEE: 'Solde annulé' };

export function Edition({
  produits,
  fournisseurs,
  proposition,
  recharger,
  fermer,
}: Omit<Props, 'commandes' | 'gestion'>) {
  const [pid, setPid] = useState(proposition?.produit.id ?? 0);
  const [quantite, setQuantite] = useState(String(proposition?.quantite ?? ''));
  const [prix, setPrix] = useState(String(proposition?.produit.prix_unitaire ?? ''));
  const produit = produits.find((p) => p.id === pid);
  return (
    <Modal titre="Nouvelle commande" icone={ShoppingCart} fermer={fermer}>
      <Formulaire
        bouton="Valider la commande"
        action={async (v) => {
          const c = await api<Commande>('/commandes', 'POST', v);
          setPid(0);
          setPrix('');
          setQuantite('');
          recharger();
          fermer();
          return 'Bon BC-' + c.id + ' enregistré. Aucun envoi automatique au fournisseur.';
        }}
      >
        <Champ label="Produit">
          <select
            name="produit_id"
            required
            className="champ"
            value={pid || ''}
            onChange={(e) => {
              const p = produits.find((x) => x.id === +e.target.value);
              setPid(p?.id ?? 0);
              setPrix(String(p?.prix_unitaire ?? ''));
              setQuantite('');
            }}
          >
            <option value="">Choisir…</option>
            {produits
              .filter((p) => p.actif)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.designation}
                </option>
              ))}
          </select>
        </Champ>
        <Champ label="Fournisseur">
          <select
            className="champ"
            key={pid}
            name="fournisseur_id"
            required
            defaultValue={produit?.fournisseur_id ?? ''}
          >
            <option value="">Choisir…</option>
            {fournisseurs.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label={`Quantité ${produit?.unite_base ?? ''}`}>
          <input
            className="champ"
            type="number"
            step=".001"
            min=".001"
            name="quantite"
            required
            value={quantite}
            onChange={(e) => setQuantite(e.target.value)}
          />
        </Champ>
        <Champ label="Prix / unité (TND)">
          <input
            className="champ"
            type="number"
            step=".001"
            min="0"
            name="prix_unitaire"
            required
            value={prix}
            onChange={(e) => setPrix(e.target.value)}
          />
        </Champ>
        <Champ label="Livraison prévue">
          <input
            className="champ"
            type="date"
            name="livraison_prevue"
            min={new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date())}
          />
        </Champ>
        <p className="self-end py-3 text-sm font-semibold">Total estimé · {dinars(+quantite * +prix)}</p>
        <label className="col-span-full flex gap-2 items-center text-sm">
          <input type="checkbox" required />
          Je confirme cette commande. Sans date, le délai fournisseur s’applique.
        </label>
      </Formulaire>
    </Modal>
  );
}

export default function Commandes(props: Props) {
  const [ouvert, setOuvert] = useState(!!props.proposition);
  const [annulation, annuler] = useState<Commande>();
  const [selection, setSelection] = useState<number>();
  const [retards, limiter] = useState(false);
  const c = props.commandes.find((x) => x.id === selection);
  const fermer = () => {
    setOuvert(false);
    props.fermer();
  };
  return (
    <>
      {annulation && (
        <Confirmer
          titre={'Annuler le solde de BC-' + annulation.id}
          danger
          bouton="Annuler le solde"
          texte={
            'Le solde de ' +
            qte(annulation.reste, annulation.produit.unite_base) +
            ' sera annulé. Les réceptions enregistrées seront conservées.'
          }
          fermer={() => {
            setSelection(annulation.id);
            annuler(undefined);
          }}
          action={async () => {
            await api('/commandes/' + annulation.id + '/annuler', 'POST');
            props.recharger();
            notifier('Solde annulé.');
          }}
        />
      )}

      {ouvert && props.gestion && <Edition {...props} fermer={fermer} />}
      <Carte
        titre="Bons de commande"
        actions={
          props.gestion && (
            <Bouton onClick={() => setOuvert(true)}>
              <Plus size={18} />
              Nouvelle commande
            </Bouton>
          )
        }
      >
        <label className="flex items-center gap-2 mb-3 text-sm">
          <input type="checkbox" checked={retards} onChange={(e) => limiter(e.target.checked)} />
          Livraisons en retard ({props.commandes.filter((b) => b.reste > 0 && Number(b.retard) > 0).length})
        </label>
        <Table
          colonnes={['Bon', 'Fournisseur', 'Produit', 'Commandé', 'Reçu', 'Reste', 'État', 'Actions']}
          lignes={props.commandes
            .filter((b) => !retards || (b.reste > 0 && Number(b.retard) > 0))
            .map((b) => [
              'BC-' + b.id,
              b.fournisseur.nom,
              b.produit.code,
              qte(b.quantite, b.produit.unite_base),
              qte(b.recu, b.produit.unite_base),
              qte(b.reste, b.produit.unite_base),
              <div className="grid gap-1">
                {etats[b.statut]}
                {b.reste > 0 && b.livraison_prevue && <small>Prévu le {jour(b.livraison_prevue)}</small>}
                {Number(b.retard) > 0 && (
                  <small className="text-red-700">
                    {b.reste > 0 ? 'Retard' : 'Livré en retard'} · {b.retard} j
                  </small>
                )}
              </div>,
              <div className="flex gap-2">
                <Bouton secondaire onClick={() => setSelection(b.id)}>
                  Détail
                </Bouton>
                {b.reste > 0 && (
                  <a className="btn" href={'#/mouvements/reception/' + b.id}>
                    Recevoir
                  </a>
                )}
              </div>,
            ])}
        />
      </Carte>
      {c && (
        <Modal
          lecture
          titre={'Détail du bon BC-' + c.id}
          icone={ShoppingCart}
          fermer={() => setSelection(undefined)}
        >
          <div className="print-area space-y-3">
            <EnteteDocument />
            <h2 className="font-bold">
              Bon de commande BC-{c.id} · {jour(c.created_at)}
            </h2>
            <p>
              {c.fournisseur.nom} · {c.createur.nom} · {etats[c.statut]}
              {c.devis && ' · Devis ' + c.devis.reference}
              {c.livraison_prevue && ' · Livraison prévue le ' + jour(c.livraison_prevue)}
            </p>
            <Table
              colonnes={['Produit', 'Quantité', 'Prix unitaire', 'Total prévu']}
              lignes={[
                [
                  c.produit.designation,
                  qte(c.quantite, c.produit.unite_base),
                  dinars(c.prix_unitaire),
                  dinars(c.quantite * c.prix_unitaire),
                ],
              ]}
            />
            {c.receptions.map((r) => (
              <p key={r.reference}>
                {r.reference} · BL {r.document_ref} · {qte(+r.quantite, c.produit.unite_base)}
              </p>
            ))}
            <div className="flex flex-wrap gap-2 no-print">
              <Bouton onClick={() => print()}>
                <Printer size={17} />
                Imprimer
              </Bouton>
              {props.gestion && c.reste > 0 && (
                <Bouton
                  className="btn-danger"
                  onClick={() => {
                    setSelection(undefined);
                    annuler(c);
                  }}
                >
                  Annuler le solde
                </Bouton>
              )}
              <Bouton secondaire onClick={() => setSelection(undefined)}>
                Fermer
              </Bouton>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
