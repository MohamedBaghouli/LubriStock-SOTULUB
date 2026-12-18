import { tr } from '../i18';
import FondConnexion from '../components/FondConnexion';
import { activerAudio, jouerSon } from '../sons';
import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail, Pause, Play } from 'lucide-react';
import { api, jeton } from '../api';
import { Champ, Formulaire } from '../components/ui';
import { Logo } from '../components/Marque';
import type { User } from '../types';

const partenaires: { fichier: string; nom: string; site?: string; large?: boolean }[] = [
  { fichier: 'anpe', nom: 'ANPE', site: 'https://www.anpe.nat.tn/Fr/' },
  { fichier: 'anged', nom: 'ANGed', site: 'http://www.anged.nat.tn/', large: true },
  { fichier: 'ministere', nom: 'Ministère de l’Industrie, des Mines et de l’Énergie', site: 'https://www.energiemines.gov.tn/fr/accueil/', large: true },
  { fichier: 'agil', nom: 'Agil Energy', site: 'https://www.agilenergy.com.tn/' },
  { fichier: 'ola', nom: 'OLA Energy Tunisie', site: 'https://www.olaenergy.com/fr/tunisia', large: true },
];

function BandePartenaires() {
  const [pause, setPause] = useState(false);
  const action = pause ? tr('Reprendre le défilement des logos') : tr('Mettre le défilement des logos en pause');
  return (
    <section className="partenaires" aria-label={tr("Partenaires de SOTULUB")}>
      <section className="partenaires-fenetre">
        <section className="partenaires-piste" data-pause={pause}>
          {[0, 1].map(copie => (
            <ul key={copie} aria-hidden={copie === 1}>
              {partenaires.map(({ fichier, nom, site, large }) => (
                <li key={fichier}>
                  <a
                    href={site || '/404.html'}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={copie ? -1 : undefined}
                    aria-label={`${tr(nom)} ${tr('(nouvel onglet)')}`}
                    title={tr(nom)}
                  >
                    <img className={large ? 'logo-large' : undefined} src={`/sotulub/partenaires/${fichier}.png`} alt={tr(nom)} width="146" height="118" />
                  </a>
                </li>
              ))}
            </ul>
          ))}
        </section>
      </section>
      <button type="button" aria-label={action} title={action} onClick={() => setPause(!pause)}>
        {pause ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
      </button>
    </section>
  );
}

export default function Login({ onConnexion, message }: { onConnexion: (u: User) => void; message?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <main className="connexion">
      <FondConnexion />
      <header className="login-masthead">
        <strong>SOTULUB</strong>
        <p>{tr("Société Tunisienne de Lubrifiants")}</p>
      </header>
      <section className="login-panel" aria-labelledby="login-title">
        <header className="login-heading">
          <h1 id="login-title" className="sr-only">{tr("Connexion")}</h1>
          <Logo />
        </header>
        {message && <p className="login-message" role="status">{tr(message)}</p>}
        <Formulaire confirmation={false} notifierSucces={false} bouton={tr("Se connecter")} action={async v => {
          activerAudio();
          const r = await api<{ token: string; user: User }>('/auth/login', 'POST', v);
          jeton.ecrire(r.token);
          if (!r.user.changement_mdp_requis) void jouerSon('window');
          onConnexion(r.user);
        }}>
          <section className="col-span-full">
            <Champ label={tr("Adresse e-mail")}>
              <section className="login-field">
                <Mail aria-hidden="true" />
                <input name="email" type="email" autoComplete="username" placeholder={tr("vous@entreprise.tn")} required className="champ" />
              </section>
            </Champ>
          </section>
          <section className="col-span-full">
            <Champ label={tr("Mot de passe")}>
              <section className="login-field">
                <LockKeyhole aria-hidden="true" />
                <input name="mot_de_passe" type={visible ? 'text' : 'password'} autoComplete="current-password" required className="champ" placeholder={tr("Votre mot de passe")} />
                <button type="button" aria-label={visible ? tr('Masquer le mot de passe') : tr('Afficher le mot de passe')} aria-pressed={visible} onClick={() => setVisible(!visible)}>
                  {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </section>
            </Champ>
          </section>
        </Formulaire>
        <footer className="login-card-footer">
          <a className="login-confidentialite" href="/confidentialite.html" target="_blank" rel="noopener noreferrer">
            <LockKeyhole aria-hidden="true" /> {tr("Politique de confidentialité")}
          </a>
          <BandePartenaires />
        </footer>
      </section>
      <footer className="login-page-footer">
        <p>{tr("Usine de Bizerte · Tunisie")} <small>{tr("Projet de fin d’études · 2026")}</small></p>

      </footer>
    </main>
  );
}
