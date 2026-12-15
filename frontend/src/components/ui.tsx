// Small shared UI building blocks.
import {
  Children,
  cloneElement,
  isValidElement,
  FormEvent,
  ReactNode,
  useState,
  useContext,
  useEffect,
  useRef,
} from 'react';

import { Check, ChevronLeft, ChevronRight, Search, Inbox } from 'lucide-react';
import { ContexteModal, notifier } from './Modal';
import { flushSync } from 'react-dom';

export function Recherche({
  nom,
  valeur,
  modifier,
}: {
  nom: string;
  valeur: string;
  modifier: (v: string) => void;
}) {
  return (
    <label className="recherche">
      <Search size={18} />
      <input
        className="champ"
        type="search"
        aria-label={nom}
        placeholder={nom + '…'}
        value={valeur}
        onChange={(e) => modifier(e.target.value)}
      />
    </label>
  );
}

export const Carte = ({
  titre,
  actions,
  children,
}: {
  titre?: string;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section className="carte">
    {(titre || actions) && (
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-800">{titre}</h2>
        <div className="no-print flex flex-wrap gap-2">{actions}</div>
      </header>
    )}
    {children}
  </section>
);

const tons = {
  OK: 'bg-emerald-100 text-emerald-800',
  ALERTE: 'bg-amber-100 text-amber-800',
  SECURITE: 'bg-red-100 text-red-800',
  EXPIRE_BIENTOT: 'bg-amber-100 text-amber-800',
  EXPIRE: 'bg-red-100 text-red-800',
};
const textes = {
  OK: 'Disponible',
  ALERTE: 'Stock bas',
  SECURITE: 'Stock critique',
  EXPIRE_BIENTOT: 'Expire bientôt',
  EXPIRE: 'Expiré',
};
export const Badge = ({ statut }: { statut: keyof typeof tons }) => (
  <span className={`statut whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium ${tons[statut]}`}>
    {textes[statut]}
  </span>
);

export function Table({
  colonnes,
  lignes,
  taille = 10,
  nom,
  attente = false,
  vide = 'Aucun résultat',
}: {
  colonnes: string[];
  lignes: ReactNode[][];
  taille?: number;
  nom?: string;
  attente?: boolean;
  vide?: string;
}) {
  const [page, choisir] = useState(1);
  const pages = Math.ceil(lignes.length / taille);
  const actuelle = Math.max(1, Math.min(pages, page));
  const debut = (actuelle - 1) * taille;
  // Monter uniquement les lignes visibles, sauf pendant l'impression du rapport.
  const [impression, imprimer] = useState(false);
  useEffect(() => {
    if (pages < 2) return;
    const avant = () => flushSync(() => imprimer(true));
    const apres = () => imprimer(false);
    window.addEventListener('beforeprint', avant);
    window.addEventListener('afterprint', apres);
    return () => {
      window.removeEventListener('beforeprint', avant);
      window.removeEventListener('afterprint', apres);
    };
  }, [pages]);
  const visibles = impression ? lignes : lignes.slice(debut, debut + taille);
  const boutons = Array.from(
    { length: Math.min(3, pages) },
    (_, i) => Math.max(1, Math.min(actuelle - 1, pages - 2)) + i,
  );
  const masqueActions = colonnes.at(-1) === '' && !lignes.some((l) => l.at(-1));
  const titres = masqueActions ? colonnes.slice(0, -1) : colonnes;
  return (
    <>
      <div className="table-wrap overflow-x-auto">
        <table className="w-full text-left text-sm" aria-busy={attente}>
          <thead>
            <tr>
              {titres.map((c, i) => (
                <th key={i} scope="col">
                  {c || 'Actions'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((l, i) => (
              <tr key={impression ? i : debut + i}>
                {titres.map((c, j) => (
                  <td key={j} data-titre={c || 'Actions'}>
                    {l[j]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!lignes.length && (
          <p className="vide" role="status">
            <Inbox size={20} />
            {attente ? 'Chargement…' : vide}
          </p>
        )}
      </div>
      {(pages > 1 || (nom && pages === 1)) && (
        <footer className="pagination no-print">
          <small>
            {pages === 1
              ? lignes.length + ' ' + nom + (lignes.length > 1 ? 's' : '')
              : debut + 1 + ' – ' + Math.min(debut + taille, lignes.length) + ' sur ' + lignes.length}
          </small>
          <button
            aria-label="Page précédente"
            disabled={actuelle === 1}
            onClick={() => choisir(actuelle - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          {boutons.map((n) => (
            <button key={n} aria-current={n === actuelle ? 'page' : undefined} onClick={() => choisir(n)}>
              {n}
            </button>
          ))}
          <button
            aria-label="Page suivante"
            disabled={actuelle === pages}
            onClick={() => choisir(actuelle + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </footer>
      )}
    </>
  );
}

export const Champ = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="libelle block min-w-0 text-sm">
    <span className="mb-1.5 block font-medium text-slate-700">{label}</span>
    {children}
  </label>
);

export const Bouton = ({
  secondaire,
  className = '',
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { secondaire?: boolean }) => (
  <button type="button" {...p} className={`btn ${secondaire ? 'btn-2' : ''} ${className}`} />
);

export const Erreur = ({ message }: { message: string }) =>
  message ? (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
      {message}
    </p>
  ) : null;

const ecranCompact = '(max-width: 859px), (max-height: 559px)';

/** Form wrapper: reads fields by `name`, shows errors, blocks double submission. */
export function Formulaire({
  action,
  bouton,
  children,
  apres,
  bloque,
  danger,
  notifierSucces = true,
}: {
  notifierSucces?: boolean;
  danger?: boolean;
  bloque?: boolean;
  action: (valeurs: Record<string, string>) => Promise<string | void>;
  bouton: string;
  children: ReactNode;
  apres?: () => void;
}) {
  const modal = useContext(ContexteModal);
  const [etat, setEtat] = useState({ erreur: '', succes: '', envoi: false });
  const zoneErreur = useRef<HTMLDivElement>(null);
  // Toutes les étapes restent montées pour conserver les saisies et les inclure dans FormData.
  const [index, aller] = useState(0);
  const [compact, reduire] = useState(() => matchMedia(ecranCompact).matches);
  type Groupe = { 'data-etape'?: string; hidden?: boolean };
  const titres = Children.toArray(children).flatMap((c) =>
    isValidElement<Groupe>(c) && c.props['data-etape'] ? [c.props['data-etape']] : [],
  );
  const guide = titres.length > 1 && compact;
  const suivant = guide && index < titres.length - 1;
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (titres.length < 2) return;
    const media = matchMedia(ecranCompact);
    const adapter = () => reduire(media.matches);
    media.addEventListener('change', adapter);
    return () => media.removeEventListener('change', adapter);
  }, [titres.length]);
  function changerEtape(n: number) {
    aller(n);
    requestAnimationFrame(() => titre.current?.focus());
  }
  useEffect(() => {
    if (etat.erreur) zoneErreur.current?.scrollIntoView({ block: 'center' });
  }, [etat.erreur]);
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (etat.envoi || (bloque && !suivant)) return;
    const form = e.currentTarget;
    if (guide) {
      const zone = suivant ? form.querySelector('[data-etape]:not([hidden])') : form;
      const invalide = zone?.querySelector<HTMLInputElement>(
        'input:invalid, select:invalid, textarea:invalid',
      );
      if (invalide) {
        const nom = invalide.closest<HTMLElement>('[data-etape]')?.dataset.etape;
        if (nom) flushSync(() => aller(titres.indexOf(nom)));
        invalide.reportValidity();
        return;
      }
      if (suivant) return changerEtape(index + 1);
    }
    modal?.bloquer(true);
    const valeurs = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '')) as Record<
      string,
      string
    >;
    setEtat({ erreur: '', succes: '', envoi: true });
    try {
      const succes = await action(valeurs);
      setEtat({ erreur: '', succes: succes ?? 'Enregistré.', envoi: false });
      form.reset();
      if (modal && !notifierSucces) window.dispatchEvent(new Event('stock-modifie'));
      if (modal && notifierSucces) notifier(succes || 'Enregistrement effectué.');
      apres?.();
    } catch (x) {
      setEtat({ erreur: (x as Error).message, succes: '', envoi: false });
    } finally {
      modal?.bloquer(false);
    }
  }
  return (
    <form
      noValidate={guide}
      data-suite={guide && index > 0 ? '' : undefined}
      onSubmit={envoyer}
      className={modal ? 'formulaire-modal' : 'space-y-3'}
    >
      <div className={modal ? 'corps-formulaire space-y-3' : 'space-y-3'}>
        {guide && (
          <h3 className="progression" tabIndex={-1} ref={titre}>
            <span>
              {index + 1} / {titres.length}
            </span>{' '}
            {titres[index]}
          </h3>
        )}
        <div className="champs grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {titres.length
            ? Children.map(children, (c) =>
                isValidElement<Groupe>(c) && c.props['data-etape']
                  ? cloneElement(c, { hidden: guide && c.props['data-etape'] !== titres[index] })
                  : c,
              )
            : children}
        </div>
        {etat.erreur && (
          <div ref={zoneErreur}>
            <Erreur message={etat.erreur} />
          </div>
        )}
        {etat.succes && (
          <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
            {etat.succes}
          </p>
        )}
      </div>
      <footer className={modal ? 'pied-modal' : ''}>
        {guide && index > 0 ? (
          <Bouton secondaire disabled={etat.envoi} onClick={() => changerEtape(index - 1)}>
            Retour
          </Bouton>
        ) : (
          modal && (
            <Bouton secondaire disabled={etat.envoi} onClick={modal.fermer}>
              Annuler
            </Bouton>
          )
        )}
        <button className={danger ? 'btn suppression' : 'btn'} disabled={etat.envoi || (bloque && !suivant)}>
          {modal && !danger && !etat.envoi && !suivant && <Check size={17} />}
          {etat.envoi ? 'Envoi…' : suivant ? 'Suivant' : bouton}
          {suivant && <ChevronRight size={17} />}
        </button>
      </footer>
    </form>
  );
}

/** Horizontal bar chart; each unit has its own scale. */
export function Barres({
  donnees,
  format,
}: {
  donnees: { nom: string; valeur: number; unite: string }[];
  format: (v: number, u: string) => string;
}) {
  if (!donnees.length) return <p className="text-sm text-slate-400">Aucune donnée</p>;
  return (
    <ul className="space-y-2">
      {donnees.map((d) => {
        const max = Math.max(...donnees.filter((x) => x.unite === d.unite).map((x) => x.valeur), 1);
        return (
          <li key={d.nom + d.unite} className="text-sm">
            <div className="flex justify-between gap-2">
              <span>{d.nom}</span>
              <span className="font-medium">{format(d.valeur, d.unite)}</span>
            </div>
            <div className="h-2 rounded bg-slate-100">
              <div
                className="h-2 rounded bg-sky-600"
                style={{ width: `${Math.max(0, (d.valeur / max) * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
