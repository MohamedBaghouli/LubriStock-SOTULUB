import Archiver, { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { ClipboardList, Plus, Printer } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Bouton, Carte, Champ, Erreur, Formulaire, Table, cellule } from '../components/ui';
import { jour, qte, useApi } from '../lib';
import type { References, Unite, User } from '../types';

export type Resume = { archive: boolean; id: number; libelle: string; statut: string; created_at: string; createur: { nom: string } };
type Ligne = {
  id: number;
  emplacement: string;
  code: string;
  designation: string;
  numero_lot: string;
  unite: Unite;
  conditionnement: string;
  contenance: number;
  vrac: boolean;
  theorique_pleins: number;
  theorique_entame: number;
  compte_pleins: number | null;
  compte_entame: number | null;
};
export type Detail = { a_compte: boolean; id: number; libelle: string; statut: string; lignes: Ligne[] };
type Saisie = Record<number, { pleins: string; entame: string }>;

export function ecartComptage(l: Ligne, pleins = l.compte_pleins, entame = l.compte_entame) {
  if (pleins === null || entame === null) return null;
  return Math.round(((pleins - l.theorique_pleins) * l.contenance + entame - l.theorique_entame) * 1000) / 1000;
}

function Feuille({ id, user, apres, fermer }: { fermer: () => void; id: number; user: User; apres: () => void }) {
  const [quitter, setQuitter] = useState(false);
  const detail = useApi<Detail>(`/inventaires/${id}`);
  const [modifications, setSaisie] = useState<Saisie>({});
  const [motif, justifier] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [confirmation, demander] = useState<'enregistrer' | 'soumettre' | 'valider' | 'rouvrir' | 'annuler'>();
  const choix = {
    enregistrer: [tr('Enregistrer le comptage'), tr('Les quantités saisies seront enregistrées dans le brouillon.'), tr('Enregistrer')],
    soumettre: [tr('Soumettre la feuille'), tr('Le comptage sera verrouillé en attente de validation.'), tr('Soumettre')],
    valider: [
      tr('Valider et ajuster le stock'),
      tr('Les écarts du comptage seront appliqués au stock du dépôt.'),
      tr('Valider et ajuster'),
    ],
    rouvrir: [
      tr('Renvoyer en correction'),
      tr('Le magasinier pourra modifier le comptage avant une nouvelle soumission.'),
      tr('Renvoyer'),
    ],
    annuler: [
      tr('Annuler la feuille'),
      tr('La feuille sera annulée. Les stocks resteront inchangés.'),
      tr('Annuler la feuille'),
    ],
  };
  const d = detail.data;
  if (!d)
    return detail.erreur ? (
      <>
        <Erreur message={detail.erreur} />
        <Bouton secondaire onClick={fermer}>
          {tr("Retour aux inventaires")}
        </Bouton>
      </>
    ) : (
      <p role="status">{tr("Chargement de la feuille…")}</p>
    );
  const saisie: Saisie = Object.fromEntries(
    d.lignes.map((l) => [
      l.id,
      modifications[l.id] ?? {
        pleins: l.compte_pleins?.toString() ?? (l.vrac ? '0' : ''),
        entame: l.compte_entame?.toString() ?? '',
      },
    ]),
  );

  const gestion = user.role === 'GESTIONNAIRE_STOCK';
  const brouillon = d.statut === 'BROUILLON' && (gestion || user.role === 'MAGASINIER');
  const soumis = d.statut === 'SOUMIS' && (gestion || user.role === 'ADMIN');
  const peutValider = soumis && !d.a_compte;
  const exceptionnel = (brouillon && gestion) || (peutValider && user.role === 'ADMIN');
  const bloque = envoi || (exceptionnel && motif.trim().length < 3);
  const nb = (v?: string) => (v === undefined || v === '' ? null : Number(v));

  function ecart(l: Ligne) {
    return ecartComptage(l, nb(saisie[l.id]?.pleins), nb(saisie[l.id]?.entame));
  }
  const enregistrer = (soumettre: boolean) =>
    api(`/inventaires/${id}/comptage`, 'PUT', {
      soumettre, motif: exceptionnel ? motif : undefined,
      lignes: d.lignes.map((l) => ({
        id: l.id,
        compte_pleins: nb(saisie[l.id]?.pleins),
        compte_entame: nb(saisie[l.id]?.entame),
      })),
    });
  const champ = (l: Ligne, cle: 'pleins' | 'entame') => (
    <input
      aria-label={cle + ' ' + l.numero_lot + ' ' + l.emplacement}
      className="champ w-24"
      type="number"
      inputMode="decimal"
      min="0"
      step={cle === 'pleins' ? 1 : 0.001}
      disabled={envoi || !brouillon || (cle === 'pleins' && l.vrac)}
      value={saisie[l.id][cle]}
      onChange={(e) => setSaisie({ ...modifications, [l.id]: { ...saisie[l.id], [cle]: e.target.value } })}
    />
  );

  return (
    <Carte
      titre={`${d.libelle} — ${d.statut}`}
      actions={
        <>
          {brouillon && (
            <>
              <Bouton secondaire disabled={bloque} onClick={() => demander('enregistrer')}>
                {tr("Enregistrer")}
              </Bouton>
              <Bouton
                disabled={bloque || d.lignes.some((l) => ecart(l) === null)}
                onClick={() => demander('soumettre')}
              >
                {tr("Soumettre")}
              </Bouton>
            </>
          )}
          {peutValider && (
            <Bouton disabled={bloque} onClick={() => demander('valider')}>
              {tr("Valider et ajuster")}
            </Bouton>
          )}
          {soumis && gestion && (
            <Bouton secondaire disabled={envoi} onClick={() => demander('rouvrir')}>
              {tr("Renvoyer en correction")}
            </Bouton>
          )}
          {(brouillon || soumis) && gestion && (
            <Bouton className="btn-danger" disabled={envoi} onClick={() => demander('annuler')}>
              {tr("Annuler la feuille")}
            </Bouton>
          )}
          <Bouton secondaire onClick={() => print()}>
            <Printer size={16} />
            {tr("Imprimer")}
          </Bouton>
          <Bouton
            secondaire
            disabled={envoi}
            onClick={() => (brouillon && Object.keys(modifications).length ? setQuitter(true) : fermer())}
          >
            {tr("Fermer")}
          </Bouton>
        </>
      }
    >
      {soumis && d.a_compte && <p role="status">{tr('Un autre responsable doit valider votre comptage.')}</p>}
      {exceptionnel && <section className="no-print">
        <Champ label={tr(brouillon ? 'Motif du comptage exceptionnel' : 'Motif de la validation exceptionnelle')}>
          <input className="champ" required minLength={3} maxLength={500} value={motif} onChange={e => justifier(e.target.value)} />
        </Champ>
      </section>}
      {quitter && (
        <Confirmer
          titre={tr("Fermer la feuille")}
          texte={tr("Les dernières saisies de comptage ne sont pas enregistrées. Voulez-vous les abandonner ?")}
          danger
          bouton={tr("Abandonner")}
          fermer={() => setQuitter(false)}
          action={async () => fermer()}
        />
      )}
      {confirmation && (
        <Confirmer
          titre={choix[confirmation][0]}
          texte={d.libelle + ' · ' + choix[confirmation][1]}
          bouton={choix[confirmation][2]}
          danger={confirmation === 'annuler'}
          fermer={() => demander(undefined)}
          action={async () => {
            setEnvoi(true);
            try {
              if (confirmation === 'enregistrer' || confirmation === 'soumettre')
                await enregistrer(confirmation === 'soumettre');
              else await api('/inventaires/' + id + '/' + confirmation, 'POST',
                confirmation === 'valider' && exceptionnel ? { motif } : undefined);
              justifier('');
              setSaisie({});
              detail.recharger();
              apres();
              notifier(confirmation === 'enregistrer' ? tr('Comptage enregistré.') : tr('Inventaire mis à jour.'));
            } finally {
              setEnvoi(false);
            }
          }}
        />
      )}
      <div className="print-area">
        <p className="mb-3 text-sm font-medium">
          {d.libelle} · {d.lignes.filter((l) => ecart(l) !== null).length} / {d.lignes.length} {tr("lignes comptées · Écarts (")}{d.lignes.filter((l) => !!ecart(l)).length})
        </p>
        <Table
          fixes={[4, 5, 6]}
          colonnes={[
            tr('Emplacement'),
            tr('Produit / lot'),
            tr('Conditionnement'),
            tr('Théorique (pleins + entamé)'),
            tr('Pleins comptés'),
            tr('Entamé compté'),
            tr('Écart'),
          ]}
          lignes={d.lignes.map((l) => {
            const e = ecart(l);
            return [
              l.emplacement,
              `${l.code} · ${l.numero_lot}`,
              l.conditionnement,
              cellule(l.theorique_pleins * l.contenance + l.theorique_entame, l.vrac
                ? qte(l.theorique_entame, l.unite)
                : `${l.theorique_pleins} + ${qte(l.theorique_entame, l.unite)}`),
              champ(l, 'pleins'),
              champ(l, 'entame'),
              e === null ? (
                '—'
              ) : (
                <span className={e === 0 ? 'text-emerald-700' : 'font-bold text-red-700'}>
                  {e > 0 ? '+' : ''}
                  {qte(e, l.unite)}
                </span>
              ),
            ];
          })}
        />
      </div>
    </Carte>
  );
}

export default function Inventaire({ user, etat }: { user: User; etat: string | null }) {
  const [filtre, filtrer] = useState(etat === 'SOUMIS' || etat === 'BROUILLON' ? etat : '');
  const liste = useApi<Resume[]>('/inventaires');
  const refs = useApi<References>('/references');
  const peutCreer = user.role === 'MAGASINIER' || user.role === 'GESTIONNAIRE_STOCK';
  const [creation, creer] = useState(false);
  const [ouvert, setOuvert] = useState<number>();
  const zones = [...new Set(refs.data?.emplacements.map((e) => e.zone))];
  return (
    <div className="space-y-4">
      {creation && peutCreer && (
        <Modal titre={tr("Nouvelle feuille de comptage")} icone={ClipboardList} fermer={() => creer(false)} compacte>
          <Formulaire
            bouton={tr("Créer la feuille")}
            apres={() => {
              creer(false);
              liste.recharger();
            }}
            action={async (v) => {
              setOuvert((await api<{ id: number }>('/inventaires', 'POST', v)).id);
            }}
          >
            <Champ label={tr("Libellé")}>
              <input className="champ" name="libelle" required />
            </Champ>
            <Champ label={tr("Zone")}>
              <select className="champ" name="zone">
                <option value="">{tr("Tout le dépôt")}</option>
                {zones.map((z) => (
                  <option value={z} key={z}>
                    {z}
                  </option>
                ))}
              </select>
            </Champ>
          </Formulaire>
        </Modal>
      )}
      {ouvert ? (
        <Feuille
          fermer={() => setOuvert(undefined)}
          key={ouvert}
          id={ouvert}
          user={user}
          apres={liste.recharger}
        />
      ) : (
        <Carte titre={tr("Feuilles de comptage")}>
          <BarreFiltres
            label={tr("Filtres et actions des inventaires")}
            filtres={[{ label: tr('État des inventaires'), value: filtre, onChange: filtrer, options: [
              { value: '', label: tr('Tous les états') }, { value: 'SOUMIS', label: tr('À valider') },
              { value: 'BROUILLON', label: tr('Brouillons') }, { value: 'VALIDE', label: tr('Validés') }, { value: 'ANNULE', label: tr('Annulés') },
            ] }]}
            reinitialiser={filtre ? () => filtrer('') : undefined}
            actions={[peutCreer && { label: tr('Nouvelle feuille'), variant: 'primary', icon: <Plus className="size-4" />, onClick: () => creer(true) }]}
          />
          <Erreur message={liste.erreur || refs.erreur} />
          <TableSelection
            module="Inventaire" autorise={user.role !== 'MAGASINIER'} libelle={i => i.libelle} actualiser={liste.recharger} admissible={i => i.statut === 'VALIDE'}
            colonnes={['N°', tr('Libellé'), tr('Date'), tr('Créé par'), tr('Statut'), '']}
            key={filtre}
            donnees={(liste.data ?? []).filter(i => !i.archive)
              .filter((i) => !filtre || i.statut === filtre)}
            cellules={(i) => [
                i.id,
                i.libelle,
                cellule(i.created_at, jour(i.created_at)),
                i.createur.nom,
                i.statut,
                <section className="flex items-center gap-2"><Bouton secondaire onClick={() => setOuvert(i.id)}>
                  {tr("Ouvrir")}
                </Bouton>
                  {user.role !== 'MAGASINIER' && i.statut === 'VALIDE' && <Archiver module="Inventaire" id={i.id} libelle={i.libelle} actualiser={liste.recharger} />}
                </section>,
              ]}
          />
        </Carte>
      )}
    </div>
  );
}
