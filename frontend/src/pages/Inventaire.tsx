import { ClipboardList, Plus, Printer } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import { useState } from 'react';
import { api } from '../api';
import { Bouton, Carte, Champ, Erreur, Formulaire, Table } from '../components/ui';
import { jour, qte, useApi } from '../lib';
import type { References, Unite, User } from '../types';

type Resume = { id: number; libelle: string; statut: string; created_at: string; createur: { nom: string } };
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
type Detail = { id: number; libelle: string; statut: string; lignes: Ligne[] };
type Saisie = Record<number, { pleins: string; entame: string }>;

function Feuille({ id, user, apres, fermer }: { fermer: () => void; id: number; user: User; apres: () => void }) {
  const [quitter, setQuitter] = useState(false);
  const detail = useApi<Detail>(`/inventaires/${id}`);
  const [modifications, setSaisie] = useState<Saisie>({});
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [confirmation, demander] = useState<'soumettre' | 'valider' | 'rouvrir' | 'annuler'>();
  const choix = {
    soumettre: ['Soumettre la feuille', 'Le comptage sera verrouillé en attente de validation.', 'Soumettre'],
    valider: [
      'Valider et ajuster le stock',
      'Les écarts du comptage seront appliqués au stock du dépôt.',
      'Valider et ajuster',
    ],
    rouvrir: [
      'Renvoyer en correction',
      'Le magasinier pourra modifier le comptage avant une nouvelle soumission.',
      'Renvoyer',
    ],
    annuler: [
      'Annuler la feuille',
      'La feuille sera annulée. Les stocks resteront inchangés.',
      'Annuler la feuille',
    ],
  };
  const d = detail.data;
  if (!d)
    return detail.erreur ? (
      <>
        <Erreur message={detail.erreur} />
        <Bouton secondaire onClick={fermer}>
          Retour aux inventaires
        </Bouton>
      </>
    ) : (
      <p role="status">Chargement de la feuille…</p>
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

  const brouillon = d.statut === 'BROUILLON' && user.role !== 'MAINTENANCE';
  const peutValider = d.statut === 'SOUMIS' && (user.role === 'ADMIN' || user.role === 'GESTIONNAIRE_STOCK');
  const nb = (v?: string) => (v === undefined || v === '' ? null : Number(v));

  function ecart(l: Ligne) {
    const p = nb(saisie[l.id]?.pleins),
      e = nb(saisie[l.id]?.entame);
    if (p === null || e === null) return null;
    // Rounded to 3 decimals, like the database.
    return (
      Math.round((p * l.contenance + e - (l.theorique_pleins * l.contenance + l.theorique_entame)) * 1000) / 1000
    );
  }
  async function agir(f: () => Promise<unknown>) {
    if (envoi) return;
    setEnvoi(true);
    setErreur('');
    try {
      await f();
      setSaisie({});
      detail.recharger();
      apres();
      notifier('Comptage enregistré.');
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  const enregistrer = (soumettre: boolean) =>
    api(`/inventaires/${id}/comptage`, 'PUT', {
      soumettre,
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
              <Bouton secondaire disabled={envoi} onClick={() => agir(() => enregistrer(false))}>
                Enregistrer
              </Bouton>
              <Bouton
                disabled={envoi || d.lignes.some((l) => ecart(l) === null)}
                onClick={() => demander('soumettre')}
              >
                Soumettre
              </Bouton>
            </>
          )}
          {peutValider && (
            <Bouton disabled={envoi} onClick={() => demander('valider')}>
              Valider et ajuster
            </Bouton>
          )}
          {peutValider && (
            <Bouton secondaire disabled={envoi} onClick={() => demander('rouvrir')}>
              Renvoyer en correction
            </Bouton>
          )}
          {(brouillon || peutValider) && ['ADMIN', 'GESTIONNAIRE_STOCK'].includes(user.role) && (
            <Bouton className="btn-danger" disabled={envoi} onClick={() => demander('annuler')}>
              Annuler la feuille
            </Bouton>
          )}
          <Bouton secondaire onClick={() => print()}>
            <Printer size={16} />
            Imprimer
          </Bouton>
          <Bouton
            secondaire
            disabled={envoi}
            onClick={() => (brouillon && Object.keys(modifications).length ? setQuitter(true) : fermer())}
          >
            Fermer
          </Bouton>
        </>
      }
    >
      {quitter && (
        <Confirmer
          titre="Fermer la feuille"
          texte="Les dernières saisies de comptage ne sont pas enregistrées. Voulez-vous les abandonner ?"
          danger
          bouton="Abandonner"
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
            if (confirmation === 'soumettre') await enregistrer(true);
            else await api('/inventaires/' + id + '/' + confirmation, 'POST');
            setErreur('');
            setSaisie({});
            detail.recharger();
            apres();
            notifier('Inventaire mis à jour.');
          }}
        />
      )}
      <Erreur message={erreur} />
      <div className="print-area">
        <p className="mb-3 text-sm font-medium">
          {d.libelle} · {d.lignes.filter((l) => ecart(l) !== null).length} / {d.lignes.length} lignes comptées ·
          Écarts ({d.lignes.filter((l) => !!ecart(l)).length})
        </p>
        <Table
          colonnes={[
            'Emplacement',
            'Produit / lot',
            'Conditionnement',
            'Théorique (pleins + entamé)',
            'Pleins comptés',
            'Entamé compté',
            'Écart',
          ]}
          lignes={d.lignes.map((l) => {
            const e = ecart(l);
            return [
              l.emplacement,
              `${l.code} · ${l.numero_lot}`,
              l.conditionnement,
              l.vrac
                ? qte(l.theorique_entame, l.unite)
                : `${l.theorique_pleins} + ${qte(l.theorique_entame, l.unite)}`,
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
  const [creation, creer] = useState(false);
  const [ouvert, setOuvert] = useState<number>();
  const zones = [...new Set(refs.data?.emplacements.map((e) => e.zone))];
  return (
    <div className="space-y-4">
      {creation && user.role !== 'MAINTENANCE' && (
        <Modal titre="Nouvelle feuille de comptage" icone={ClipboardList} fermer={() => creer(false)} compacte>
          <Formulaire
            bouton="Créer la feuille"
            apres={() => {
              creer(false);
              liste.recharger();
            }}
            action={async (v) => {
              setOuvert((await api<{ id: number }>('/inventaires', 'POST', v)).id);
            }}
          >
            <Champ label="Libellé">
              <input className="champ" name="libelle" required />
            </Champ>
            <Champ label="Zone">
              <select className="champ" name="zone">
                <option value="">Tout le dépôt</option>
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
        <Carte
          titre="Feuilles de comptage"
          actions={
            <>
              <select
                className="champ w-auto"
                aria-label="État des inventaires"
                value={filtre}
                onChange={(e) => filtrer(e.target.value)}
              >
                <option value="">Tous les états</option>
                <option value="SOUMIS">À valider</option>
                <option value="BROUILLON">Brouillons</option>
                <option value="VALIDE">Validés</option>
                <option value="ANNULE">Annulés</option>
              </select>
              <Bouton onClick={() => creer(true)}>
                <Plus size={18} />
                Nouvelle feuille
              </Bouton>
            </>
          }
        >
          <Erreur message={liste.erreur || refs.erreur} />
          <Table
            colonnes={['N°', 'Libellé', 'Date', 'Créé par', 'Statut', '']}
            key={filtre}
            lignes={(liste.data ?? [])
              .filter((i) => !filtre || i.statut === filtre)
              .map((i) => [
                i.id,
                i.libelle,
                jour(i.created_at),
                i.createur.nom,
                i.statut,
                <Bouton secondaire onClick={() => setOuvert(i.id)}>
                  Ouvrir
                </Bouton>,
              ])}
          />
        </Carte>
      )}
    </div>
  );
}
