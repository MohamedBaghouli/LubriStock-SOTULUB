import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { api, jeton } from '../api';
import { Champ, Formulaire } from '../components/ui';
import { Identite, Localisation, PhotoUsine, jury } from '../components/Marque';
import type { User } from '../types';

export default function Login({ onConnexion }: { onConnexion: (u: User) => void }) {
  const [visible, setVisible] = useState(false);
  return (
    <main className="connexion">
      <div className="login-panel">
        <div className="intro">
          <PhotoUsine />
          <Identite />
          <h1>Gestion des stocks<br/>de lubrifiants</h1>
          <Localisation />
        </div>
        <div className="login-form">
          <p className="eyebrow">{jury ? 'LubriStock · Démo jury' : 'LubriStock'}</p>
          <h2>Connexion</h2>
          <p className="mb-7 text-sm text-slate-600">Identifiez-vous pour accéder à votre dépôt.</p>
          <Formulaire bouton="Se connecter" action={async (v) => {
            const r = await api<{ token: string; user: User }>('/auth/login', 'POST', v);
            jeton.ecrire(r.token);
            onConnexion(r.user);
          }}>
            <div className="col-span-full">
              <Champ label="Adresse e-mail">
                <span className="login-field"><Mail/><input name="email" type="email" autoComplete="username" placeholder="vous@entreprise.tn" required className="champ" /></span>
              </Champ>
            </div>
            <div className="col-span-full">
              <Champ label="Mot de passe">
                <span className="login-field"><LockKeyhole/>
                  <input name="mot_de_passe" type={visible ? 'text' : 'password'} autoComplete="current-password" required className="champ" placeholder="••••••••••" />
                  <button type="button" aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={()=>setVisible(!visible)}>
                    {visible ? <EyeOff/> : <Eye/>}
                  </button>
                </span>
              </Champ>
            </div>
          </Formulaire>
          <p className="mention-pfe">Projet de fin d’études · 2026</p>
        </div>
      </div>
    </main>
  );
}
