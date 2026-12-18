import Archiver, { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { ShoppingCart, Plus, Printer } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import { EnteteDocument } from '../components/Marque';
import { useState } from 'react';
import { api } from '../api';
import { Bouton, Carte, Champ, Formulaire, Table, cellule } from '../components/ui';
import { dinars, jour, qte } from '../lib';
import type { Commande, Fournisseur, Produit, Role } from '../types';

type Props = {
  uniquementOuvertes?: boolean;
  changerOuvertes?: (value: boolean) => void;
  commandes: Commande[];
  produits: Produit[];
  fournisseurs: Fournisseur[];
  gestion: boolean;
  role: Role;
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
}: Omit<Props, 'commandes' | 'gestion' | 'role'>) {
  const [pid, setPid] = useState(proposition?.produit.id ?? 0);
  const [quantite, setQuantite] = useState(String(proposition?.quantite ?? ''));
  const [prix, setPrix] = useState(String(proposition?.produit.prix_unitaire ?? ''));
  const produit = produits.find((p) => p.id === pid);
  return (
    <Modal titre={tr("Nouvelle commande")} icone={ShoppingCart} fermer={fermer}>
      <Formulaire
        bouton={tr("Valider la commande")}
        action={async (v) => {
          const c = await api<Commande>('/commandes', 'POST', v);
          setPid(0);
          setPrix('');
          setQuantite('');
          recharger();
          fermer();
          return tr('Bon BC-') + c.id + tr(' enregistré. Aucun envoi automatique au fournisseur.');
        }}
      >
        <Champ label={tr("Produit")}>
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
            <option value="">{tr("Choisir…")}</option>
            {produits
              .filter((p) => p.actif)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.designation}
                </option>
              ))}
          </select>
        </Champ>
        <Champ label={tr("Fournisseur")}>
          <select
            className="champ"
            key={pid}
            name="fournisseur_id"
            required
            defaultValue={produit?.fournisseur_id ?? ''}
          >
            <option value="">{tr("Choisir…")}</option>
            {fournisseurs.filter(f => f.actif).map((f) => (
              <option key={f.id} value={f.id}>
                {f.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label={`${tr('Quantité')} ${produit?.unite_base ?? ''}`}>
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
        <Champ label={tr("Prix / unité (TND)")}>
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
        <Champ label={tr("Livraison prévue")}>
          <input
            className="champ"
            type="date"
            name="livraison_prevue"
            min={new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date())}
          />
        </Champ>
        <p className="self-end py-3 text-sm font-semibold">{tr("Total estimé ·")} {dinars(+quantite * +prix)}</p>
        <label className="col-span-full flex gap-2 items-center text-sm">
          <input type="checkbox" required />
          {tr("Je confirme cette commande. Sans date, le délai fournisseur s’applique.")}
        </label>
      </Formulaire>
    </Modal>
  );
}

export default function Commandes(props: Props) {
  const [ouvert, setOuvert] = useState(!!props.proposition);
  const [annulation, annuler] = useState<Commande>();
  const [selection, setSelection] = useState<number>();
  const [retards, limiter] = useState(new URLSearchParams(location.hash.split('?')[1]).get('retard') === '1');
  const c = props.commandes.find((x) => x.id === selection);
  const fermer = () => {
    setOuvert(false);
    props.fermer();
  };
  return (
    <>
      {annulation && (
        <Confirmer
          titre={tr('Annuler le solde de BC-') + annulation.id}
          danger
          bouton={tr("Annuler le solde")}
          texte={
            tr('Le solde de ') +
            qte(annulation.reste, annulation.produit.unite_base) +
            tr(' sera annulé. Les réceptions enregistrées seront conservées.')
          }
          fermer={() => {
            setSelection(annulation.id);
            annuler(undefined);
          }}
          action={async () => {
            await api('/commandes/' + annulation.id + '/annuler', 'POST');
            props.recharger();
            notifier(tr('Solde annulé.'));
          }}
        />
      )}

      {ouvert && props.gestion && <Edition {...props} fermer={fermer} />}
      <Carte titre={tr("Bons de commande")}>
        <BarreFiltres
          label={tr("Filtres et actions des commandes")}
          cases={[
            ...(props.changerOuvertes ? [{ label: tr('Commandes à réceptionner uniquement'), value: !!props.uniquementOuvertes, onChange: props.changerOuvertes }] : []),
            { label: `${tr('Livraisons en retard')} (${props.commandes.filter(b => b.reste > 0 && Number(b.retard) > 0).length})`, value: retards, onChange: limiter },
          ]}
          actions={[props.gestion && { label: tr('Nouvelle commande'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => setOuvert(true) }]}
        />
        <TableSelection
          key={String(retards) + props.uniquementOuvertes} module="Commande" autorise={props.role !== 'MAGASINIER'} libelle={b => 'BC-' + b.id} actualiser={props.recharger}
          admissible={b => b.statut === 'LIVREE'}
          colonnes={[tr('Bon'), tr('Fournisseur'), tr('Produit'), tr('Commandé'), tr('Reçu'), tr('Reste'), tr('État'), tr('Actions')]}
          donnees={props.commandes.filter(b => !b.archive)
            .filter((b) => !retards || (b.reste > 0 && Number(b.retard) > 0))}
          cellules={(b) => [
              'BC-' + b.id,
              b.fournisseur.nom,
              b.produit.code,
              cellule(b.quantite, qte(b.quantite, b.produit.unite_base)),
              cellule(b.recu, qte(b.recu, b.produit.unite_base)),
              cellule(b.reste, qte(b.reste, b.produit.unite_base)),
              cellule(tr(etats[b.statut]), <div className="grid gap-1">
                {tr(etats[b.statut])}
                {b.reste > 0 && b.livraison_prevue && <small>{tr("Prévu le")} {jour(b.livraison_prevue)}</small>}
                {Number(b.retard) > 0 && (
                  <small className="text-red-700">
                    {b.reste > 0 ? tr('Retard') : tr('Livré en retard')} · {b.retard} {tr("j")}
                  </small>
                )}
              </div>),
              <div className="flex gap-2">
                <Bouton secondaire onClick={() => setSelection(b.id)}>
                  {tr("Détail")}
                </Bouton>
                {props.role !== 'MAGASINIER' && b.statut === 'LIVREE' && <Archiver module="Commande" id={b.id} libelle={'BC-' + b.id} actualiser={props.recharger} />}
                {props.role !== 'ADMIN' && b.reste > 0 && (
                  <a className="btn" href={'#/mouvements/reception/' + b.id}>
                    {tr("Recevoir")}
                  </a>
                )}
              </div>,
            ]}
        />
      </Carte>
      {c && (
        <Modal
          lecture
          titre={tr('Détail du bon BC-') + c.id}
          icone={ShoppingCart}
          fermer={() => setSelection(undefined)}
        >
          <div className="print-area space-y-3">
            <EnteteDocument />
            <h2 className="font-bold">
              {tr("Bon de commande BC-")}{c.id} · {jour(c.created_at)}
            </h2>
            <p>
              {c.fournisseur.nom} · {c.createur.nom} · {tr(etats[c.statut])}
              {c.devis && tr(' · Devis ') + c.devis.reference}
              {c.livraison_prevue && tr(' · Livraison prévue le ') + jour(c.livraison_prevue)}
            </p>
            <Table
              colonnes={[tr('Produit'), tr('Quantité'), ...(c.prix_unitaire === undefined ? [] : [tr('Prix unitaire'), tr('Total prévu')])]}
              lignes={[
                [
                  c.produit.designation,
                  cellule(c.quantite, qte(c.quantite, c.produit.unite_base)),
                  ...(c.prix_unitaire === undefined ? [] : [
                    cellule(c.prix_unitaire, dinars(c.prix_unitaire)),
                    cellule(c.quantite * c.prix_unitaire, dinars(c.quantite * c.prix_unitaire)),
                  ]),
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
                {tr("Imprimer")}
              </Bouton>
              {props.gestion && c.reste > 0 && (
                <Bouton
                  className="btn-danger"
                  onClick={() => {
                    setSelection(undefined);
                    annuler(c);
                  }}
                >
                  {tr("Annuler le solde")}
                </Bouton>
              )}
              <Bouton secondaire onClick={() => setSelection(undefined)}>
                {tr("Fermer")}
              </Bouton>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
