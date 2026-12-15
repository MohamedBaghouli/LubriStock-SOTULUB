import { useState } from 'react';
import { UserPlus, Pencil, History, UserRoundCheck, UserRoundX, LogOut } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import Journal, { horodatage } from './Journal';
import { api } from '../api';
import { Bouton, Recherche, Champ, Erreur, Formulaire, Table } from '../components/ui';
import { libelle, useApi } from '../lib';
import type { Role, User } from '../types';

export type Compte = User & { derniere_connexion: string | null; email: string; actif: boolean };
const ROLES: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE'];

export default function Utilisateurs({
  user,
  filtreRole,
  actifs,
  journal,
  acteur,
}: {
  user: User;
  filtreRole: string | null;
  actifs: boolean;
  journal: boolean;
  acteur: string;
}) {
  const comptes = useApi<Compte[]>('/utilisateurs');
  const [nouveau, ouvrir] = useState(false);
  const [compte, selectionner] = useState<Compte>();
  const [edition, modifier] = useState<Compte>();
  const [sessions, revoquer] = useState<Compte>();
  const [mot, chercher] = useState('');
  const [role, filtrer] = useState(ROLES.find((r) => r === filtreRole) ?? '');
  const [actifsSeuls, limiter] = useState(actifs);
  return (
    <div className="space-y-4">
      <nav className="onglets" aria-label="Administration">
        <button aria-pressed={!journal} onClick={() => (location.hash = '/utilisateurs')}>
          Comptes
        </button>
        <button aria-pressed={journal} onClick={() => (location.hash = '/utilisateurs/journal')}>
          Journal d’activité
        </button>
      </nav>
      <Erreur message={comptes.erreur} />
      {journal ? (
        <Journal comptes={comptes.data ?? []} initial={acteur} />
      ) : (
        <>
          <section className="barre">
            <Recherche nom="Rechercher un utilisateur" valeur={mot} modifier={chercher} />
            <select
              className="champ"
              value={role}
              onChange={(e) => filtrer(e.target.value)}
              aria-label="Filtrer par rôle"
            >
              <option value="">Tous les rôles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {libelle(r)}
                </option>
              ))}
            </select>
            <label className="inline-flex gap-2 items-center text-sm">
              <input type="checkbox" checked={actifsSeuls} onChange={(e) => limiter(e.target.checked)} />
              Actifs uniquement
            </label>
            <Bouton onClick={() => ouvrir(true)}>
              <UserPlus size={18} />
              Nouvel utilisateur
            </Bouton>
          </section>
          <section className="carte registre">
            <Table
              key={mot + role + actifsSeuls}
              attente={!comptes.data && !comptes.erreur}
              colonnes={['Utilisateur', 'Rôle', 'Statut', 'Dernière connexion', '']}
              lignes={(comptes.data ?? [])
                .filter(
                  (c) =>
                    (!actifsSeuls || c.actif) &&
                    (!role || c.role === role) &&
                    (c.nom + ' ' + c.email).toLowerCase().includes(mot.toLowerCase()),
                )
                .map((c) => [
                  <div className="grid gap-0.5">
                    <strong>{c.nom}</strong>
                    <small className="text-slate-500">{c.email}</small>
                  </div>,
                  libelle(c.role),
                  <strong className={c.actif ? 'text-emerald-700' : 'text-slate-500'}>
                    {c.actif ? 'Actif' : 'Désactivé'}
                  </strong>,
                  c.derniere_connexion ? horodatage(c.derniere_connexion) : 'Aucune enregistrée',
                  <div className="flex gap-1">
                    <a
                      href={'#/utilisateurs/journal?acteur=' + c.id}
                      className="outil"
                      title="Voir l’activité"
                      aria-label={'Activité de ' + c.nom}
                    >
                      <History size={17} />
                    </a>
                    {c.id !== user.id && (
                      <>
                        <button
                          className="outil"
                          title="Modifier"
                          aria-label={'Modifier ' + c.nom}
                          onClick={() => modifier(c)}
                        >
                          <Pencil size={16} />
                        </button>
                        {c.actif && (
                          <button
                            className="outil"
                            title="Révoquer les sessions"
                            aria-label={'Révoquer les sessions de ' + c.nom}
                            onClick={() => revoquer(c)}
                          >
                            <LogOut size={17} />
                          </button>
                        )}
                        <button
                          className="outil"
                          title={c.actif ? 'Désactiver' : 'Réactiver'}
                          aria-label={(c.actif ? 'Désactiver ' : 'Réactiver ') + c.nom}
                          onClick={() => selectionner(c)}
                        >
                          {c.actif ? <UserRoundX size={18} /> : <UserRoundCheck size={18} />}
                        </button>
                      </>
                    )}
                  </div>,
                ])}
            />
          </section>
          {sessions && (
            <Confirmer
              danger
              titre="Révoquer les sessions"
              fermer={() => revoquer(undefined)}
              texte={sessions.nom + ' devra se reconnecter sur tous ses appareils. Son compte restera actif.'}
              bouton="Révoquer"
              action={async () => {
                await api('/utilisateurs/' + sessions.id, 'PATCH', { revoquer: true });
                notifier('Sessions révoquées.');
              }}
            />
          )}
          {edition && (
            <Modal compacte titre="Modifier le compte" icone={Pencil} fermer={() => modifier(undefined)}>
              <Formulaire
                bouton="Enregistrer"
                apres={() => {
                  modifier(undefined);
                  comptes.recharger();
                }}
                action={async (v) => {
                  await api('/utilisateurs/' + edition.id, 'PATCH', {
                    nom: v.nom,
                    ...(v.role !== edition.role ? { role: v.role } : {}),
                  });
                }}
              >
                <Champ label="Nom">
                  <input
                    className="champ"
                    name="nom"
                    required
                    defaultValue={edition.nom}
                    minLength={2}
                    maxLength={100}
                  />
                </Champ>
                <Champ label="Rôle">
                  <select name="role" defaultValue={edition.role} className="champ">
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {libelle(r)}
                      </option>
                    ))}
                  </select>
                </Champ>
                <p className="col-span-full text-sm text-slate-500">
                  Un changement de rôle oblige cet utilisateur à se reconnecter.
                </p>
              </Formulaire>
            </Modal>
          )}
          {compte && (
            <Confirmer
              titre={compte.actif ? 'Désactiver le compte' : 'Réactiver le compte'}
              danger={compte.actif}
              fermer={() => selectionner(undefined)}
              texte={
                compte.nom +
                ' (' +
                compte.email +
                ') ' +
                (compte.actif ? 'perdra son accès à LubriStock.' : 'pourra à nouveau se connecter.')
              }
              bouton={compte.actif ? 'Désactiver' : 'Réactiver'}
              action={async () => {
                await api('/utilisateurs/' + compte.id, 'PATCH', { actif: !compte.actif });
                comptes.recharger();
                notifier('Accès mis à jour.');
              }}
            />
          )}
          {nouveau && (
            <Modal titre="Nouvel utilisateur" icone={UserPlus} fermer={() => ouvrir(false)}>
              <Formulaire
                bouton="Créer"
                apres={() => {
                  ouvrir(false);
                  comptes.recharger();
                }}
                action={async (v) => {
                  await api('/utilisateurs', 'POST', v);
                }}
              >
                <Champ label="Nom">
                  <input className="champ" name="nom" minLength={2} maxLength={100} required />
                </Champ>
                <Champ label="E-mail">
                  <input className="champ" name="email" type="email" required />
                </Champ>
                <Champ label="Rôle">
                  <select className="champ" name="role" defaultValue="MAGASINIER">
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {libelle(r)}
                      </option>
                    ))}
                  </select>
                </Champ>
                <Champ label="Mot de passe (10 caractères min.)">
                  <input
                    className="champ"
                    name="mot_de_passe"
                    autoComplete="new-password"
                    type="password"
                    minLength={10}
                    required
                  />
                </Champ>
              </Formulaire>
            </Modal>
          )}
        </>
      )}
    </div>
  );
}
