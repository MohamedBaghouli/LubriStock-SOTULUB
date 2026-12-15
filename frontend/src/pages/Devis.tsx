import { useState } from 'react';
import { FilePlus2, FileCheck2, Download, RefreshCw } from 'lucide-react';
import { Bouton, Champ, Erreur, Formulaire, Table } from '../components/ui';
import { Modal } from '../components/Modal';
import { api } from '../api';
import { useApi, dinars, jour, qte, exporterCsv } from '../lib';
import type { Produit, Fournisseur } from '../types';

const etats = { OUVERT: 'À examiner', ACCEPTE: 'Validé', REFUSE: 'Refusé', EXPIRE: 'Expiré' };
type Offre = {
  id: number;
  reference: string;
  produit_id: number;
  fournisseur_id: number;
  quantite: number;
  prix_unitaire: number;
  delai_jours: number;
  validite: string;
  statut: keyof typeof etats;
  commande: { id: number } | null;
  motif_refus: string | null;
  createur: { nom: string };
  decideur: { nom: string } | null;
  decision_at: string | null;
};
type Props = { produits: Produit[]; fournisseurs: Fournisseur[]; recharger: () => void };
const cle = (o: Offre) => o.produit_id + '-' + o.quantite;
const montant = (o: Offre) => o.quantite * o.prix_unitaire;

export default function Devis({ produits, fournisseurs, recharger }: Props) {
  const liste = useApi<Offre[]>('/devis', true);
  const [filtre, filtrer] = useState('');
  const [statut, etat] = useState('');
  const [creation, creer] = useState(false);
  const [pid, produit] = useState('');
  const [fid, fournisseur] = useState('');
  const [choix, examiner] = useState<Offre>();
  const [refus, refuser] = useState(false);
  const articles = new Map(produits.map((p) => [p.id, p]));
  const societes = new Map(fournisseurs.map((f) => [f.id, f]));
  const libelle = (o: Offre) =>
    articles.get(o.produit_id)?.code + ' · ' + qte(o.quantite, articles.get(o.produit_id)?.unite_base ?? 'L');
  const vendeur = (o: Offre) => societes.get(o.fournisseur_id)?.nom;
  const offres = liste.data ?? [];
  const groupes = new Map(offres.map((o) => [cle(o), libelle(o)]));
  const lignes = offres.filter((o) => (!filtre || cle(o) === filtre) && (!statut || o.statut === statut));
  if (filtre)
    lignes.sort(
      (a, b) =>
        Number(b.statut === 'OUVERT') - Number(a.statut === 'OUVERT') ||
        a.prix_unitaire - b.prix_unitaire ||
        a.delai_jours - b.delai_jours,
    );
  const options = lignes.filter((o) => o.statut === 'OUVERT');
  const comparaison = filtre && options.length > 1;
  const fermer = () => {
    examiner(undefined);
    refuser(false);
  };
  return (
    <section className="space-y-3">
      <div className="barre filtres-devis">
        <select
          className="champ"
          aria-label="Comparer les devis"
          value={filtre}
          onChange={(e) => filtrer(e.target.value)}
        >
          <option value="">Tous les produits et quantités</option>
          {[...groupes].map(([k, nom]) => (
            <option value={k} key={k}>
              {nom}
            </option>
          ))}
        </select>
        <select
          className="champ"
          aria-label="État des devis"
          value={statut}
          onChange={(e) => etat(e.target.value)}
        >
          <option value="">Tous les états</option>
          {Object.entries(etats).map(([k, nom]) => (
            <option value={k} key={k}>
              {nom}
            </option>
          ))}
        </select>
        <button className="outil" aria-label="Actualiser les devis" onClick={liste.recharger}>
          <RefreshCw />
        </button>
        <Bouton
          secondaire
          disabled={!lignes.length}
          onClick={() =>
            exporterCsv(
              'devis',
              lignes.map((o) => ({
                Devis: o.reference,
                Fournisseur: vendeur(o),
                Produit: articles.get(o.produit_id)?.code,
                Quantité: o.quantite,
                Unité: articles.get(o.produit_id)?.unite_base,
                'Prix unitaire TND': o.prix_unitaire,
                'Montant TND': +montant(o).toFixed(3),
                'Délai en jours': o.delai_jours,
                Validité: jour(o.validite),
                Statut: etats[o.statut],
                Bon: o.commande ? 'BC-' + o.commande.id : '',
                Motif: o.motif_refus,
              })),
            )
          }
        >
          <Download size={16} />
          Exporter
        </Bouton>
        <Bouton
          onClick={() => {
            produit(filtre.split('-')[0]);
            fournisseur('');
            creer(true);
          }}
        >
          <FilePlus2 size={16} />
          Nouveau devis
        </Bouton>
      </div>
      <Erreur message={liste.erreur} />
      {comparaison ? (
        <div className="comparatif-achats">
          <div>
            <small>Prix le plus bas</small>
            <strong>
              {dinars(options[0].prix_unitaire)} /{' '}
              {articles.get(options[0].produit_id)?.unite_base === 'KG' ? 'kg' : 'L'}
            </strong>
          </div>
          <div>
            <small>Écart entre les offres</small>
            <strong>{dinars(montant(options[options.length - 1]) - montant(options[0]))}</strong>
          </div>
          <div>
            <small>Délai le plus court</small>
            <strong>{Math.min(...options.map((o) => o.delai_jours))} j</strong>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          Sélectionnez un produit et une quantité pour comparer les offres encore valides.
        </p>
      )}
      <section className="carte registre">
        <Table
          attente={!liste.data && !liste.erreur}
          key={filtre + statut}
          vide="Aucun devis pour cette sélection"
          colonnes={['Devis', 'Fournisseur', 'Produit', 'Prix unitaire', 'Montant', 'Délai', 'État', '']}
          lignes={lignes.map((o) => [
            <div className="grid">
              <strong>{o.reference}</strong>
              <small>Validité · {jour(o.validite)}</small>
            </div>,
            vendeur(o),
            libelle(o),
            dinars(o.prix_unitaire),
            <strong>{dinars(montant(o))}</strong>,
            o.delai_jours + ' j',
            o.commande ? 'BC-' + o.commande.id : etats[o.statut],
            <button className="lien" onClick={() => examiner(o)}>
              {o.statut === 'OUVERT' ? 'Examiner' : 'Détails'}
            </button>,
          ])}
        />
      </section>
      {creation && (
        <Modal titre="Nouveau devis" icone={FilePlus2} fermer={() => creer(false)}>
          <Formulaire
            bouton="Enregistrer"
            action={async (v) => {
              await api('/devis', 'POST', v);
              filtrer(v.produit_id + '-' + Number(v.quantite));
              etat('');
              liste.recharger();
              creer(false);
              return 'Devis enregistré.';
            }}
          >
            <Champ label="Référence">
              <input className="champ" name="reference" maxLength={60} required />
            </Champ>
            <Champ label="Fournisseur">
              <select
                className="champ"
                name="fournisseur_id"
                required
                value={fid}
                onChange={(e) => fournisseur(e.target.value)}
              >
                <option value="">Choisir…</option>
                {fournisseurs.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.nom}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ label="Produit">
              <select
                className="champ"
                required
                name="produit_id"
                value={pid}
                onChange={(e) => produit(e.target.value)}
              >
                <option value="">Choisir…</option>
                {produits
                  .filter((p) => p.actif)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.code} · {p.designation}
                    </option>
                  ))}
              </select>
            </Champ>
            <Champ label={'Quantité ' + (articles.get(+pid)?.unite_base ?? '')}>
              <input
                type="number"
                min=".001"
                step=".001"
                max="10000000"
                name="quantite"
                className="champ"
                defaultValue={filtre.split('-')[1]}
                required
              />
            </Champ>
            <Champ label="Prix / unité (TND)">
              <input type="number" min="0" step=".001" name="prix_unitaire" className="champ" required />
            </Champ>
            <Champ label="Délai en jours">
              <input
                key={fid}
                type="number"
                min="0"
                max="3650"
                name="delai_jours"
                className="champ"
                required
                defaultValue={societes.get(+fid)?.delai_livraison_jours}
              />
            </Champ>
            <Champ label="Valable jusqu’au">
              <input
                type="date"
                name="validite"
                className="champ"
                required
                min={new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis' }).format(new Date())}
              />
            </Champ>
          </Formulaire>
        </Modal>
      )}
      {choix && (
        <Modal compacte titre={'Devis ' + choix.reference} icone={FileCheck2} fermer={fermer}>
          <p>
            <strong>{vendeur(choix)}</strong> · {libelle(choix)}
          </p>
          <p className="my-2">
            {dinars(choix.prix_unitaire)} par unité · Délai de {choix.delai_jours} j
          </p>
          <p>
            Valable jusqu’au {jour(choix.validite)} · Saisi par {choix.createur.nom}
          </p>
          <h3 className="section-form my-3">Total · {dinars(montant(choix))}</h3>
          {choix.statut === 'OUVERT' ? (
            <Formulaire
              danger={refus}
              bouton={refus ? 'Confirmer le refus' : 'Valider la commande'}
              action={async (v) => {
                const r = await api<{ commande_id: number | null }>(
                  '/devis/' + choix.id + '/decision',
                  'POST',
                  refus ? { action: 'refuser', motif: v.motif } : { action: 'valider' },
                );
                fermer();
                liste.recharger();
                recharger();
                return r.commande_id
                  ? 'Bon BC-' + r.commande_id + ' créé. Aucun envoi automatique.'
                  : 'Devis refusé.';
              }}
            >
              <label className="col-span-full flex items-center gap-2">
                <input type="checkbox" checked={refus} onChange={(e) => refuser(e.target.checked)} />
                Refuser ce devis
              </label>
              {refus ? (
                <div className="col-span-full">
                  <Champ label="Motif du refus">
                    <input className="champ" name="motif" required minLength={3} maxLength={300} />
                  </Champ>
                </div>
              ) : (
                <p className="col-span-full">
                  La validation crée un seul bon interne pour ce devis. Les autres offres restent ouvertes.
                </p>
              )}
            </Formulaire>
          ) : (
            <p>
              {etats[choix.statut]}
              {choix.commande && ' · BC-' + choix.commande.id}
              {choix.decideur && ' par ' + choix.decideur.nom + ' le ' + jour(choix.decision_at)}
              {choix.motif_refus && ' · ' + choix.motif_refus}
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
