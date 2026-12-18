import { tr } from '../i18';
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

import { Check, ChevronRight, Search } from 'lucide-react';
import { Confirmer, ContexteModal, notifier } from './Modal';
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
    {tr(textes[statut])}
  </span>
);

export { Tableau as Table, cellule } from './ui/data-table';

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
      {tr(message)}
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
  confirmation = true,
}: {
  confirmation?: boolean | { titre: string; texte: string };
  notifierSucces?: boolean;
  danger?: boolean;
  bloque?: boolean;
  action: (valeurs: Record<string, string>) => Promise<string | void>;
  bouton: string;
  children: ReactNode;
  apres?: () => void;
}) {
  const modal = useContext(ContexteModal);
  const [etat, setEtat] = useState({ erreur: '', envoi: false });
  const [aConfirmer, demanderConfirmation] = useState<{
    form: HTMLFormElement;
    valeurs: Record<string, string>;
  } | null>(null);
  const verrou = useRef(false);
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
    if (verrou.current || aConfirmer || (bloque && !suivant)) return;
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
    const valeurs = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '')) as Record<
      string,
      string
    >;
    if (confirmation) {
      modal?.bloquer(true);
      demanderConfirmation({ form, valeurs });
      return;
    }
    await enregistrer(form, valeurs);
  }
  async function enregistrer(form: HTMLFormElement, valeurs: Record<string, string>) {
    if (verrou.current) return;
    verrou.current = true;
    modal?.bloquer(true);
    setEtat({ erreur: '', envoi: true });
    try {
      const succes = await action(valeurs);
      setEtat({ erreur: '', envoi: false });
      form.reset();
      if (modal && !notifierSucces) window.dispatchEvent(new Event('stock-modifie'));
      if (notifierSucces) notifier(succes || (bouton.startsWith(tr('Créer')) ? tr('Création effectuée.') : tr('Enregistrement effectué.')));
      apres?.();
    } catch (x) {
      setEtat({ erreur: (x as Error).message, envoi: false });
      if (confirmation) throw x;
    } finally {
      verrou.current = false;
      // La fenêtre parente reste verrouillée tant que la confirmation est ouverte, même après une erreur.
      modal?.bloquer(Boolean(confirmation));
    }
  }
  return (
    <form
      noValidate={guide}
      data-suite={guide && index > 0 ? '' : undefined}
      onSubmit={envoyer}
      className={modal ? 'formulaire-modal' : 'space-y-3'}
    >
      {aConfirmer && (
        <Confirmer
          titre={typeof confirmation === 'object' ? confirmation.titre : bouton === tr('Enregistrer') ? tr('Confirmer l’enregistrement') : bouton + ' ?'}
          texte={typeof confirmation === 'object' ? confirmation.texte : danger
            ? tr('Vérifiez les informations saisies avant de confirmer cette opération.')
            : tr('Les informations saisies seront enregistrées. Voulez-vous continuer ?')}
          bouton={bouton}
          danger={danger}
          fermer={() => {
            demanderConfirmation(null);
            modal?.bloquer(false);
          }}
          action={() => enregistrer(aConfirmer.form, aConfirmer.valeurs)}
        />
      )}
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
      </div>
      <footer className={modal ? 'pied-modal' : ''}>
        {guide && index > 0 ? (
          <Bouton secondaire disabled={etat.envoi} onClick={() => changerEtape(index - 1)}>
            {tr("Retour")}
          </Bouton>
        ) : (
          modal && (
            <Bouton secondaire disabled={etat.envoi} onClick={modal.fermer}>
              {tr("Annuler")}
            </Bouton>
          )
        )}
        <button className={danger ? 'btn suppression' : 'btn'} disabled={etat.envoi || (bloque && !suivant)}>
          {modal && !danger && !etat.envoi && !suivant && <Check size={17} />}
          {etat.envoi ? tr('Envoi…') : suivant ? tr('Suivant') : bouton}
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
  if (!donnees.length) return <p className="text-sm text-slate-400">{tr("Aucune donnée")}</p>;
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
