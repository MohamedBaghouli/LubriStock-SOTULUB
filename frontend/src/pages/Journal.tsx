import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, History, RefreshCw, RotateCcw } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Bouton, Erreur, Recherche, Table } from '../components/ui';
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
const format = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Tunis',
  dateStyle: 'short',
  timeStyle: 'medium',
});
export const horodatage = (date: string) => format.format(new Date(date));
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
const champ = (k: string) => champs[k] ?? libelle(k.replace(/_id$/, ' n°'));
function valeur(k: string, v: unknown) {
  if (v == null) return '—';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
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
  const [page, choisir] = useState(0);
  const cles = Object.keys(ligne.apres ?? {});
  const pages = Math.ceil(cles.length / 4);
  return (
    <Modal lecture titre={ligne.action} icone={History} fermer={fermer}>
      <div className="space-y-3 pt-3">
        <p>
          <strong>{ligne.acteur}</strong>
          {ligne.role && ligne.acteur !== libelle(ligne.role) && ' · ' + libelle(ligne.role)} ·{' '}
          {horodatage(ligne.date)}
        </p>
        <p>
          {domaines[ligne.domaine]} {ligne.cible_id && 'n°' + ligne.cible_id} · <strong>{ligne.cible}</strong>
        </p>
        {cles.length > 0 && (
          <div className="comparaison">
            <div>
              <b>Champ</b>
              {ligne.avant && <b>Avant</b>}
              <b>Après</b>
            </div>
            {cles.slice(page * 4, page * 4 + 4).map((k) => (
              <div key={k}>
                <strong>{champ(k)}</strong>
                {ligne.avant && <span>{valeur(k, ligne.avant[k])}</span>}
                <span>{valeur(k, ligne.apres?.[k])}</span>
              </div>
            ))}
          </div>
        )}
        {pages > 1 && <Pagination page={page + 1} pages={pages} aller={(n) => choisir(n - 1)} />}
      </div>
    </Modal>
  );
}
function Pagination({
  page,
  pages,
  aller,
  total,
}: {
  page: number;
  pages: number;
  aller: (p: number) => void;
  total?: number;
}) {
  return (
    <footer className="pagination">
      {total !== undefined && (
        <small>
          {total} événement{total > 1 ? 's' : ''}
        </small>
      )}
      <button disabled={page === 1} aria-label="Page précédente" onClick={() => aller(page - 1)}>
        <ChevronLeft size={18} />
      </button>
      <span className="text-sm">
        Page {page} sur {pages}
      </span>
      <button disabled={page >= pages} aria-label="Page suivante" onClick={() => aller(page + 1)}>
        <ChevronRight size={18} />
      </button>
    </footer>
  );
}
const vides = { acteur: '', domaine: '', debut: '', fin: '', recherche: '' };
export default function Journal({ comptes, initial }: { comptes: Compte[]; initial: string }) {
  const [f, filtrer] = useState({ ...vides, acteur: initial });
  const [page, aller] = useState(1);
  const [ligne, ouvrir] = useState<Entree>();
  const [envoi, bloquer] = useState(false);
  const [erreur, signaler] = useState('');
  function modifier(changements: Partial<typeof f>) {
    aller(1);
    signaler('');
    filtrer({ ...f, ...changements });
  }
  const url = '/journal?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const journal = useApi<Resultat>(url + '&page=' + page, true);
  const { data } = journal;
  async function exporter() {
    bloquer(true);
    signaler('');
    try {
      const result = await api<Resultat>(url + '&export=csv');
      exporterCsv(
        'LubriStock-journal',
        result.lignes.map((j) => ({
          Événement: j.id,
          'Date (Tunis)': horodatage(j.date),
          'N° utilisateur': j.acteur_id,
          Utilisateur: j.acteur,
          Rôle: j.role ? libelle(j.role) : '',
          Domaine: domaines[j.domaine],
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
      <section className="barre">
        <Recherche
          nom="Nom, action ou référence"
          valeur={f.recherche}
          modifier={(recherche) => modifier({ recherche })}
        />
        <select
          className="champ"
          aria-label="Domaine"
          value={f.domaine}
          onChange={(e) => modifier({ domaine: e.target.value })}
        >
          <option value="">Tous les domaines</option>
          {Object.entries(domaines).map(([key, v]) => (
            <option value={key} key={key}>
              {v}
            </option>
          ))}
        </select>
        <select
          className="champ"
          aria-label="Utilisateur"
          value={f.acteur}
          onChange={(e) => modifier({ acteur: e.target.value })}
        >
          <option value="">Tous les utilisateurs</option>
          {comptes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom} · n°{c.id}
            </option>
          ))}
        </select>
        <Bouton disabled={!data?.total || envoi} onClick={exporter}>
          <Download size={16} />
          {envoi ? 'Export…' : 'Exporter CSV'}
        </Bouton>
      </section>
      <section className="carte registre">
        <div className="barre periode-journal">
          <label>
            Du
            <input
              aria-label="Du"
              type="date"
              className="champ"
              value={f.debut}
              onChange={(e) => modifier({ debut: e.target.value })}
            />
          </label>
          <label>
            Au
            <input
              aria-label="Au"
              type="date"
              className="champ"
              value={f.fin}
              onChange={(e) => modifier({ fin: e.target.value })}
            />
          </label>
          <button
            className="lien inline-flex items-center gap-1"
            onClick={() => {
              modifier(vides);
              if (initial) location.hash = '/utilisateurs/journal';
            }}
          >
            <RotateCcw size={15} />
            Réinitialiser
          </button>
          <button className="outil ml-auto" aria-label="Actualiser le journal" onClick={journal.recharger}>
            <RefreshCw />
          </button>
        </div>
        <Erreur message={journal.erreur || erreur} />
        <Table
          colonnes={['Date et heure', 'Utilisateur', 'Domaine', 'Action', 'Référence', '']}
          attente={!data && !journal.erreur}
          vide="Aucun événement pour ces critères"
          lignes={(data?.lignes ?? []).map((j) => [
            horodatage(j.date),
            <div className="grid">
              <strong>{j.acteur}</strong>
              {j.role && j.acteur !== libelle(j.role) && <small>{libelle(j.role)}</small>}
            </div>,
            domaines[j.domaine],
            <span className={j.action === 'Connexion refusée' ? 'text-red-700 font-medium' : ''}>
              {j.action}
            </span>,
            j.cible,
            <button className="lien" onClick={() => ouvrir(j)}>
              Détails
            </button>,
          ])}
        />
        {data && data.total > 0 && (
          <Pagination
            page={page}
            pages={Math.ceil(data.total / data.taille)}
            total={data.total}
            aller={aller}
          />
        )}
      </section>
      {ligne && <Details ligne={ligne} fermer={() => ouvrir(undefined)} />}
    </>
  );
}
