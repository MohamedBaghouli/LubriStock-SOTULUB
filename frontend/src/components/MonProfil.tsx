import { tr } from '../i18';
import { useContext, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { Layout, LayoutContent } from '@astryxdesign/core/Layout';
import { api } from '../api';
import { libelle } from '../lib';
import type { User } from '../types';
import { ContexteModal } from './Modal';
import { Bouton, Champ, Erreur, Formulaire } from './ui';

type Profil = { user: User; actualiser: (user: User) => void };
type Changement = { terminer: () => void };

async function miniature(fichier: File) {
  const image = await createImageBitmap(fichier);
  try {
    const cote = Math.min(image.width, image.height);
    const toile = document.createElement('canvas');
    toile.width = toile.height = 160;
    const dessin = toile.getContext('2d');
    if (!dessin) throw new Error();
    dessin.imageSmoothingQuality = 'high';
    dessin.drawImage(image, (image.width - cote) / 2, (image.height - cote) / 2, cote, cote, 0, 0, 160, 160);
    return toile.toDataURL('image/png');
  } finally {
    image.close();
  }
}

function Informations({ user, actualiser }: Profil) {
  const modal = useContext(ContexteModal);
  const [email, saisirEmail] = useState(user.email);
  const fichier = useRef<HTMLInputElement>(null);
  const [photo, choisirPhoto] = useState(user.photo ?? null);
  const [lecture, patienter] = useState(false);
  const [erreur, signaler] = useState('');
  async function importer(image: File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || image.size > 5 * 1024 * 1024) {
      signaler('Choisissez une image JPG, PNG ou WebP de 5 Mo maximum.');
      return;
    }
    patienter(true);
    signaler('');
    try {
      choisirPhoto(await miniature(image));
    } catch {
      signaler('Impossible de lire cette image. Choisissez un autre fichier.');
    } finally {
      patienter(false);
    }
  }
  const changementEmail = email.trim().toLowerCase() !== user.email.toLowerCase();
  return (
    <Formulaire
      bouton={tr("Enregistrer")}
      bloque={lecture}
      apres={modal?.fermer}
      action={async (valeurs) => {
        const compte = await api<User>('/compte', 'PATCH', {
          ...valeurs, photo: photo === (user.photo ?? null) ? undefined : photo,
        });
        actualiser(compte);
        return tr('Profil enregistré.');
      }}
    >
      <section className="col-span-full space-y-3">
        <section className="flex items-center gap-4" aria-busy={lecture}>
          <figure className="grid size-16 shrink-0 place-items-center rounded-full bg-(--soft) font-bold text-(--deep)">
            {photo ? <img src={photo} alt={tr('Photo de profil')} className="size-full rounded-full object-cover" />
              : user.nom.slice(0, 2).toUpperCase()}
          </figure>
          <section className="grid gap-1.5">
            <input hidden ref={fichier} type="file" accept="image/jpeg,image/png,image/webp" aria-label={tr('Photo de profil')}
              onChange={e => {
                const image = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (image) void importer(image);
              }} />
            <section className="flex flex-wrap items-center gap-2">
              <Bouton secondaire disabled={lecture || modal?.envoi} onClick={() => fichier.current?.click()}>
                <Camera size={16} aria-hidden="true" />
                {photo ? tr('Changer la photo') : tr('Importer une photo')}
              </Bouton>
              {photo && <button type="button" className="outil" title={tr('Retirer la photo')} aria-label={tr('Retirer la photo')}
                disabled={lecture || modal?.envoi} onClick={() => { choisirPhoto(null); signaler(''); }}>
                <Trash2 size={16} aria-hidden="true" />
              </button>}
            </section>
            <small className="text-(--muted)">{tr('JPG, PNG ou WebP · 5 Mo maximum')}</small>
          </section>
        </section>
        <Erreur message={erreur} />
        <Champ label={tr("Nom")}>
          <input className="champ" name="nom" defaultValue={user.nom} minLength={2} maxLength={100} required autoComplete="name" />
        </Champ>
        <Champ label={tr("Adresse e-mail")}>
          <input className="champ" name="email" type="email" value={email} onChange={e => saisirEmail(e.target.value)} required autoComplete="email" />
        </Champ>
        {changementEmail && (
          <Champ label={tr("Mot de passe actuel pour confirmer la nouvelle adresse")}>
            <input className="champ" name="mot_de_passe_actuel" type="password" required autoComplete="current-password" />
          </Champ>
        )}
      </section>
    </Formulaire>
  );
}

function MotDePasse({ terminer }: Changement) {
  return (
    <Formulaire
      bouton={tr("Enregistrer")}
      confirmation={{
        titre: tr('Modifier le mot de passe ?'),
        texte: tr('Vous devrez vous reconnecter sur tous vos appareils avec votre nouveau mot de passe.'),
      }}
      action={async (valeurs) => {
        if (valeurs.nouveau_mot_de_passe !== valeurs.confirmation)
          throw new Error(tr('Les mots de passe ne correspondent pas.'));
        await api('/compte/mot-de-passe', 'POST', valeurs);
        terminer();
      }}
    >
      <section className="col-span-full space-y-3">
        <p>{tr("Choisissez au moins 10 caractères. Vous devrez ensuite vous reconnecter sur tous vos appareils.")}</p>
        <Champ label={tr("Mot de passe actuel")}>
          <input className="champ" name="mot_de_passe_actuel" type="password" required autoComplete="current-password" />
        </Champ>
        <Champ label={tr("Nouveau mot de passe")}>
          <input className="champ" name="nouveau_mot_de_passe" type="password" minLength={10} maxLength={72} required autoComplete="new-password" />
        </Champ>
        <Champ label={tr("Confirmer le nouveau mot de passe")}>
          <input className="champ" name="confirmation" type="password" minLength={10} maxLength={72} required autoComplete="new-password" />
        </Champ>
      </section>
    </Formulaire>
  );
}

export function MotDePasseInitial({ terminer }: Changement) {
  return <Layout height="auto" contentWidth={640} content={
    <LayoutContent isScrollable={false}>
      <MotDePasse terminer={terminer} />
    </LayoutContent>
  } />;
}

export function MonProfil({ user, actualiser, terminer }: Profil & Changement) {
  const [onglet, choisir] = useState<'infos' | 'mot-de-passe'>('infos');
  const envoi = useContext(ContexteModal)?.envoi;
  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <section>
          <strong>{libelle(user.role)}</strong>
          <p className="text-sm">{tr("SOTULUB · Usine de Bizerte")}</p>
        </section>
      </section>
      <nav className="onglets mb-4" aria-label={tr("Paramètres du profil")}>
        <button type="button" disabled={envoi} aria-pressed={onglet === 'infos'} onClick={() => choisir('infos')}>
          {tr("Informations")}
        </button>
        <button type="button" disabled={envoi} aria-pressed={onglet === 'mot-de-passe'} onClick={() => choisir('mot-de-passe')}>
          {tr("Mot de passe")}
        </button>
      </nav>
      {onglet === 'infos'
        ? <Informations user={user} actualiser={actualiser} />
        : <MotDePasse terminer={terminer} />}
    </>
  );
}
