import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

const DUREE_SCENE_MS = 3000;
const AVANCE_FONDU_MS = 300;
const DUREE_FONDU = 0.45;

/** Un seul flux vidéo : le fondu ne rejoue ni ne décale les GIF. */
export default function FondConnexion() {
  const racine = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const instantane = useRef<HTMLCanvasElement>(null);
  // Première image stable, y compris avant l'exécution du JavaScript côté client.
  const [reduit, reduire] = useState(true);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const actualiser = () => reduire(media.matches);
    actualiser();
    media.addEventListener('change', actualiser);
    return () => media.removeEventListener('change', actualiser);
  }, []);

  useGSAP(() => {
    const film = video.current;
    const toile = instantane.current;
    if (reduit || !film || !toile) return;
    const dessin = toile.getContext('2d');
    if (!dessin) return;
    let actif = true;
    let rappel: number | null = null;
    let scenePreparee: number | null = null;
    const imagesVideo = typeof film.requestVideoFrameCallback === 'function';
    // Avec currentTime, la vidéo affichée peut devancer l'horloge de lecture.
    const margeMs = imagesVideo ? 0 : 150;
    // Un tween réutilisé à chaque frontière, enregistré dans le contexte useGSAP.
    const fondu = gsap.fromTo(toile, { opacity: 1 }, {
      opacity: 0, duration: DUREE_FONDU, ease: 'power2.inOut',
      paused: true,
    }).progress(1);
    const programmer = () => {
      rappel = imagesVideo
        ? film.requestVideoFrameCallback((_maintenant, meta) => afficher(meta.mediaTime))
        : requestAnimationFrame(() => afficher(film.currentTime));
    };
    const afficher = (temps: number) => {
      rappel = null;
      if (!actif || film.paused || document.hidden) return;
      const tempsMs = Math.round(temps * 1000);
      const scene = Math.floor(tempsMs / DUREE_SCENE_MS);
      const resteMs = DUREE_SCENE_MS - tempsMs % DUREE_SCENE_MS;
      if (scenePreparee !== null && scene !== scenePreparee) {
        // Le calque couvre déjà la coupure, y compris au retour à zéro.
        scenePreparee = null;
        fondu.restart();
      }
      if (resteMs <= AVANCE_FONDU_MS && resteMs > margeMs && film.readyState >= 2) {
        dessin.drawImage(film, 0, 0, toile.width, toile.height);
        if (scenePreparee === null) {
          scenePreparee = scene;
          fondu.pause().progress(0);
        }
      }
      programmer();
    };
    const demarrer = () => {
      if (rappel !== null || !actif) return;
      if (scenePreparee === null && fondu.progress() < 1) fondu.play();
      programmer();
    };
    const arreter = () => {
      if (rappel !== null) {
        if (imagesVideo) film.cancelVideoFrameCallback(rappel);
        else cancelAnimationFrame(rappel);
      }
      rappel = null;
      fondu.pause();
    };
    film.addEventListener('playing', demarrer);
    film.addEventListener('pause', arreter);
    if (!film.paused) demarrer();
    return () => {
      actif = false;
      arreter();
      film.removeEventListener('playing', demarrer);
      film.removeEventListener('pause', arreter);
    };
  }, { scope: racine, dependencies: [reduit], revertOnUpdate: true });

  useEffect(() => {
    const actualiser = () => {
      if (!reduit && !document.hidden) {
        void video.current?.play().catch(() => { /* Affiche fixe si la lecture est refusée. */ });
      } else video.current?.pause();
    };
    actualiser();
    document.addEventListener('visibilitychange', actualiser);
    return () => document.removeEventListener('visibilitychange', actualiser);
  }, [reduit]);

  return <section ref={racine} className="login-background-frame" aria-hidden="true">
    <video ref={video} className="login-background"
      src={reduit ? undefined : '/sotulub/login-background.webm?v=3'}
      poster="/sotulub/login-poster.webp" autoPlay={!reduit}
      loop muted playsInline preload={reduit ? 'none' : 'metadata'} tabIndex={-1} />
    <canvas ref={instantane} className="login-transition" width={1280} height={720} />
  </section>;
}
