import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { Download, History, RefreshCw } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Erreur, Table } from '../components/ui';
import { api } from '../api';
import { exporterCsv, libelle, useApi } from '../lib';
import type { Compte } from './Utilisateurs';
import './journal.css';

const domaines: Record<string, string> = {
  Connexion: 'Connexion',
  Utilisateur: 'Compte',
  Produit: 'Produit',
  Mouvement: 'Mouvement',
  Fournisseur: 'Fournisseur',
  Commande: 'Commande',
  Devis: 'Devis',
  Inventaire: 'Inventaire',
  LigneInventaire: 'Ligne d’inventaire',
  Demande: 'Demande',
  Equipement: 'Équipement',
  Notification: 'Notification',
  Intervention: 'Intervention',
};
type Valeurs = Record<string, string | boolean | number | null> | null;
type Entree = {
  id: number;
  date: string;
  acteur: string;
  role: string | null;
  acteur_id: number | null;
  action: string;
  cible: string;
  cible_id: number | null;
  domaine: string;
  avant: Valeurs;
  apres: Valeurs;
};
type Resultat = { total: number; taille: number; lignes: Entree[] };
const format = () => new Intl.DateTimeFormat(locale(), {
  timeZone: 'Africa/Tunis',
  dateStyle: 'short',
  timeStyle: 'medium',
});
export const horodatage = (date: string) => format().format(new Date(date));
const champs: Record<string, string> = {
  role: 'Rôle',
  nom: 'Nom',
  actif: 'Actif',
  quantite: 'Quantité',
  designation: 'Désignation',
  prix_unitaire: 'Prix unitaire (TND)',
  seuil_alerte: 'Seuil d’alerte',
  equipement_id: 'Équipement',
  echeance: 'Échéance',
  produit_id: 'Produit',
  stock_securite: 'Stock de sécurité',
  categorie: 'Catégorie',
  unite_base: 'Unité',
  type: 'Type',
  statut: 'Statut',
};
const champ = (k: string) => champs[k] ? tr(champs[k]) : libelle(k.replace(/_id$/, tr(' n°')));
function valeur(k: string, v: unknown) {
  if (v == null) return '—';
  if (typeof v === 'boolean') return v ? tr('Oui') : tr('Non');
  if (
    typeof v === 'string' &&
    ['role', 'statut', 'type', 'categorie', 'type_base', 'operation', 'type_grade', 'unite_base'].includes(k)
  )
    return libelle(v);
  if (typeof v === 'string' && k.endsWith('_at') && /^\d{4}-\d\d-\d\dT/.test(v)) return horodatage(v + 'Z');
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) return v.split('-').reverse().join('/');
  return String(v);
}
function details(v: Valeurs) {
  return Object.entries(v ?? {})
    .map(([k, x]) => champ(k) + ' = ' + valeur(k, x))
    .join(' | ');
}
function Details({ ligne, fermer }: { ligne: Entree; fermer: () => void }) {
  const cles = Object.keys(ligne.apres ?? {});
  return (
    <Modal lecture titre={tr(ligne.action)} icone={History} fermer={fermer}>
      <div className="space-y-3 pt-3">
        <p>
          <strong>{ligne.acteur}</strong>
          {ligne.role && ligne.acteur !== libelle(ligne.role) && ' · ' + libelle(ligne.role)} ·{' '}
          {horodatage(ligne.date)}
        </p>
        <p>
          {tr(domaines[ligne.domaine])} {ligne.cible_id && tr('n°') + ligne.cible_id} · <strong>{ligne.cible}</strong>
        </p>
        {cles.length > 0 && (
          <section className="comparaison">
            <Table
              colonnes={[tr('Champ'), ...(ligne.avant ? [tr('Avant')] : []), tr('Après')]}
              lignes={cles.map(k => [
                champ(k),
                ...(ligne.avant ? [valeur(k, ligne.avant[k])] : []),
                valeur(k, ligne.apres?.[k]),
              ])}
              fixes={[1, 2]}
              taille={4}
            />
          </section>
        )}
      </div>
    </Modal>
  );
}
const vides = { acteur: '', domaine: '', debut: '', fin: '', recherche: '' };
export default function Journal({ comptes, initial }: { comptes: Compte[]; initial: string }) {
  const [f, filtrer] = useState({ ...vides, acteur: initial });
  const [page, aller] = useState(1);
  const [tri, trier] = useState({ id: 'date', desc: true });
  const [avantTri, memoriser] = useState<{ data: Resultat; page: number }>();
  const [ligne, ouvrir] = useState<Entree>();
  const [envoi, bloquer] = useState(false);
  const [erreur, signaler] = useState('');
  function modifier(changements: Partial<typeof f>) {
    aller(1);
    memoriser(undefined);
    signaler('');
    filtrer({ ...f, ...changements });
  }
  const url = '/journal?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const ordre = '&tri=' + tri.id + '&sens=' + (tri.desc ? 'desc' : 'asc');
  const journal = useApi<Resultat>(url + ordre + '&page=' + page);
  const attente = !journal.data && !journal.erreur;
  const precedent = attente ? avantTri : undefined;
  const data = journal.data ?? precedent?.data;
  async function exporter() {
    bloquer(true);
    signaler('');
    try {
      const result = await api<Resultat>(url + ordre + '&export=csv');
      exporterCsv(
        'LubriStock-journal',
        result.lignes.map((j) => ({
          Événement: j.id,
          'Date (Tunis)': horodatage(j.date),
          'N° utilisateur': j.acteur_id,
          Utilisateur: j.acteur,
          Rôle: j.role ? libelle(j.role) : '',
          Domaine: tr(domaines[j.domaine]),
          Action: j.action,
          'N° cible': j.cible_id,
          Cible: j.cible,
          Avant: details(j.avant),
          Après: details(j.apres),
        })),
      );
    } catch (e) {
      signaler((e as Error).message);
    } finally {
      bloquer(false);
    }
  }
  return (
    <>
      <BarreFiltres
        label={tr("Filtres et actions du journal")}
        recherche={{ nom: tr('Nom, action ou référence'), valeur: f.recherche, modifier: recherche => modifier({ recherche }) }}
        filtres={[
          { label: tr('Domaine'), value: f.domaine, onChange: domaine => modifier({ domaine }), options: [
            { value: '', label: tr('Tous les domaines') }, ...Object.entries(domaines).map(([value, label]) => ({ value, label: tr(label) })),
          ] },
          { label: tr('Utilisateur'), value: f.acteur, onChange: acteur => modifier({ acteur }), hasSearch: true, options: [
            { value: '', label: tr('Tous les utilisateurs') }, ...comptes.map(c => ({ value: String(c.id), label: `${c.nom} · n°${c.id}` })),
          ] },
        ]}
        dates={[
          { label: tr('Du'), value: f.debut, onChange: debut => modifier({ debut }) },
          { label: tr('Au'), value: f.fin, onChange: fin => modifier({ fin }) },
        ]}
        reinitialiser={() => { modifier(vides); if (initial) location.hash = '/utilisateurs/journal'; }}
        actions={[
          { label: tr('Actualiser le journal'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: journal.recharger },
          { label: tr('Exporter CSV'), icon: <Download className="size-4" />, isDisabled: !data?.total || envoi, isLoading: envoi, onClick: exporter },
        ]}
      />
      <section className="carte registre">

        <Erreur message={journal.erreur || erreur} />
        <Table
          colonnes={[tr('Date et heure'), tr('Utilisateur'), tr('Domaine'), tr('Action'), tr('Référence'), '']}
          attente={attente}
          nom="événement"
          serveur={{
            champs: ['date', 'acteur', 'domaine', 'action', 'cible'], tri,
            page: precedent?.page ?? page, total: data?.total ?? 0, taille: data?.taille ?? 10,
            aller: n => { memoriser(undefined); aller(n); },
            trier: nouveau => {
              if (journal.data) memoriser({ data: journal.data, page });
              aller(1);
              trier(nouveau);
            },
          }}
          vide={tr("Aucun événement pour ces critères")}
          lignes={(data?.lignes ?? []).map((j) => [
            horodatage(j.date),
            <div className="grid">
              <strong>{j.acteur}</strong>
              {j.role && j.acteur !== libelle(j.role) && <small>{libelle(j.role)}</small>}
            </div>,
            tr(domaines[j.domaine]),
            <span className={j.action === 'Connexion refusée' ? 'text-red-700 font-medium' : ''}>
              {tr(j.action)}
            </span>,
            j.cible,
            <button className="lien" onClick={() => ouvrir(j)}>
              {tr("Détails")}
            </button>,
          ])}
        />
      </section>
      {ligne && <Details ligne={ligne} fermer={() => ouvrir(undefined)} />}
    </>
  );
}
