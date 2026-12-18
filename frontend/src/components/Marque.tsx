import { tr } from '../i18';
import { Modal } from './Modal';
import { useState } from 'react';
import { Info, MapPin } from 'lucide-react';

const societe = 'Société Tunisienne de Lubrifiants';
const site = 'Usine de Bizerte';
export const jury = import.meta.env.VITE_JURY === '1';

export function Logo() {
  return <img className="logo-sotulub" src="/sotulub/logo.png" alt="SOTULUB" width="821" height="829" />;
}

export function PhotoUsine() {
  return (
    <img
      className="photo-usine"
      src="/sotulub/login-poster.webp"
      width="640"
      height="360"
      alt={tr("Installations industrielles de SOTULUB à Bizerte")}
    />
  );
}

export function Identite() {
  return (
    <div className="identite">
      <Logo />
      <div>
        <strong>SOTULUB</strong>
        <p>{tr(societe)}</p>
      </div>
    </div>
  );
}

export function Localisation() {
  return (
    <p className="localisation">
      <MapPin size={17} />
      {tr(site)} {tr("· Tunisie")}
    </p>
  );
}

export default function Marque() {
  return (
    <div className="marque">
      <Logo />
      <div>
        Lubri<strong>Stock</strong>
        <p>{jury ? tr('Bizerte · Démo jury') : tr('SOTULUB · Bizerte')}</p>
      </div>
    </div>
  );
}

export function EnteteDocument() {
  return (
    <header className="entete-document">
      <Identite />
      <div>
        <strong>{tr(site)}</strong>
        <p>{tr("LubriStock · Projet de fin d’études")}</p>
      </div>
    </header>
  );
}

export function APropos() {
  const [ouvert, ouvrir] = useState(false);
  return (
    <>
      <button className="a-propos" title={tr("À propos du projet")} onClick={() => ouvrir(true)}>
        <Info size={18} /> {tr("À propos du projet")}
      </button>
      {ouvert && (
        <Modal titre={tr("À propos du projet")} icone={Info} compacte lecture fermer={() => ouvrir(false)}>
          <article className="presentation">
            <PhotoUsine />
            <div className="presentation-texte">
              <p className="eyebrow">{tr("Projet de fin d’études · 2026")}</p>
              <h2 id="titre-projet">LubriStock</h2>
              <p>
                {tr("Ce projet de fin d’études en informatique appliquée à la gestion a été réalisé au sein de l’usine de Bizerte de la")} {tr(societe)} (SOTULUB).
              </p>
              <p>
                {tr("L’application permet de suivre les stocks d’huiles et de graisses, les mouvements par lot, les inventaires et les commandes fournisseurs.")}
              </p>
              <Identite />
            </div>
          </article>
        </Modal>
      )}
    </>
  );
}
