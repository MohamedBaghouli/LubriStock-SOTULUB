import { TableSelection } from '../components/Archiver';
import { tr } from '../i18';
import BarreFiltres from '../components/BarreFiltres';
import { useState } from 'react';
import { UserPlus, Pencil, History, UserRoundX, LogOut } from 'lucide-react';
import { Modal, Confirmer, notifier } from '../components/Modal';
import Journal, { horodatage } from './Journal';
import { api } from '../api';
import { Champ, Erreur, Formulaire, cellule } from '../components/ui';
import { libelle, useApi } from '../lib';
import type { Role, User } from '../types';

export type Compte = User & { derniere_connexion: string | null; email: string; actif: boolean };
const ROLES: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE'];

export default function Utilisateurs({
  user,
  filtreRole,
  journal,
  acteur,
}: {
  user: User;
  filtreRole: string | null;
  journal: boolean;
  acteur: string;
}) {
  const comptes = useApi<Compte[]>(journal ? '/utilisateurs' : '/utilisateurs?photos=1');
  const [ongletEdition, choisirEdition] = useState<'profil' | 'mot-de-passe'>('profil');
  const [enregistrement, enregistrer] = useState(false);
  const [nouveau, ouvrir] = useState(false);
  const [compte, selectionner] = useState<Compte>();
  const [edition, modifier] = useState<Compte>();
  const [sessions, revoquer] = useState<Compte>();
  const [mot, chercher] = useState('');
  const [role, filtrer] = useState(ROLES.find((r) => r === filtreRole) ?? '');
  return (
    <div className="space-y-4">
      <nav className="onglets" aria-label={tr("Administration")}>
        <button aria-pressed={!journal} onClick={() => (location.hash = '/utilisateurs')}>
          {tr("Comptes")}
        </button>
        <button aria-pressed={journal} onClick={() => (location.hash = '/utilisateurs/journal')}>
          {tr("Journal d’activité")}
        </button>
      </nav>
      <Erreur message={comptes.erreur} />
      {journal ? (
        <Journal comptes={comptes.data ?? []} initial={acteur} />
      ) : (
        <>
          <BarreFiltres
            label={tr("Filtres et actions des utilisateurs")}
            recherche={{ nom: tr('Rechercher un utilisateur'), valeur: mot, modifier: chercher }}
            filtres={[{
              label: tr('Filtrer par rôle'), value: role, onChange: filtrer,
              options: [{ value: '', label: tr('Tous les rôles') }, ...ROLES.map(value => ({ value, label: libelle(value) }))],
            }]}
            reinitialiser={mot || role ? () => { chercher(''); filtrer(''); } : undefined}
            actions={[{ label: tr('Nouvel utilisateur'), variant: 'primary', icon: <UserPlus className="size-4" />, onClick: () => ouvrir(true) }]}
          />
          <section className="carte registre">
            <TableSelection
              module="Utilisateur" libelle={c => c.nom + ' · ' + c.email} actualiser={comptes.recharger}
              admissible={c => c.id !== user.id}
              key={mot + role}
              attente={!comptes.data && !comptes.erreur}
              fixes={[0]}
              colonnes={[tr('Photo'), tr('Utilisateur'), tr('Rôle'), tr('Statut'), tr('Dernière connexion'), '']}
              donnees={(comptes.data ?? [])
                .map(c => c.id === user.id ? { ...c, nom: user.nom, email: user.email, photo: user.photo } : c)
                .filter(
                  (c) =>
                    c.actif &&
                    (!role || c.role === role) &&
                    (c.nom + ' ' + c.email).toLowerCase().includes(mot.toLowerCase()),
                )}
              cellules={(c) => [
                  <figure className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-(--soft) text-sm font-bold text-(--deep)">
                    {c.photo
                      ? <img src={c.photo} alt={tr('Photo de profil') + ' · ' + c.nom} className="size-full rounded-full object-cover" />
                      : c.nom.slice(0, 2).toUpperCase()}
                  </figure>,
                  cellule(c.nom, <div className="grid gap-0.5">
                    <strong>{c.nom}</strong>
                    <small className="text-slate-500">{c.email}</small>
                  </div>),
                  libelle(c.role),
                  cellule(tr('Actif'), <strong className="text-emerald-700">{tr('Actif')}</strong>),
                  cellule(c.derniere_connexion, c.derniere_connexion ? horodatage(c.derniere_connexion) : tr('Aucune enregistrée')),
                  <div className="flex gap-1">
                    <a
                      href={'#/utilisateurs/journal?acteur=' + c.id}
                      className="outil"
                      title={tr("Voir l’activité")}
                      aria-label={tr('Activité de ') + c.nom}
                    >
                      <History size={17} />
                    </a>
                    {c.id !== user.id && (
                      <>
                        <button
                          className="outil"
                          title={tr("Modifier le compte et le mot de passe")}
                          aria-label={tr('Modifier ') + c.nom}
                          onClick={() => { choisirEdition('profil'); modifier(c); }}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                            className="outil"
                            title={tr("Révoquer les sessions")}
                            aria-label={tr('Révoquer les sessions de ') + c.nom}
                            onClick={() => revoquer(c)}
                          >
                            <LogOut size={17} />
                        </button>
                        <button
                          className="outil"
                          title={tr('Désactiver')}
                          aria-label={tr('Désactiver ') + c.nom}
                          onClick={() => selectionner(c)}
                        >
                          <UserRoundX size={18} />
                        </button>
                      </>
                    )}
                  </div>,
                ]}
            />
          </section>
          {sessions && (
            <Confirmer
              danger
              titre={tr("Révoquer les sessions")}
              fermer={() => revoquer(undefined)}
              texte={sessions.nom + tr(' devra se reconnecter sur tous ses appareils. Son compte restera actif.')}
              bouton={tr("Révoquer")}
              action={async () => {
                await api('/utilisateurs/' + sessions.id, 'PATCH', { revoquer: true });
                notifier(tr('Sessions révoquées.'));
              }}
            />
          )}
          {edition && (
            <Modal compacte titre={tr("Modifier le compte")} icone={Pencil} attente={enregistrement} fermer={() => modifier(undefined)}>
              <nav className="onglets" aria-label={tr("Modification du compte")}>
                <button type="button" disabled={enregistrement} aria-pressed={ongletEdition === 'profil'} onClick={() => choisirEdition('profil')}>{tr("Informations et e-mail")}</button>
                <button type="button" disabled={enregistrement} aria-pressed={ongletEdition === 'mot-de-passe'} onClick={() => choisirEdition('mot-de-passe')}>{tr("Mot de passe")}</button>
              </nav>
              {ongletEdition === 'profil' ? (
                <Formulaire
    key="profil"
                  bouton={tr("Enregistrer")}
                  apres={() => {
                    modifier(undefined);
                    comptes.recharger();
                  }}
                  action={async (v) => {
                    enregistrer(true);
                    try {
                      await api('/utilisateurs/' + edition.id, 'PATCH', {
                        nom: v.nom,
                        email: v.email,
                        ...(v.role !== edition.role ? { role: v.role } : {}),
                      });
                    } finally {
                      enregistrer(false);
                    }
                  }}
                >
                  <Champ label={tr("Nom")}>
                    <input
                      className="champ"
                      name="nom"
                      required
                      defaultValue={edition.nom}
                      minLength={2}
                      maxLength={100}
                    />
                  </Champ>
                  <Champ label={tr("E-mail")}>
                    <input className="champ" name="email" type="email" autoComplete="off" required defaultValue={edition.email} />
                  </Champ>
                  <Champ label={tr("Rôle")}>
                    <select name="role" defaultValue={edition.role} className="champ">
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {libelle(r)}
                        </option>
                      ))}
                    </select>
                  </Champ>
                  <p className="col-span-full text-sm text-slate-500">
                    {tr("Un changement d’e-mail ou de rôle oblige cet utilisateur à se reconnecter.")}
                  </p>
                </Formulaire>
              ) : (
                <Formulaire
                  key="mot-de-passe"
                  bouton={tr("Réinitialiser le mot de passe")}
                  apres={() => modifier(undefined)}
                  action={async v => {
                    if (v.mot_de_passe !== v.confirmation) throw new Error(tr('Les mots de passe ne correspondent pas.'));
                    enregistrer(true);
                    try {
                      await api('/utilisateurs/' + edition.id + '/reinitialiser-mot-de-passe', 'POST', v);
                      return tr('Mot de passe temporaire enregistré. Transmettez-le à cet utilisateur.');
                    } finally {
                      enregistrer(false);
                    }
                  }}
                >
                  <p className="col-span-full">{tr("Définissez un mot de passe temporaire pour")} {edition.nom} {tr("et transmettez-le personnellement. Ses sessions seront révoquées et il devra choisir un nouveau mot de passe.")}</p>
                  <Champ label={tr("Mot de passe temporaire")}><input className="champ" name="mot_de_passe" type="password" autoComplete="new-password" minLength={10} maxLength={72} required /></Champ>
                  <Champ label={tr("Confirmer le mot de passe temporaire")}><input className="champ" name="confirmation" type="password" autoComplete="new-password" minLength={10} maxLength={72} required /></Champ>
                </Formulaire>
              )}
            </Modal>
          )}
          {compte && (
            <Confirmer
              titre={tr('Désactiver le compte')}
              danger
              fermer={() => selectionner(undefined)}
              texte={
                compte.nom +
                ' (' +
                compte.email +
                ') ' +
                tr('perdra son accès à LubriStock.') + ' ' + tr('Son compte sera archivé.')
              }
              bouton={tr('Désactiver')}
              action={async () => {
                await api('/utilisateurs/' + compte.id, 'PATCH', { actif: false });
                comptes.recharger();
                notifier(tr('Accès mis à jour.'));
              }}
            />
          )}
          {nouveau && (
            <Modal titre={tr("Nouvel utilisateur")} icone={UserPlus} fermer={() => ouvrir(false)}>
              <Formulaire
                bouton={tr("Créer")}
                apres={() => {
                  ouvrir(false);
                  comptes.recharger();
                }}
                action={async (v) => {
                  await api('/utilisateurs', 'POST', v);
                }}
              >
                <Champ label={tr("Nom")}>
                  <input className="champ" name="nom" minLength={2} maxLength={100} required />
                </Champ>
                <Champ label={tr("E-mail")}>
                  <input className="champ" name="email" type="email" required />
                </Champ>
                <Champ label={tr("Rôle")}>
                  <select className="champ" name="role" defaultValue="MAGASINIER">
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {libelle(r)}
                      </option>
                    ))}
                  </select>
                </Champ>
                <Champ label={tr("Mot de passe temporaire (10 caractères min.)")}>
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
