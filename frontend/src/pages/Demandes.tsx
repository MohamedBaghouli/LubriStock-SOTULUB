import Archiver, { TableSelection } from '../components/Archiver';
import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useEffect, useRef, useState } from 'react';
import { ClipboardPenLine, Plus, RefreshCw, ArrowUpRight, PackageCheck, History } from 'lucide-react';
import { api } from '../api';
import { EnteteDocument } from '../components/Marque';
import { Modal } from '../components/Modal';
import { Bouton, Champ, Erreur, Formulaire, cellule } from '../components/ui';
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
    {tr(etats[s])}
  </span>
);
const date = (v: string) =>
  new Date(v).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Tunis' });

function Saisie({ demande: d, fermer, apres }: { demande?: Demande; fermer: () => void; apres: () => void }) {
  const produits = useApi<Produit[]>('/produits');
  const refs = useApi<References>('/references');
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const [id, choisir] = useState(d?.produit_id ?? Number(params.get('produit')));
  const intervention = d?.intervention_id ?? params.get('intervention');
  const machine = d?.equipement_id ?? params.get('machine');
  const p = produits.data?.find((x) => x.id === id);
  return (
    <Modal icone={ClipboardPenLine} titre={d ? tr('Modifier ') + d.reference : tr('Nouvelle demande')} fermer={fermer}>
      <Formulaire
        bouton={d ? tr('Enregistrer') : tr('Envoyer la demande')}
        bloque={!refs.data || !produits.data}
        apres={apres}
        action={async (valeurs) => {
          const res = await api<Demande>(d ? '/demandes/' + d.id : '/demandes', d ? 'PUT' : 'POST', {
            ...valeurs,
            version: d?.version,
            intervention_id: !d && intervention ? Number(intervention) : undefined,
          });
          return res.reference + (d ? tr(' mise à jour.') : tr(' envoyée au gestionnaire.'));
        }}
      >
        <Erreur message={produits.erreur || refs.erreur} />
        {intervention && (
          <p className="info-demande col-span-full">
            {tr("Intervention n°")}{intervention} {tr("· Machine et lubrifiant définis par le planning")}
          </p>
        )}
        <div className="col-span-full">
          <Champ label={tr("Produit")}>
            <select
              className="champ"
              name="produit_id"
              required
              value={id || ''}
              onChange={(e) => choisir(Number(e.target.value))}
            >
              <option value="">{tr("Choisir un lubrifiant")}</option>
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
          <Champ label={tr("Équipement")}>
            <select
              className="champ"
              name="equipement_id"
              required
              defaultValue={d?.equipement_id ?? params.get('machine') ?? ''}
              key={refs.data?.equipements.length}
            >
              <option value="">{tr("Choisir une machine")}</option>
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
        <Champ label={p ? tr('Quantité (') + unite(p.unite_base) + ')' : tr('Quantité')}>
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
            {tr("Disponible à la sortie ·")} <b>{qte(p.libre, p.unite_base)}</b> {tr("· Déjà réservé ·")}{' '}
            {qte(p.reserve, p.unite_base)}
          </p>
        )}
        <div className="col-span-full">
          <Champ label={tr("Motif de la demande")}>
            <textarea
              className="champ"
              name="motif"
              minLength={3}
              maxLength={500}
              required
              rows={2}
              placeholder={tr("Ex. Vidange du réducteur de la ligne 2")}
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
  const gestion = user.role === 'GESTIONNAIRE_STOCK';
  const magasin = user.role === 'MAGASINIER';
  const auteur = user.id === d.demandeur_id;
  const reserve = d.statut === 'APPROUVEE' || d.statut === 'PRETE';
  const expire = reserve && d.lots.some((l) => l.expire);
  const produit = d.produit.designation + ' · ' + qte(d.quantite, d.produit.unite_base);
  const option = (a: Action, secondaire = false) => (
    <Bouton secondaire={secondaire} onClick={() => choisir(a)}>
      {tr(actions[a][0])}
    </Bouton>
  );
  if (action) {
    const justification = action === 'refuser' || action === 'liberer';
    return (
      <Modal
        compacte
        titre={tr(actions[action][0]) + ' · ' + d.reference}
        icone={PackageCheck}
        fermer={() => choisir(undefined)}
      >
        <Formulaire
          bouton={tr(actions[action][0])}
          danger={justification || action === 'annuler'}
          apres={apres}
          action={async (valeurs) => {
            const res = await api<Demande>('/demandes/' + d.id + '/' + action, 'POST', {
              ...valeurs,
              version: d.version,
            });
            return res.reference + ' · ' + tr(etats[res.statut]) + (res.bon ? ' · ' + res.bon : '');
          }}
        >
          <div className="col-span-full">
            <b>{produit}</b>
            <p>
              {d.demandeur.nom} · {d.equipement.nom}
            </p>
            <p className="mt-3">{tr(actions[action][1])}</p>
          </div>
          {justification && (
            <div className="col-span-full">
              <Champ label={tr("Justification")}>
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
        <strong className="hidden print:block">{tr("Demande interne ·")} {d.reference}</strong>
        <header>
          <strong>{produit}</strong>
          {etat(d.statut)}
        </header>
        <dl>
          <div>
            <dt>{tr("Demandeur")}</dt>
            <dd>{d.demandeur.nom}</dd>
          </div>
          <div>
            <dt>{tr("Équipement")}</dt>
            <dd>
              {d.equipement.code} · {d.equipement.nom}
            </dd>
          </div>
          <div>
            <dt>{tr("Atelier")}</dt>
            <dd>{d.equipement.atelier}</dd>
          </div>
        </dl>
        <p className="info-demande">{d.motif}</p>
        {d.bon && (
          <p>
            {tr("Bon de sortie ·")} <strong>{d.bon}</strong>
          </p>
        )}
        {!!d.lots.length && (
          <>
            <h3>
              <PackageCheck size={17} />
              {reserve ? tr('Lots réservés') : d.bon ? tr('Lots remis') : tr('Réservation libérée')}
            </h3>
            {d.lots.map((l, i) => (
              <div key={i} className="ligne-reserve">
                <span>
                  <b>{l.lot}</b> · {l.emplacement} · {l.conditionnement} {tr('· DLUO')} {jour(l.dluo)}
                </span>
                <strong>{qte(l.quantite, d.produit.unite_base)}</strong>
              </div>
            ))}
          </>
        )}
        {expire && <Erreur message={tr("Un lot réservé a expiré. Le gestionnaire doit libérer la réservation.")} />}
        <h3>
          <History size={17} />
          {tr("Historique")}
        </h3>
        <ol>
          {d.historique.map((h) => (
            <li key={h.id}>
              <time dateTime={h.created_at}>{date(h.created_at)}</time>
              <span>
                <b>{h.statut === 'EN_ATTENTE' ? (h.commentaire ? tr('Modifiée') : tr('Envoyée')) : tr(etats[h.statut])}</b> ·{' '}
                {h.auteur.nom}
                {h.commentaire && h.statut !== 'EN_ATTENTE' && <p>{h.commentaire}</p>}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <footer className="pied-modal no-print">
        <Bouton secondaire onClick={fermer}>
          {tr("Fermer")}
        </Bouton>
        {d.bon && (
          <Bouton secondaire onClick={() => window.print()}>
            {tr("Imprimer le bon")}
          </Bouton>
        )}
        {attente && auteur && user.role === 'MAINTENANCE' && (
          <>
            {option('annuler', true)}
            <Bouton secondaire onClick={modifier}>
              {tr("Modifier")}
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
  const creation = user.role === 'MAINTENANCE';
  const [edition, editer] = useState(nouvelle && creation);
  const [selection, voir] = useState<Demande>();
  const [mot, chercher] = useState('');
  const [statut, filtrer] = useState(filtre && Object.hasOwn(etats, filtre) ? filtre : '');
  const demandes = (data ?? []).filter(d => !d.archive);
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
    window.addEventListener('demande-lue', recharger);
    return () => {
      window.removeEventListener('focus', recharger);
      window.removeEventListener('demande-lue', recharger);
    };
  }, [recharger]);
  const [erreurLecture, signaler] = useState('');
  async function ouvrir(d: Demande) {
    voir(d);
    signaler('');
    if (user.role !== 'MAINTENANCE' || d.vue_par_demandeur) return;
    try {
      await api('/demandes/' + d.id + '/lire', 'POST', { version: d.version });
      recharger();
    } catch {
      signaler(tr('L’alerte reste non lue. Rouvrez la demande pour réessayer.'));
    }
  }
  const lienTraite = useRef(false);
  useEffect(() => {
    if (!data || !reference || lienTraite.current || nouvelle) return;
    lienTraite.current = true;
    const cible = data.find((d) => d.reference === reference);
    if (cible) void ouvrir(cible);
    else signaler(tr('Cette demande est introuvable ou inaccessible.'));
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
        <BarreFiltres
          label={tr("Filtres et actions des demandes")}
          recherche={{ nom: tr('Référence, produit, équipement'), valeur: mot, modifier: chercher }}
          filtres={[{
            label: tr('État des demandes'), value: statut, onChange: filtrer,
            options: [
              { value: '', label: `${tr('Tous les états')} (${demandes.length})` },
              ...options.filter(s => user.role !== 'MAGASINIER' || ['APPROUVEE', 'PRETE', 'LIVREE'].includes(s))
                .map(s => ({ value: s, label: `${tr(etats[s])} (${demandes.filter(d => d.statut === s).length})` })),
            ],
          }]}
          reinitialiser={mot || statut ? () => { chercher(''); filtrer(''); } : undefined}
          actions={[
            { label: tr('Actualiser les demandes'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: recharger },
            creation && { label: tr('Nouvelle demande'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => editer(true) },
          ]}
        />
        <Erreur message={erreur || erreurLecture} />
        <TableSelection
          module="Demande" autorise={user.role !== 'MAGASINIER'} libelle={d => d.reference} actualiser={recharger} admissible={d => d.statut === 'LIVREE'}
          key={mot + statut}
          attente={!erreur && !data}
          nom="demande"
          vide={
            mot || statut
              ? tr('Aucune demande pour ces critères')
              : user.role === 'MAGASINIER'
                ? tr('Aucune demande approuvée pour le moment')
                : tr('Aucune demande pour le moment')
          }
          colonnes={[tr('Référence'), tr('Produit'), tr('Quantité'), tr('Équipement'), tr('Demandeur'), tr('État'), '']}
          donnees={visibles}
          cellules={(d) => [
            cellule(d.reference, <>
              <section className="flex items-center gap-2"><button className="lien" onClick={() => ouvrir(d)}>
                {d.reference}
              </button>
                  {user.role !== 'MAGASINIER' && d.statut === 'LIVREE' && <Archiver module="Demande" id={d.id} libelle={d.reference} actualiser={recharger} />}
                </section>
              <small>
                {jour(d.created_at)}
                {user.role === 'MAINTENANCE' && !d.vue_par_demandeur && <b className="ml-2">{tr("Non lu")}</b>}
              </small>
            </>),
            cellule(d.produit.designation, <>
              {d.produit.designation}
              <small>{d.produit.code}</small>
            </>),
            cellule(d.quantite, <strong>{qte(d.quantite, d.produit.unite_base)}</strong>),
            cellule(d.equipement.nom, <>
              {d.equipement.nom}
              <small>{d.equipement.atelier}</small>
            </>),
            d.demandeur.nom,
            cellule(tr(etats[d.statut]), etat(d.statut)),
            <button className="lien" onClick={() => ouvrir(d)} aria-label={tr('Ouvrir ') + d.reference}>
              {d.statut === 'EN_ATTENTE' && user.role === 'GESTIONNAIRE_STOCK'
                ? tr('Examiner')
                : d.statut === 'APPROUVEE' && user.role === 'MAGASINIER'
                  ? tr('Préparer')
                  : d.statut === 'PRETE' && user.role === 'MAGASINIER'
                    ? tr('Remettre')
                    : tr('Détail')}
              <ArrowUpRight size={15} />
            </button>,
          ]}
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
