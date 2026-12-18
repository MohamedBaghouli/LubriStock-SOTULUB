import Archiver, { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { FilePlus2, FileCheck2, Download, RefreshCw } from 'lucide-react';
import { Champ, Erreur, Formulaire, cellule } from '../components/ui';
import { Modal } from '../components/Modal';
import { api } from '../api';
import { useApi, dinars, jour, qte, exporterCsv } from '../lib';
import type { Produit, Fournisseur } from '../types';

const etats = { OUVERT: 'À examiner', ACCEPTE: 'Validé', REFUSE: 'Refusé', EXPIRE: 'Expiré' };
type Offre = {
  archive: boolean;
  autre_valideur: boolean;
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
type Props = { edition: boolean; produits: Produit[]; fournisseurs: Fournisseur[]; recharger: () => void };
const cle = (o: Offre) => o.produit_id + '-' + o.quantite;
const montant = (o: Offre) => o.quantite * o.prix_unitaire;

export default function Devis({ edition, produits, fournisseurs, recharger }: Props) {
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
  const offres = (liste.data ?? []).filter(o => !o.archive);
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
      <BarreFiltres
        label={tr("Filtres et actions des devis")}
        filtres={[
          { label: tr('Comparer les devis'), value: filtre, onChange: filtrer, hasSearch: true, options: [
            { value: '', label: tr('Tous les produits et quantités') }, ...[...groupes].map(([value, label]) => ({ value, label })),
          ] },
          { label: tr('État des devis'), value: statut, onChange: etat, options: [
            { value: '', label: tr('Tous les états') }, ...Object.entries(etats).map(([value, label]) => ({ value, label: tr(label) })),
          ] },
        ]}
        reinitialiser={filtre || statut ? () => { filtrer(''); etat(''); } : undefined}
        actions={[
          { label: tr('Actualiser les devis'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: liste.recharger },
          { label: tr('Exporter'), icon: <Download className="size-4" />, isDisabled: !lignes.length, onClick: () => exporterCsv('devis', lignes.map(o => ({
            Devis: o.reference, Fournisseur: vendeur(o), Produit: articles.get(o.produit_id)?.code, Quantité: o.quantite,
            Unité: articles.get(o.produit_id)?.unite_base, 'Prix unitaire TND': o.prix_unitaire, 'Montant TND': +montant(o).toFixed(3),
            'Délai en jours': o.delai_jours, Validité: jour(o.validite), Statut: tr(etats[o.statut]), Bon: o.commande ? 'BC-' + o.commande.id : '', Motif: o.motif_refus,
          }))) },
          edition && { label: tr('Nouveau devis'), variant: 'primary', icon: <FilePlus2 className="size-4" />, onClick: () => { produit(filtre.split('-')[0]); fournisseur(''); creer(true); } },
        ]}
      />
      <Erreur message={liste.erreur} />
      {comparaison ? (
        <div className="comparatif-achats">
          <div>
            <small>{tr("Prix le plus bas")}</small>
            <strong>
              {dinars(options[0].prix_unitaire)} /{' '}
              {articles.get(options[0].produit_id)?.unite_base === 'KG' ? 'kg' : 'L'}
            </strong>
          </div>
          <div>
            <small>{tr("Écart entre les offres")}</small>
            <strong>{dinars(montant(options[options.length - 1]) - montant(options[0]))}</strong>
          </div>
          <div>
            <small>{tr("Délai le plus court")}</small>
            <strong>{Math.min(...options.map((o) => o.delai_jours))} {tr("j")}</strong>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {tr("Sélectionnez un produit et une quantité pour comparer les offres encore valides.")}
        </p>
      )}
      <section className="carte registre">
        <TableSelection
          module="Devis" libelle={o => o.reference} actualiser={liste.recharger} admissible={o => o.statut === 'ACCEPTE'}
          attente={!liste.data && !liste.erreur}
          key={filtre + statut}
          vide={tr("Aucun devis pour cette sélection")}
          colonnes={[tr('Devis'), tr('Fournisseur'), tr('Produit'), tr('Prix unitaire'), tr('Montant'), tr('Délai'), tr('État'), '']}
          donnees={lignes}
          cellules={(o) => [
            cellule(o.reference, <div className="grid">
              <strong>{o.reference}</strong>
              <small>{tr("Validité ·")} {jour(o.validite)}</small>
            </div>),
            vendeur(o),
            libelle(o),
            cellule(o.prix_unitaire, dinars(o.prix_unitaire)),
            cellule(montant(o), <strong>{dinars(montant(o))}</strong>),
            cellule(o.delai_jours, o.delai_jours + tr(' j')),
            o.commande ? 'BC-' + o.commande.id : tr(etats[o.statut]),
            <section className="flex items-center gap-2"><button className="lien" onClick={() => examiner(o)}>
              {edition && o.statut === 'OUVERT' ? tr('Examiner') : tr('Détails')}
            </button>
                  {o.statut === 'ACCEPTE' && <Archiver module="Devis" id={o.id} libelle={o.reference} actualiser={liste.recharger} />}
                </section>,
          ]}
        />
      </section>
      {creation && (
        <Modal titre={tr("Nouveau devis")} icone={FilePlus2} fermer={() => creer(false)}>
          <Formulaire
            bouton={tr("Enregistrer")}
            action={async (v) => {
              await api('/devis', 'POST', v);
              filtrer(v.produit_id + '-' + Number(v.quantite));
              etat('');
              liste.recharger();
              creer(false);
              return tr('Devis enregistré.');
            }}
          >
            <Champ label={tr("Référence")}>
              <input className="champ" name="reference" maxLength={60} required />
            </Champ>
            <Champ label={tr("Fournisseur")}>
              <select
                className="champ"
                name="fournisseur_id"
                required
                value={fid}
                onChange={(e) => fournisseur(e.target.value)}
              >
                <option value="">{tr("Choisir…")}</option>
                {fournisseurs.filter(f => f.actif).map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.nom}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ label={tr("Produit")}>
              <select
                className="champ"
                required
                name="produit_id"
                value={pid}
                onChange={(e) => produit(e.target.value)}
              >
                <option value="">{tr("Choisir…")}</option>
                {produits
                  .filter((p) => p.actif)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.code} · {p.designation}
                    </option>
                  ))}
              </select>
            </Champ>
            <Champ label={tr('Quantité ') + (articles.get(+pid)?.unite_base ?? '')}>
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
            <Champ label={tr("Prix / unité (TND)")}>
              <input type="number" min="0" step=".001" name="prix_unitaire" className="champ" required />
            </Champ>
            <Champ label={tr("Délai en jours")}>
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
            <Champ label={tr("Valable jusqu’au")}>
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
        <Modal compacte titre={tr('Devis ') + choix.reference} icone={FileCheck2} fermer={fermer}>
          <p>
            <strong>{vendeur(choix)}</strong> · {libelle(choix)}
          </p>
          <p className="my-2">
            {dinars(choix.prix_unitaire)} {tr("par unité · Délai de")} {choix.delai_jours} {tr("j")}
          </p>
          <p>
            {tr("Valable jusqu’au")} {jour(choix.validite)} {tr("· Saisi par")} {choix.createur.nom}
          </p>
          <h3 className="section-form my-3">{tr("Total ·")} {dinars(montant(choix))}</h3>
          {edition && choix.statut === 'OUVERT' ? (
            <Formulaire
              danger={refus}
              bloque={choix.autre_valideur && !refus}
              bouton={refus ? tr('Confirmer le refus') : tr('Valider la commande')}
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
                  ? tr('Bon BC-') + r.commande_id + tr(' créé. Aucun envoi automatique.')
                  : tr('Devis refusé.');
              }}
            >
              <label className="col-span-full flex items-center gap-2">
                <input type="checkbox" checked={refus} onChange={(e) => refuser(e.target.checked)} />
                {tr("Refuser ce devis")}
              </label>
              {refus ? (
                <div className="col-span-full">
                  <Champ label={tr("Motif du refus")}>
                    <input className="champ" name="motif" required minLength={3} maxLength={300} />
                  </Champ>
                </div>
              ) : (
                <p className="col-span-full">
                  {choix.autre_valideur ? tr('Un autre gestionnaire doit valider ce devis.') : tr("La validation crée un seul bon interne pour ce devis. Les autres offres restent ouvertes.")}
                </p>
              )}
            </Formulaire>
          ) : (
            <p>
              {tr(etats[choix.statut])}
              {choix.commande && ' · BC-' + choix.commande.id}
              {choix.decideur && tr(' par ') + choix.decideur.nom + tr(' le ') + jour(choix.decision_at)}
              {choix.motif_refus && ' · ' + choix.motif_refus}
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
