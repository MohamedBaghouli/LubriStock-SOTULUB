import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Wrench, Plus, RefreshCw, ClipboardCheck } from 'lucide-react';
import { api } from '../api';
import { jour, qte, unite, useApi } from '../lib';
import { Modal } from '../components/Modal';
import { Bouton, Champ, Erreur, Formulaire, Recherche, Table } from '../components/ui';
import type { Produit, References, User } from '../types';
import './maintenance.css';

type Machine = References['equipements'][number] & { version: number };
type Intervention = {
  id: number;
  version: number;
  operation: 'VIDANGE' | 'GRAISSAGE';
  statut: 'PLANIFIEE' | 'REALISEE' | 'ANNULEE';
  equipement: Machine;
  produit: Pick<Produit, 'code' | 'designation' | 'unite_base'>;
  produit_id: number;
  echeance: string;
  jours: number;
  intervalle_jours: number | null;
  quantite: number;
  commentaire: string | null;
  createur: { nom: string };
  cloture: { nom: string } | null;
  cloture_at: string | null;
  demandes: { statut: 'LIVREE' | 'EN_ATTENTE' | 'APPROUVEE' | 'PRETE' }[];
};
type Fenetre = { fermer: () => void; apres: () => void };
const operation = (i: Intervention) => (i.operation === 'VIDANGE' ? 'Vidange' : 'Graissage');
const dateTunis = (v: string) => new Date(v).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' });

function Equipement({ e, fermer, apres }: Fenetre & { e?: Machine }) {
  return (
    <Modal titre={e ? 'Modifier ' + e.code : 'Nouvel équipement'} icone={Wrench} fermer={fermer}>
      <Formulaire
        bouton="Enregistrer"
        apres={apres}
        action={async (v) => {
          await api(e ? '/equipements/' + e.id : '/equipements', e ? 'PUT' : 'POST', {
            ...v,
            version: e?.version,
          });
          return 'Équipement enregistré.';
        }}
      >
        <Champ label="Code">
          <input className="champ" name="code" required maxLength={40} defaultValue={e?.code} />
        </Champ>
        <Champ label="Nom de la machine">
          <input className="champ" name="nom" required minLength={2} maxLength={120} defaultValue={e?.nom} />
        </Champ>
        <Champ label="Atelier">
          <input
            className="champ"
            name="atelier"
            required
            minLength={2}
            maxLength={100}
            defaultValue={e?.atelier}
          />
        </Champ>
      </Formulaire>
    </Modal>
  );
}

function Planifier({ machines, machine, fermer, apres }: Fenetre & { machines: Machine[]; machine?: Machine }) {
  const produits = useApi<Produit[]>('/produits');
  const [id, choisir] = useState('');
  const p = produits.data?.find((x) => x.id === Number(id));
  return (
    <Modal titre="Planifier une intervention" icone={CalendarPlus} fermer={fermer}>
      <Formulaire
        bouton="Planifier"
        apres={apres}
        bloque={!produits.data}
        action={async (v) => {
          await api('/interventions', 'POST', v);
          return 'Intervention ajoutée au planning.';
        }}
      >
        <Erreur message={produits.erreur} />
        <div className="lg:col-span-2">
          <Champ label="Équipement">
            <select className="champ" name="equipement_id" defaultValue={machine?.id ?? ''} required>
              <option value="">Choisir une machine</option>
              {machines.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.nom} · {x.atelier}
                </option>
              ))}
            </select>
          </Champ>
        </div>
        <Champ label="Opération">
          <select className="champ" name="operation" required>
            <option value="VIDANGE">Vidange</option>
            <option value="GRAISSAGE">Graissage</option>
          </select>
        </Champ>
        <div className="lg:col-span-2">
          <Champ label="Lubrifiant prévu">
            <select
              name="produit_id"
              className="champ"
              required
              value={id}
              onChange={(e) => choisir(e.target.value)}
            >
              <option value="">Choisir un produit</option>
              {produits.data
                ?.filter((x) => x.actif)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} · {x.designation}
                  </option>
                ))}
            </select>
          </Champ>
        </div>
        <Champ label={'Quantité prévue' + (p ? ' (' + unite(p.unite_base) + ')' : '')}>
          <input className="champ" type="number" required name="quantite" min=".001" step=".001" max="10000000" />
        </Champ>
        <Champ label="Date prévue">
          <input type="date" className="champ" name="echeance" required />
        </Champ>
        <Champ label="Intervalle en jours">
          <input
            className="champ"
            type="number"
            name="intervalle_jours"
            min={1}
            max={3650}
            placeholder="Sans répétition"
          />
        </Champ>
        <p className="col-span-full note-entretien">
          Si vous indiquez un intervalle, la prochaine date sera calculée à partir du jour de réalisation. La
          planification ne réserve aucun produit.
        </p>
      </Formulaire>
    </Modal>
  );
}

function Suivi({ i, edition, fermer, apres }: Fenetre & { i: Intervention; edition: boolean }) {
  const [action, choisir] = useState<'REALISEE' | 'ANNULEE' | 'REPORT'>();
  const report = action === 'REPORT';
  const demande = i.demandes[0]?.statut;
  const enCours = demande && demande !== 'LIVREE';
  const params = new URLSearchParams({
    intervention: String(i.id),
    produit: String(i.produit_id),
    machine: String(i.equipement.id),
    quantite: String(i.quantite),
    motif: operation(i) + ' · ' + i.equipement.code + ' · ' + jour(i.echeance) + ' · Intervention n°' + i.id,
  });
  return (
    <Modal icone={ClipboardCheck} titre={operation(i) + ' · ' + i.equipement.code} fermer={fermer}>
      <div className="suivi-entretien">
        <strong>
          {i.equipement.nom} · {i.equipement.atelier}
        </strong>
        <p>
          {i.produit.designation} · {qte(i.quantite, i.produit.unite_base)}
        </p>
        <p>
          Échéance du {jour(i.echeance)} ·{' '}
          {i.intervalle_jours ? 'Tous les ' + i.intervalle_jours + ' jours' : 'Sans répétition'}
        </p>
        <p className="note-entretien">Planifiée par {i.createur.nom}</p>
        {demande && (
          <p>
            Lubrifiant ·{' '}
            <b>
              {{ APPROUVEE: 'Réservé', EN_ATTENTE: 'Demandé', PRETE: 'Prêt à retirer', LIVREE: 'Remis' }[demande]}
            </b>
          </p>
        )}
        {enCours && (
          <p className="note-entretien">La clôture sera possible après remise ou annulation de la demande.</p>
        )}
        {i.cloture && i.cloture_at && (
          <section>
            <b>
              {i.statut === 'REALISEE' ? 'Réalisée' : 'Annulée'} le {dateTunis(i.cloture_at)} par {i.cloture.nom}
            </b>
            <p>{i.commentaire}</p>
          </section>
        )}
      </div>
      {action ? (
        <Formulaire
          key={action}
          apres={apres}
          bouton={
            report
              ? 'Enregistrer la date'
              : action === 'REALISEE'
                ? 'Confirmer la réalisation'
                : 'Confirmer l’annulation'
          }
          danger={action === 'ANNULEE'}
          action={async (v) => {
            const r = await api<{ prochaine?: string }>(
              '/interventions/' + i.id + (report ? '/reporter' : '/cloturer'),
              'POST',
              { ...v, version: i.version, statut: report ? undefined : action },
            );
            return r.prochaine ? 'Prochaine intervention le ' + jour(r.prochaine) : 'Planning mis à jour.';
          }}
        >
          <div className="col-span-full">
            {report ? (
              <Champ label="Nouvelle échéance">
                <input
                  className="champ"
                  type="date"
                  name="echeance"
                  required
                  defaultValue={i.echeance.slice(0, 10)}
                />
              </Champ>
            ) : (
              <Champ label={action === 'REALISEE' ? 'Compte rendu' : 'Motif d’annulation'}>
                <textarea className="champ" name="commentaire" rows={3} required minLength={3} maxLength={500} />
              </Champ>
            )}
            {action === 'REALISEE' && (
              <p className="note-entretien">Cette confirmation ne crée aucune sortie de stock.</p>
            )}
          </div>
        </Formulaire>
      ) : (
        <footer className="pied-modal">
          {i.statut === 'PLANIFIEE' && edition ? (
            <>
              {!demande && (
                <a href={'#/demandes/nouvelle?' + params.toString()} className="lien mr-auto">
                  Demander le lubrifiant
                </a>
              )}
              <Bouton secondaire disabled={!!enCours} onClick={() => choisir('ANNULEE')}>
                Annuler l’intervention
              </Bouton>
              <Bouton secondaire onClick={() => choisir('REPORT')}>
                Reprogrammer
              </Bouton>
              <Bouton disabled={!!enCours} onClick={() => choisir('REALISEE')}>
                Terminer
              </Bouton>
            </>
          ) : (
            <Bouton secondaire onClick={fermer}>
              Fermer
            </Bouton>
          )}
        </footer>
      )}
    </Modal>
  );
}

const onglets = ['Planning', 'Équipements', 'Historique'] as const;
type Onglet = (typeof onglets)[number];
type Dialogue = { type: 'machine' | 'plan'; machine?: Machine } | { type: 'fiche'; ligne: Intervention };

export default function Maintenance({
  user,
  vue,
  recherche,
  intervention,
}: {
  user: User;
  vue?: string;
  recherche: string;
  intervention: number;
}) {
  const refs = useApi<{ equipements: Machine[] }>('/references', true);
  const planning = useApi<Intervention[]>('/interventions', true);
  const [onglet, choisir] = useState<Onglet>(vue === 'equipements' ? 'Équipements' : 'Planning');
  const [modal, ouvrir] = useState<Dialogue>();
  const [mot, chercher] = useState(recherche);
  const [filtre, filtrer] = useState(
    vue === 'echeances' ? 'proche' : vue === 'retard' || vue === 'semaine' ? vue : '',
  );
  const edition = user.role !== 'GESTIONNAIRE_STOCK';
  const machines = refs.data?.equipements ?? [];
  const interventions = planning.data ?? [];
  const aFaire = interventions.filter((i) => i.statut === 'PLANIFIEE');
  const parc = onglet === 'Équipements';
  const historique = onglet === 'Historique';
  const actualiser = () => {
    planning.recharger();
    refs.recharger();
  };
  function changer(v: Onglet) {
    choisir(v);
    chercher('');
    filtrer('');
  }
  const lienTraite = useRef(false);
  useEffect(() => {
    if (!planning.data || !intervention || lienTraite.current) return;
    lienTraite.current = true;
    const ligne = planning.data.find((i) => i.id === intervention);
    if (ligne) ouvrir({ type: 'fiche', ligne });
  }, [intervention, planning.data]);
  function fermer() {
    ouvrir(undefined);
    if (intervention) location.hash = '/maintenance';
  }
  function apres() {
    changer(
      modal?.type === 'machine'
        ? 'Équipements'
        : modal?.type === 'fiche' && modal.ligne.statut !== 'PLANIFIEE'
          ? 'Historique'
          : 'Planning',
    );
    fermer();
    actualiser();
  }
  const trouve = (e: Machine, plus = '') =>
    [e.nom, e.code, e.atelier, plus].join(' ').toLowerCase().includes(mot.trim().toLowerCase());
  const selection = (
    historique
      ? interventions
          .filter((i) => i.statut !== 'PLANIFIEE')
          .sort((a, b) => String(b.cloture_at).localeCompare(String(a.cloture_at)))
      : aFaire
  )
    .filter((i) =>
      trouve(i.equipement, [operation(i), i.produit.code, i.produit.designation, i.commentaire].join(' ')),
    )
    .filter(
      (i) =>
        historique ||
        !filtre ||
        (filtre === 'proche' ? i.jours <= 7 : filtre === 'semaine' ? i.jours >= 0 && i.jours <= 7 : i.jours < 0),
    );
  const erreur = refs.erreur || planning.erreur;
  const attente = !erreur && (!refs.data || !planning.data);
  const outils = { fermer, apres };
  return (
    <div className="entretien">
      <nav className="onglets" aria-label="Suivi de la maintenance">
        {onglets.map((o) => (
          <button key={o} aria-pressed={onglet === o} onClick={() => changer(o)}>
            {o}
          </button>
        ))}
      </nav>
      <section className="carte registre">
        <header className="barre">
          <Recherche
            nom={parc ? 'Machine ou atelier' : 'Machine, atelier ou produit'}
            valeur={mot}
            modifier={chercher}
          />
          {onglet === 'Planning' && (
            <select
              className="champ"
              aria-label="Échéances"
              value={filtre}
              onChange={(e) => filtrer(e.target.value)}
            >
              <option value="">Toutes les échéances ({aFaire.length})</option>
              <option value="retard">En retard ({aFaire.filter((i) => i.jours < 0).length})</option>
              <option value="semaine">
                Aujourd’hui à J+7 ({aFaire.filter((i) => i.jours >= 0 && i.jours <= 7).length})
              </option>
              <option value="proche">
                En retard ou sous 7 jours ({aFaire.filter((i) => i.jours <= 7).length})
              </option>
            </select>
          )}
          <button className="btn btn-2 outil" aria-label="Actualiser la maintenance" onClick={actualiser}>
            <RefreshCw />
          </button>
          {edition &&
            !historique &&
            (parc || (!attente && !machines.length) ? (
              <Bouton onClick={() => ouvrir({ type: 'machine' })}>
                <Plus size={17} />
                Nouvel équipement
              </Bouton>
            ) : (
              <Bouton disabled={!machines.length} onClick={() => ouvrir({ type: 'plan' })}>
                <CalendarPlus size={17} />
                Planifier
              </Bouton>
            ))}
        </header>
        <Erreur message={erreur} />
        {parc ? (
          <Table
            key={'parc' + mot}
            nom="équipement"
            attente={attente}
            colonnes={['Code', 'Machine', 'Atelier', 'Prochaine échéance', '']}
            lignes={machines
              .filter((e) => trouve(e))
              .map((e) => {
                const prochaine = aFaire.find((i) => i.equipement.id === e.id);
                return [
                  <strong>{e.code}</strong>,
                  e.nom,
                  e.atelier,
                  prochaine ? jour(prochaine.echeance) : '—',
                  edition && (
                    <div className="flex gap-3 flex-wrap">
                      <button className="lien" onClick={() => ouvrir({ type: 'plan', machine: e })}>
                        Planifier
                      </button>
                      <button className="lien" onClick={() => ouvrir({ type: 'machine', machine: e })}>
                        Modifier
                      </button>
                    </div>
                  ),
                ];
              })}
          />
        ) : (
          <Table
            key={onglet + mot + filtre}
            attente={attente}
            nom="intervention"
            vide={
              mot || filtre
                ? 'Aucune intervention pour ces critères'
                : historique
                  ? 'Aucune intervention clôturée'
                  : 'Aucune intervention planifiée'
            }
            colonnes={[
              historique ? 'Clôture' : 'Échéance',
              'Équipement',
              'Opération',
              'Lubrifiant',
              'Prévision',
              'État',
              '',
            ]}
            lignes={selection.map((i) => [
              <strong>{historique && i.cloture_at ? dateTunis(i.cloture_at) : jour(i.echeance)}</strong>,
              <>
                {i.equipement.nom}
                <small>
                  {i.equipement.code} · {i.equipement.atelier}
                </small>
              </>,
              <>
                {operation(i)}
                <small>{i.intervalle_jours ? 'Tous les ' + i.intervalle_jours + ' j' : 'Ponctuelle'}</small>
              </>,
              i.produit.designation,
              qte(i.quantite, i.produit.unite_base),
              <span
                className="etat-entretien"
                data-retard={!historique && i.jours < 0}
                data-proche={!historique && i.jours >= 0 && i.jours <= 7}
              >
                {historique
                  ? i.statut === 'ANNULEE'
                    ? 'Annulée'
                    : 'Réalisée'
                  : i.jours < 0
                    ? 'En retard'
                    : i.jours === 0
                      ? 'Aujourd’hui'
                      : 'Dans ' + i.jours + ' j'}
              </span>,
              <button className="lien" onClick={() => ouvrir({ type: 'fiche', ligne: i })}>
                {historique || !edition ? 'Détail' : 'Suivre'}
              </button>,
            ])}
          />
        )}
      </section>
      {modal?.type === 'machine' && <Equipement {...outils} e={modal.machine} />}
      {modal?.type === 'plan' && <Planifier {...outils} machines={machines} machine={modal.machine} />}
      {modal?.type === 'fiche' && <Suivi {...outils} i={modal.ligne} edition={edition} />}
    </div>
  );
}
