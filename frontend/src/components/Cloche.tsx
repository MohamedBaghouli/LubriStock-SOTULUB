import { tr, locale } from '../i18';
import { useState, useEffect, useRef } from 'react';
import { activerAudio, jouerSon } from '../sons';
import { Bell, Boxes, ClipboardList, Clock, Wrench, CheckCheck, EyeOff, Mail, MailOpen, ArrowRight } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Skeleton } from './ui/skeleton';
import { Erreur } from './ui';
import { useApi } from '../lib';
import { api } from '../api';

export const categories = { STOCK: 'Stock', LOT: 'Lots', DEMANDE: 'Demandes', MAINTENANCE: 'Maintenance' };
export const priorites = { INFO: 'Informative', IMPORTANTE: 'Importante', CRITIQUE: 'Critique' };
const icones = { STOCK: Boxes, LOT: Clock, DEMANDE: ClipboardList, MAINTENANCE: Wrench };
export type Avis = {
  id: number; titre: string; message: string; lien: string; created_at: string; vue_le: string | null;
  categorie: keyof typeof categories; priorite: keyof typeof priorites;
  motif?: 'MASQUEE' | 'RESOLUE'; archivee_le?: string; destinataire?: { id: number; nom: string };
};
type Action = 'lecture' | 'masquer' | 'restaurer' | 'archives';
export const dateAvis = (s: string) => new Date(s).toLocaleString(locale(), {
  timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short',
});
function temps(s: string) {
  const minutes = Math.floor((Date.now() - Date.parse(s)) / 60000);
  if (minutes < 1) return tr('À l’instant');
  const relatif = new Intl.RelativeTimeFormat(locale(), { style: 'short' });
  if (minutes < 60) return relatif.format(-minutes, 'minute');
  if (minutes < 1440) return relatif.format(-Math.floor(minutes / 60), 'hour');
  return relatif.format(-Math.floor(minutes / 1440), 'day');
}

// Les avis en base conservent leurs références et les désignations originales.
export function titreAvis(avis: Pick<Avis, 'titre'>) {
  return avis.titre.replace(/^[^·]+/, titre => tr(titre));
}

export function messageAvis(avis: Pick<Avis, 'categorie' | 'message'>) {
  if (avis.categorie === 'STOCK') {
    return avis.message.replace(/ disponibles · Seuil (?=[^·]+$)/, ' ' + tr('disponibles') + ' · ' + tr('Seuil') + ' ');
  }
  if (avis.categorie === 'MAINTENANCE') {
    return avis.message.replace(/ · (VIDANGE|GRAISSAGE) · (?=[^·]+$)/,
      (_, operation) => ' · ' + tr(operation === 'VIDANGE' ? 'Vidange' : 'Graissage') + ' · ');
  }
  return avis.message;
}

export function useNotifications<T>(chemin: string) {
  const { data, erreur, recharger } = useApi<T>(chemin);
  const [actionErreur, signaler] = useState('');
  const [attente, patienter] = useState(false);
  useEffect(() => {
    const relire = () => { if (!document.hidden) recharger(); };
    const timer = window.setInterval(relire, 60000);
    window.addEventListener('focus', relire);
    window.addEventListener('notifications-modifiees', recharger);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', relire);
      window.removeEventListener('notifications-modifiees', recharger);
    };
  }, [recharger]);
  useEffect(() => { signaler(''); }, [chemin]);
  async function agir(action: Action, ids?: number[], vue = true) {
    signaler('');
    patienter(true);
    try {
      const methode = action === 'lecture' ? 'PATCH' : action === 'archives' ? 'DELETE' : 'POST';
      const corps = action === 'lecture' ? (ids ? { ids, vue } : { toutes: true, vue }) : { ids };
      await api('/notifications/' + action, methode, corps);
      if (action === 'lecture') window.dispatchEvent(new Event('demande-lue'));
      return true;
    } catch (e) {
      signaler((e as Error).message);
      recharger();
      return false;
    } finally {
      patienter(false);
    }
  }
  async function consulter(n: Avis) {
    if (!n.vue_le && !n.motif && !(await agir('lecture', [n.id]))) return false;
    location.hash = n.lien;
    return true;
  }
  return { data, erreur: actionErreur || erreur, recharger, attente, agir, consulter };
}

export function IconeAvis({ avis }: { avis: Avis }) {
  const Icon = icones[avis.categorie];
  return <i className="icone-avis" data-priorite={avis.priorite} title={tr(priorites[avis.priorite])}>
    <Icon size={17} aria-hidden="true" />
  </i>;
}

export function Cloche() {
  const [ouvert, afficher] = useState(false);
  const { data, erreur, recharger, attente, agir, consulter } =
    useNotifications<{ non_vues: number; lignes: Avis[]; dernier_id: number }>('/notifications/resume');
  const total = data?.non_vues ?? 0;
  const dernierId = useRef<number | null>(null);
  useEffect(() => {
    if (!data) return;
    const precedent = dernierId.current;
    dernierId.current = Math.max(precedent ?? 0, data.dernier_id);
    if (precedent !== null && data.lignes.some(n => n.id > precedent && !n.vue_le)) {
      void jouerSon('songios');
    }
  }, [data]);
  useEffect(() => {
    // Une session restaurée ne passe pas par le formulaire de connexion.
    window.addEventListener('click', activerAudio);
    window.addEventListener('keydown', activerAudio);
    return () => {
      window.removeEventListener('click', activerAudio);
      window.removeEventListener('keydown', activerAudio);
    };
  }, []);
  useEffect(() => {
    const fermer = () => afficher(false);
    window.addEventListener('hashchange', fermer);
    return () => window.removeEventListener('hashchange', fermer);
  }, []);
  return (
    <Popover open={ouvert} onOpenChange={v => { afficher(v); if (v) recharger(); }}>
      <PopoverTrigger asChild>
        <button className="outil cloche" title={tr("Notifications")} aria-label={tr('Notifications ({n} non vues)', { n: total })}>
          <Bell />
          {total > 0 && <b aria-hidden="true">{total > 99 ? '99+' : total}</b>}
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={tr("Notifications")} className="panneau-avis">
        <header className="flex flex-wrap items-center justify-between gap-2 p-4">
          <h2 className="text-base font-bold">{tr("Notifications")}</h2>
          <button className="action-avis" disabled={attente || !total} onClick={() => agir('lecture')}>
            <CheckCheck size={16} /> {tr("Tout marquer comme vu")}
          </button>
        </header>
        <Erreur message={erreur} />
        {!data && !erreur && <section role="status" aria-label={tr("Chargement")} className="grid gap-2 p-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-16" />)}
        </section>}
        {data && !data.lignes.length && <p className="vide">{tr("Aucune notification en cours.")}</p>}
        <ul>
          {data?.lignes.map(n => {
            const lecture = n.vue_le ? tr('Marquer comme non vue') : tr('Marquer comme vue');
            return (
              <li key={n.id} data-vue={!!n.vue_le}>
                <button disabled={attente} className="flex flex-1 gap-3 text-left" onClick={async () => {
                  if (await consulter(n)) afficher(false);
                }}>
                  <IconeAvis avis={n} />
                  <section className="grid gap-1">
                    <strong>{titreAvis(n)}</strong>
                    <small>{messageAvis(n)}</small>
                    <time dateTime={n.created_at} title={dateAvis(n.created_at)}>{temps(n.created_at)}</time>
                  </section>
                </button>
                <button className="outil" disabled={attente} title={lecture} aria-label={lecture}
                  onClick={() => agir('lecture', [n.id], !n.vue_le)}>
                  {n.vue_le ? <Mail size={16} /> : <MailOpen size={16} />}
                </button>
                <button className="outil" disabled={attente} title={tr("Masquer")} aria-label={tr("Masquer")}
                  onClick={() => agir('masquer', [n.id])}><EyeOff size={16} /></button>
              </li>
            );
          })}
        </ul>
        <a className="action-avis" href="#/notifications" onClick={() => afficher(false)}>
          {tr("Afficher toutes les notifications")} <ArrowRight size={16} />
        </a>
      </PopoverContent>
    </Popover>
  );
}
