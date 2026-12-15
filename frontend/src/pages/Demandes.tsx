import { useEffect, useRef, useState } from 'react';
import { ClipboardPenLine, Plus, RefreshCw, ArrowUpRight, PackageCheck, History } from 'lucide-react';
import { api } from '../api';
import { EnteteDocument } from '../components/Marque';
import { Modal } from '../components/Modal';
import { Bouton, Champ, Erreur, Formulaire, Recherche, Table } from '../components/ui';
import { jour, qte, unite, useApi } from '../lib';
import type { Demande, EtatDemande, Produit, References, User } from '../types';
import './demandes.css';

const etats: Record<EtatDemande, string> = {
  EN_ATTENTE: 'En attente',
  APPROUVEE: 'Approuvée',
  PRETE: 'Prête',
  LIVREE: 'Remise',
  REFUSEE: 'Refusée',
  ANNULEE: 'Annulée',
};
const actions = {
  approuver: [
    'Approuver',
    'Les lots disponibles seront réservés par ordre de péremption. Le stock physique restera inchangé.',
  ],
  refuser: ['Refuser', 'Indiquez au demandeur pourquoi sa demande est refusée.'],
  annuler: ['Annuler la demande', 'La demande sera retirée de la liste des demandes à examiner.'],
  liberer: ['Libérer la réservation', 'La demande sera annulée et les quantités réservées seront libérées.'],
  preparer: ['Marquer comme prête', 'Confirmez que vous avez préparé les quantités indiquées pour chaque lot.'],
  remettre: [
    'Confirmer la remise',
    'Confirmez la remise au demandeur. Cette action déduit le stock et génère le bon de sortie.',
  ],
};
type Action = keyof typeof actions;
const etat = (s: EtatDemande) => (
  <span className="etat-demande" data-etat={s}>
    {etats[s]}
  </span>
);
const date = (v: string) =>
  new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Tunis' });

function Saisie({ demande: d, fermer, apres }: { demande?: Demande; fermer: () => void; apres: () => void }) {
  const produits = useApi<Produit[]>('/produits');
  const refs = useApi<References>('/references');
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const [id, choisir] = useState(d?.produit_id ?? Number(params.get('produit')));
  const intervention = d?.intervention_id ?? params.get('intervention');
  const machine = d?.equipement_id ?? params.get('machine');
  const p = produits.data?.find((x) => x.id === id);
  return (
    <Modal icone={ClipboardPenLine} titre={d ? 'Modifier ' + d.reference : 'Nouvelle demande'} fermer={fermer}>
      <Formulaire
        bouton={d ? 'Enregistrer' : 'Envoyer la demande'}
        bloque={!refs.data || !produits.data}
        apres={apres}
        action={async (valeurs) => {
          const res = await api<Demande>(d ? '/demandes/' + d.id : '/demandes', d ? 'PUT' : 'POST', {
            ...valeurs,
            version: d?.version,
            intervention_id: !d && intervention ? Number(intervention) : undefined,
          });
          return res.reference + (d ? ' mise à jour.' : ' envoyée au gestionnaire.');
        }}
      >
        <Erreur message={produits.erreur || refs.erreur} />
        {intervention && (
          <p className="info-demande col-span-full">
            Intervention n°{intervention} · Machine et lubrifiant définis par le planning
          </p>
        )}
        <div className="col-span-full">
          <Champ label="Produit">
            <select
              className="champ"
              name="produit_id"
              required
              value={id || ''}
              onChange={(e) => choisir(Number(e.target.value))}
            >
              <option value="">Choisir un lubrifiant</option>
              {produits.data
                ?.filter((x) => x.actif && (!intervention || x.id === id))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} · {x.designation}
                  </option>
                ))}
            </select>
          </Champ>
        </div>
        <div className="sm:col-span-1 lg:col-span-2">
          <Champ label="Équipement">
            <select
              className="champ"
              name="equipement_id"
              required
              defaultValue={d?.equipement_id ?? params.get('machine') ?? ''}
              key={refs.data?.equipements.length}
            >
              <option value="">Choisir une machine</option>
              {refs.data?.equipements
                .filter((x) => !intervention || x.id === Number(machine))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} · {x.nom} · {x.atelier}
                  </option>
                ))}
            </select>
          </Champ>
        </div>
        <Champ label={p ? 'Quantité (' + unite(p.unite_base) + ')' : 'Quantité'}>
          <input
            className="champ"
            name="quantite"
            type="number"
            min="0.001"
            step="0.001"
            max="10000000"
            required
            defaultValue={d?.quantite ?? params.get('quantite') ?? ''}
          />
        </Champ>
        {p && (
          <p className="col-span-full info-demande">
            Disponible à la sortie · <b>{qte(p.libre, p.unite_base)}</b> · Déjà réservé ·{' '}
            {qte(p.reserve, p.unite_base)}
          </p>
        )}
        <div className="col-span-full">
          <Champ label="Motif de la demande">
            <textarea
              className="champ"
              name="motif"
              minLength={3}
              maxLength={500}
              required
              rows={2}
              placeholder="Ex. Vidange du réducteur de la ligne 2"
              defaultValue={d?.motif ?? params.get('motif') ?? ''}
            />
          </Champ>
        </div>
      </Formulaire>
    </Modal>
  );
}

function Fiche({
  demande: d,
  user,
  fermer,
  modifier,
  apres,
}: {
  demande: Demande;
  user: User;
  fermer: () => void;
  modifier: () => void;
  apres: () => void;
}) {
  const [action, choisir] = useState<Action>();
  const attente = d.statut === 'EN_ATTENTE';
  const gestion = user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK';
  const magasin = user.role === 'ADMIN' || user.role === 'MAGASINIER';
  const auteur = user.id === d.demandeur_id;
  const reserve = d.statut === 'APPROUVEE' || d.statut === 'PRETE';
  const expire = reserve && d.lots.some((l) => l.expire);
  const produit = d.produit.designation + ' · ' + qte(d.quantite, d.produit.unite_base);
  const option = (a: Action, secondaire = false) => (
    <Bouton secondaire={secondaire} onClick={() => choisir(a)}>
      {actions[a][0]}
    </Bouton>
  );
  if (action) {
    const justification = action === 'refuser' || action === 'liberer';
    return (
      <Modal
        compacte
        titre={actions[action][0] + ' · ' + d.reference}
        icone={PackageCheck}
        fermer={() => choisir(undefined)}
      >
        <Formulaire
          bouton={actions[action][0]}
          danger={justification || action === 'annuler'}
          apres={apres}
          action={async (valeurs) => {
            const res = await api<Demande>('/demandes/' + d.id + '/' + action, 'POST', {
              ...valeurs,
              version: d.version,
            });
            return res.reference + ' · ' + etats[res.statut] + (res.bon ? ' · ' + res.bon : '');
          }}
        >
          <div className="col-span-full">
            <b>{produit}</b>
            <p>
              {d.demandeur.nom} · {d.equipement.nom}
            </p>
            <p className="mt-3">{actions[action][1]}</p>
          </div>
          {justification && (
            <div className="col-span-full">
              <Champ label="Justification">
                <textarea className="champ" name="motif" rows={3} minLength={3} maxLength={500} required />
              </Champ>
            </div>
          )}
        </Formulaire>
      </Modal>
    );
  }
  return (
    <Modal titre={d.reference} lecture icone={ClipboardPenLine} fermer={fermer}>
      <div className="fiche-demande print-area">
        <EnteteDocument />
        <strong className="hidden print:block">Demande interne · {d.reference}</strong>
        <header>
          <strong>{produit}</strong>
          {etat(d.statut)}
        </header>
        <dl>
          <div>
            <dt>Demandeur</dt>
            <dd>{d.demandeur.nom}</dd>
          </div>
          <div>
            <dt>Équipement</dt>
            <dd>
              {d.equipement.code} · {d.equipement.nom}
            </dd>
          </div>
          <div>
            <dt>Atelier</dt>
            <dd>{d.equipement.atelier}</dd>
          </div>
        </dl>
        <p className="info-demande">{d.motif}</p>
        {d.bon && (
          <p>
            Bon de sortie · <strong>{d.bon}</strong>
          </p>
        )}
        {!!d.lots.length && (
          <>
            <h3>
              <PackageCheck size={17} />
              {reserve ? 'Lots réservés' : d.bon ? 'Lots remis' : 'Réservation libérée'}
            </h3>
            {d.lots.map((l, i) => (
              <div key={i} className="ligne-reserve">
                <span>
                  <b>{l.lot}</b> · {l.emplacement} · {l.conditionnement} · DLUO {jour(l.dluo)}
                </span>
                <strong>{qte(l.quantite, d.produit.unite_base)}</strong>
              </div>
            ))}
          </>
        )}
        {expire && <Erreur message="Un lot réservé a expiré. Le gestionnaire doit libérer la réservation." />}
        <h3>
          <History size={17} />
          Historique
        </h3>
        <ol>
          {d.historique.map((h) => (
            <li key={h.id}>
              <time dateTime={h.created_at}>{date(h.created_at)}</time>
              <span>
                <b>{h.statut === 'EN_ATTENTE' ? (h.commentaire ? 'Modifiée' : 'Envoyée') : etats[h.statut]}</b> ·{' '}
                {h.auteur.nom}
                {h.commentaire && h.statut !== 'EN_ATTENTE' && <p>{h.commentaire}</p>}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <footer className="pied-modal no-print">
        <Bouton secondaire onClick={fermer}>
          Fermer
        </Bouton>
        {d.bon && (
          <Bouton secondaire onClick={() => window.print()}>
            Imprimer le bon
          </Bouton>
        )}
        {attente && auteur && (
          <>
            {option('annuler', true)}
            <Bouton secondaire onClick={modifier}>
              Modifier
            </Bouton>
          </>
        )}
        {attente && gestion && (
          <>
            {option('refuser', true)}
            {option('approuver')}
          </>
        )}
        {reserve && gestion && option('liberer', true)}
        {magasin && !expire && d.statut === 'APPROUVEE' && option('preparer')}
        {magasin && !expire && d.statut === 'PRETE' && option('remettre')}
      </footer>
    </Modal>
  );
}

export default function Demandes({
  user,
  filtre,
  reference,
  nouvelle,
}: {
  user: User;
  filtre: string | null;
  reference: string;
  nouvelle: boolean;
}) {
  const { data, erreur, recharger } = useApi<Demande[]>('/demandes', true);
  const creation = user.role === 'MAINTENANCE' || user.role === 'ADMIN';
  const [edition, editer] = useState(nouvelle && creation);
  const [selection, voir] = useState<Demande>();
  const [mot, chercher] = useState('');
  const [statut, filtrer] = useState(filtre && Object.hasOwn(etats, filtre) ? filtre : '');
  const demandes = data ?? [];
  const triees =
    user.role === 'MAINTENANCE'
      ? [...demandes].sort((a, b) => Number(a.vue_par_demandeur) - Number(b.vue_par_demandeur))
      : demandes;
  const visibles = triees.filter(
    (d) =>
      (!statut || d.statut === statut) &&
      [
        d.reference,
        d.produit.designation,
        d.produit.code,
        d.demandeur.nom,
        d.equipement.nom,
        d.equipement.code,
        d.bon,
      ]
        .join(' ')
        .toLowerCase()
        .includes(mot.trim().toLowerCase()),
  );
  useEffect(() => {
    window.addEventListener('focus', recharger);
    return () => window.removeEventListener('focus', recharger);
  }, [recharger]);
  const [erreurLecture, signaler] = useState('');
  async function ouvrir(d: Demande) {
    voir(d);
    signaler('');
    if (user.role !== 'MAINTENANCE' || d.vue_par_demandeur) return;
    try {
      await api('/demandes/' + d.id + '/lire', 'POST', { version: d.version });
      window.dispatchEvent(new Event('demande-lue'));
      recharger();
    } catch {
      signaler('L’alerte reste non lue. Rouvrez la demande pour réessayer.');
    }
  }
  const lienTraite = useRef(false);
  useEffect(() => {
    if (!data || !reference || lienTraite.current || nouvelle) return;
    lienTraite.current = true;
    const cible = data.find((d) => d.reference === reference);
    if (cible) void ouvrir(cible);
    else signaler('Cette demande est introuvable ou inaccessible.');
  }, [data, reference, nouvelle]);
  function fermer() {
    voir(undefined);
    editer(false);
    recharger();
    if (nouvelle || reference) location.hash = '/demandes';
  }
  function apres() {
    fermer();
    filtrer('');
    chercher('');
    if (filtre || reference) location.hash = '/demandes';
  }
  const options = Object.keys(etats) as EtatDemande[];
  return (
    <section className="demandes">
      <section className="carte registre">
        <header className="barre">
          <Recherche nom="Référence, produit, équipement" valeur={mot} modifier={chercher} />
          <select
            aria-label="État des demandes"
            className="champ"
            value={statut}
            onChange={(e) => filtrer(e.target.value)}
          >
            <option value="">Tous les états ({demandes.length})</option>
            {options
              .filter((s) => user.role !== 'MAGASINIER' || ['APPROUVEE', 'PRETE', 'LIVREE'].includes(s))
              .map((s) => (
                <option key={s} value={s}>
                  {etats[s]} ({demandes.filter((d) => d.statut === s).length})
                </option>
              ))}
          </select>
          <button className="btn btn-2 outil" aria-label="Actualiser les demandes" onClick={recharger}>
            <RefreshCw />
          </button>
          {creation && (
            <Bouton onClick={() => editer(true)}>
              <Plus size={17} />
              Nouvelle demande
            </Bouton>
          )}
        </header>
        <Erreur message={erreur || erreurLecture} />
        <Table
          key={mot + statut}
          attente={!erreur && !data}
          nom="demande"
          vide={
            mot || statut
              ? 'Aucune demande pour ces critères'
              : user.role === 'MAGASINIER'
                ? 'Aucune demande approuvée pour le moment'
                : 'Aucune demande pour le moment'
          }
          colonnes={['Référence', 'Produit', 'Quantité', 'Équipement', 'Demandeur', 'État', '']}
          lignes={visibles.map((d) => [
            <>
              <button className="lien" onClick={() => ouvrir(d)}>
                {d.reference}
              </button>
              <small>
                {jour(d.created_at)}
                {user.role === 'MAINTENANCE' && !d.vue_par_demandeur && <b className="ml-2">Non lu</b>}
              </small>
            </>,
            <>
              {d.produit.designation}
              <small>{d.produit.code}</small>
            </>,
            <strong>{qte(d.quantite, d.produit.unite_base)}</strong>,
            <>
              {d.equipement.nom}
              <small>{d.equipement.atelier}</small>
            </>,
            d.demandeur.nom,
            etat(d.statut),
            <button className="lien" onClick={() => ouvrir(d)} aria-label={'Ouvrir ' + d.reference}>
              {d.statut === 'EN_ATTENTE' && ['GESTIONNAIRE_STOCK', 'ADMIN'].includes(user.role)
                ? 'Examiner'
                : d.statut === 'APPROUVEE' && ['MAGASINIER', 'ADMIN'].includes(user.role)
                  ? 'Préparer'
                  : d.statut === 'PRETE' && ['MAGASINIER', 'ADMIN'].includes(user.role)
                    ? 'Remettre'
                    : 'Détail'}
              <ArrowUpRight size={15} />
            </button>,
          ])}
        />
      </section>
      {edition ? (
        <Saisie demande={selection} fermer={fermer} apres={apres} />
      ) : (
        selection && (
          <Fiche demande={selection} user={user} fermer={fermer} modifier={() => editer(true)} apres={apres} />
        )
      )}
    </section>
  );
}
