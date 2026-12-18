import Archiver, { TableSelection } from '../components/Archiver';
import { tr, locale } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Wrench, Plus, RefreshCw, ClipboardCheck } from 'lucide-react';
import { api } from '../api';
import { jour, qte, unite, useApi } from '../lib';
import { Modal } from '../components/Modal';
import { Bouton, Champ, Erreur, Formulaire, cellule } from '../components/ui';
import type { Produit, References, User } from '../types';
import './maintenance.css';

type Machine = References['equipements'][number] & { version: number; archivable?: boolean };
type Intervention = {
  archive: boolean;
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
const operation = (i: Intervention) => (i.operation === 'VIDANGE' ? tr('Vidange') : tr('Graissage'));
const dateTunis = (v: string) => new Date(v).toLocaleDateString(locale(), { timeZone: 'Africa/Tunis' });

function Equipement({ e, fermer, apres }: Fenetre & { e?: Machine }) {
  return (
    <Modal titre={e ? tr('Modifier ') + e.code : tr('Nouvel équipement')} icone={Wrench} fermer={fermer}>
      <Formulaire
        bouton={tr("Enregistrer")}
        apres={apres}
        action={async (v) => {
          await api(e ? '/equipements/' + e.id : '/equipements', e ? 'PUT' : 'POST', {
            ...v,
            version: e?.version,
          });
          return tr('Équipement enregistré.');
        }}
      >
        <Champ label={tr("Code")}>
          <input className="champ" name="code" required maxLength={40} defaultValue={e?.code} />
        </Champ>
        <Champ label={tr("Nom de la machine")}>
          <input className="champ" name="nom" required minLength={2} maxLength={120} defaultValue={e?.nom} />
        </Champ>
        <Champ label={tr("Atelier")}>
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
    <Modal titre={tr("Planifier une intervention")} icone={CalendarPlus} fermer={fermer}>
      <Formulaire
        bouton={tr("Planifier")}
        apres={apres}
        bloque={!produits.data}
        action={async (v) => {
          await api('/interventions', 'POST', v);
          return tr('Intervention ajoutée au planning.');
        }}
      >
        <Erreur message={produits.erreur} />
        <div className="lg:col-span-2">
          <Champ label={tr("Équipement")}>
            <select className="champ" name="equipement_id" defaultValue={machine?.id ?? ''} required>
              <option value="">{tr("Choisir une machine")}</option>
              {machines.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.nom} · {x.atelier}
                </option>
              ))}
            </select>
          </Champ>
        </div>
        <Champ label={tr("Opération")}>
          <select className="champ" name="operation" required>
            <option value="VIDANGE">{tr("Vidange")}</option>
            <option value="GRAISSAGE">{tr("Graissage")}</option>
          </select>
        </Champ>
        <div className="lg:col-span-2">
          <Champ label={tr("Lubrifiant prévu")}>
            <select
              name="produit_id"
              className="champ"
              required
              value={id}
              onChange={(e) => choisir(e.target.value)}
            >
              <option value="">{tr("Choisir un produit")}</option>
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
        <Champ label={tr('Quantité prévue') + (p ? ' (' + unite(p.unite_base) + ')' : '')}>
          <input className="champ" type="number" required name="quantite" min=".001" step=".001" max="10000000" />
        </Champ>
        <Champ label={tr("Date prévue")}>
          <input type="date" className="champ" name="echeance" required />
        </Champ>
        <Champ label={tr("Intervalle en jours")}>
          <input
            className="champ"
            type="number"
            name="intervalle_jours"
            min={1}
            max={3650}
            placeholder={tr("Sans répétition")}
          />
        </Champ>
        <p className="col-span-full note-entretien">
          {tr("Si vous indiquez un intervalle, la prochaine date sera calculée à partir du jour de réalisation. La planification ne réserve aucun produit.")}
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
    motif: operation(i) + ' · ' + i.equipement.code + ' · ' + jour(i.echeance) + tr(' · Intervention n°') + i.id,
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
          {tr("Échéance du")} {jour(i.echeance)} ·{' '}
          {i.intervalle_jours ? tr('Tous les ') + i.intervalle_jours + tr(' jours') : tr('Sans répétition')}
        </p>
        <p className="note-entretien">{tr("Planifiée par")} {i.createur.nom}</p>
        {demande && (
          <p>
            {tr("Lubrifiant ·")}{' '}
            <b>
              {{ APPROUVEE: tr('Réservé'), EN_ATTENTE: tr('Demandé'), PRETE: tr('Prêt à retirer'), LIVREE: tr('Remis') }[demande]}
            </b>
          </p>
        )}
        {enCours && (
          <p className="note-entretien">{tr("La clôture sera possible après remise ou annulation de la demande.")}</p>
        )}
        {i.cloture && i.cloture_at && (
          <section>
            <b>
              {i.statut === 'REALISEE' ? tr('Réalisée') : tr('Annulée')} {tr("le")} {dateTunis(i.cloture_at)} {tr("par")} {i.cloture.nom}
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
              ? tr('Enregistrer la date')
              : action === 'REALISEE'
                ? tr('Confirmer la réalisation')
                : tr('Confirmer l’annulation')
          }
          danger={action === 'ANNULEE'}
          action={async (v) => {
            const r = await api<{ prochaine?: string }>(
              '/interventions/' + i.id + (report ? '/reporter' : '/cloturer'),
              'POST',
              { ...v, version: i.version, statut: report ? undefined : action },
            );
            return r.prochaine ? tr('Prochaine intervention le ') + jour(r.prochaine) : tr('Planning mis à jour.');
          }}
        >
          <div className="col-span-full">
            {report ? (
              <Champ label={tr("Nouvelle échéance")}>
                <input
                  className="champ"
                  type="date"
                  name="echeance"
                  required
                  defaultValue={i.echeance.slice(0, 10)}
                />
              </Champ>
            ) : (
              <Champ label={action === 'REALISEE' ? tr('Compte rendu') : tr('Motif d’annulation')}>
                <textarea className="champ" name="commentaire" rows={3} required minLength={3} maxLength={500} />
              </Champ>
            )}
            {action === 'REALISEE' && (
              <p className="note-entretien">{tr("Cette confirmation ne crée aucune sortie de stock.")}</p>
            )}
          </div>
        </Formulaire>
      ) : (
        <footer className="pied-modal">
          {i.statut === 'PLANIFIEE' && edition ? (
            <>
              {!demande && (
                <a href={'#/demandes/nouvelle?' + params.toString()} className="lien mr-auto">
                  {tr("Demander le lubrifiant")}
                </a>
              )}
              <Bouton secondaire disabled={!!enCours} onClick={() => choisir('ANNULEE')}>
                {tr("Annuler l’intervention")}
              </Bouton>
              <Bouton secondaire onClick={() => choisir('REPORT')}>
                {tr("Reprogrammer")}
              </Bouton>
              <Bouton disabled={!!enCours} onClick={() => choisir('REALISEE')}>
                {tr("Terminer")}
              </Bouton>
            </>
          ) : (
            <Bouton secondaire onClick={fermer}>
              {tr("Fermer")}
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
  const refs = useApi<{ equipements: Machine[] }>('/references?archivage=1', true);
  const planning = useApi<Intervention[]>('/interventions', true);
  const [onglet, choisir] = useState<Onglet>(vue === 'equipements' ? 'Équipements' : 'Planning');
  const [modal, ouvrir] = useState<Dialogue>();
  const [mot, chercher] = useState(recherche);
  const [filtre, filtrer] = useState(
    vue === 'echeances' ? 'proche' : vue === 'retard' || vue === 'semaine' ? vue : '',
  );
  const edition = user.role === 'MAINTENANCE';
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
          .filter((i) => !i.archive && i.statut !== 'PLANIFIEE')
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
      <nav className="onglets" aria-label={tr("Suivi de la maintenance")}>
        {onglets.map((o) => (
          <button key={o} aria-pressed={onglet === o} onClick={() => changer(o)}>
            {tr(o)}
          </button>
        ))}
      </nav>
      <section className="carte registre">
        <BarreFiltres
          label={tr("Filtres et actions de la maintenance")}
          recherche={{ nom: parc ? tr('Machine ou atelier') : tr('Machine, atelier ou produit'), valeur: mot, modifier: chercher }}
          filtres={onglet === 'Planning' ? [{
            label: tr('Échéances'), value: filtre, onChange: filtrer,
            options: [
              { value: '', label: `${tr('Toutes les échéances')} (${aFaire.length})` },
              { value: 'retard', label: `${tr('En retard')} (${aFaire.filter(i => i.jours < 0).length})` },
              { value: 'semaine', label: `${tr('Aujourd’hui à J+7')} (${aFaire.filter(i => i.jours >= 0 && i.jours <= 7).length})` },
              { value: 'proche', label: `${tr('En retard ou sous 7 jours')} (${aFaire.filter(i => i.jours <= 7).length})` },
            ],
          }] : []}
          reinitialiser={mot || filtre ? () => { chercher(''); filtrer(''); } : undefined}
          actions={[
            { label: tr('Actualiser la maintenance'), icon: <RefreshCw className="size-4" />, isIconOnly: true, tooltip: tr('Actualiser'), onClick: actualiser },
            edition && !historique && (parc || (!attente && !machines.length)
              ? { label: tr('Nouvel équipement'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => ouvrir({ type: 'machine' }) }
              : { label: tr('Planifier'), variant: 'primary', icon: <CalendarPlus className="size-4" />, isDisabled: !machines.length, onClick: () => ouvrir({ type: 'plan' }) }),
          ]}
        />
        <Erreur message={erreur} />
        {parc ? (
          <TableSelection
            module="Equipement" libelle={e => e.code} actualiser={actualiser} autorise={edition}
            admissible={e => !!e.archivable}
            key={'parc' + mot}
            nom="équipement"
            attente={attente}
            colonnes={[tr('Code'), tr('Machine'), tr('Atelier'), tr('Prochaine échéance'), '']}
            donnees={machines
              .filter((e) => trouve(e))}
            cellules={(e) => {
                const prochaine = aFaire.find((i) => i.equipement.id === e.id);
                return [
                  cellule(e.code, <strong>{e.code}</strong>),
                  e.nom,
                  e.atelier,
                  cellule(prochaine?.echeance, prochaine ? jour(prochaine.echeance) : '—'),
                  edition && (
                    <div className="flex gap-3 flex-wrap">
                      <button className="lien" onClick={() => ouvrir({ type: 'plan', machine: e })}>
                        {tr("Planifier")}
                      </button>
                      <button className="lien" onClick={() => ouvrir({ type: 'machine', machine: e })}>
                        {tr("Modifier")}
                      </button>
                      <Archiver module="Equipement" indisponible={!e.archivable} id={e.id} libelle={e.code} actualiser={actualiser} />
                    </div>
                  ),
                ];
              }}
          />
        ) : (
          <TableSelection
            module="Intervention" libelle={i => 'INT-' + i.id} actualiser={actualiser} autorise={(edition || user.role === 'ADMIN') && historique}
            admissible={i => i.statut === 'REALISEE'}
            key={onglet + mot + filtre}
            attente={attente}
            nom="intervention"
            vide={
              mot || filtre
                ? tr('Aucune intervention pour ces critères')
                : historique
                  ? tr('Aucune intervention clôturée')
                  : tr('Aucune intervention planifiée')
            }
            colonnes={[
              historique ? tr('Clôture') : tr('Échéance'),
              tr('Équipement'),
              tr('Opération'),
              tr('Lubrifiant'),
              tr('Prévision'),
              tr('État'),
              '',
            ]}
            donnees={selection}
            cellules={(i) => [
              cellule(historique && i.cloture_at ? i.cloture_at : i.echeance, <strong>{historique && i.cloture_at ? dateTunis(i.cloture_at) : jour(i.echeance)}</strong>),
              cellule(i.equipement.nom, <>
                {i.equipement.nom}
                <small>
                  {i.equipement.code} · {i.equipement.atelier}
                </small>
              </>),
              cellule(operation(i), <>
                {operation(i)}
                <small>{i.intervalle_jours ? tr('Tous les ') + i.intervalle_jours + tr(' j') : tr('Ponctuelle')}</small>
              </>),
              i.produit.designation,
              cellule(i.quantite, qte(i.quantite, i.produit.unite_base)),
              cellule(historique ? i.statut : i.jours, <span
                className="etat-entretien"
                data-retard={!historique && i.jours < 0}
                data-proche={!historique && i.jours >= 0 && i.jours <= 7}
              >
                {historique
                  ? i.statut === 'ANNULEE'
                    ? tr('Annulée')
                    : tr('Réalisée')
                  : i.jours < 0
                    ? tr('En retard')
                    : i.jours === 0
                      ? tr('Aujourd’hui')
                      : tr('Dans ') + i.jours + tr(' j')}
              </span>),
              <section className="flex items-center gap-2"><button className="lien" onClick={() => ouvrir({ type: 'fiche', ligne: i })}>
                {historique || !edition ? tr('Détail') : tr('Suivre')}
              </button>
                  {(edition || user.role === 'ADMIN') && i.statut === 'REALISEE' && <Archiver module="Intervention" id={i.id} libelle={'INT-' + i.id} actualiser={actualiser} />}
                </section>,
            ]}
          />
        )}
      </section>
      {modal?.type === 'machine' && <Equipement {...outils} e={modal.machine} />}
      {modal?.type === 'plan' && <Planifier {...outils} machines={machines} machine={modal.machine} />}
      {modal?.type === 'fiche' && <Suivi {...outils} i={modal.ligne} edition={edition} />}
    </div>
  );
}
