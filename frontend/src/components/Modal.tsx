import { tr } from '../i18';
import { createContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@astryxdesign/core/Dialog';
import { X, type LucideIcon } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from './ui/alert-dialog';

export const ContexteModal = createContext<{
  fermer: () => void;
  bloquer: (v: boolean) => void;
  envoi: boolean;
} | null>(null);

type Props = {
  titre: string;
  icone: LucideIcon;
  fermer: () => void;
  children: ReactNode;
  lecture?: boolean;
  compacte?: boolean;
  attente?: boolean;
};

export function Modal({ titre, icone: Icon, fermer, children, lecture, compacte, attente }: Props) {
  const id = useId();
  const [envoi, bloquer] = useState(false);
  const verrou = envoi || attente;
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => {
        if (!open && !verrou) fermer();
      }}
      width={compacte ? 'min(32rem, 94vw)' : 'min(52rem, 94vw)'}
      maxHeight="var(--hauteur-modale)"
      padding={0}
      purpose={verrou ? 'required' : lecture ? 'info' : 'form'}
      aria-labelledby={id}
    >
      <section className="fenetre">
        <header className="titre-modal no-print">
          <Icon aria-hidden="true" />
          <h2 id={id}>{titre}</h2>
          <button type="button" className="outil" disabled={verrou} onClick={fermer} aria-label={tr("Fermer")}>
            <X />
          </button>
        </header>
        <ContexteModal.Provider value={{ fermer, bloquer, envoi }}>{children}</ContexteModal.Provider>
      </section>
    </Dialog>
  );
}

export function Confirmer({
  titre,
  texte,
  action,
  fermer,
  bouton,
  danger,
}: {
  titre: string;
  texte: string;
  action: () => Promise<void>;
  fermer: () => void;
  bouton: string;
  danger?: boolean;
}) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const verrou = useRef(false);
  const ancrage = useRef<HTMLElement>(null);
  const [container, definirContainer] = useState<HTMLElement | null>(null);
  const [declencheur] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    // Le portail doit rester dans la couche du dialogue natif qui contient le formulaire.
    definirContainer(ancrage.current?.closest('dialog') ?? document.body);
  }, []);
  async function valider() {
    if (verrou.current) return;
    verrou.current = true;
    setEnvoi(true);
    setErreur('');
    try {
      await action();
      fermer();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      verrou.current = false;
      setEnvoi(false);
    }
  }
  return (
    <>
      <section hidden ref={ancrage} />
      {container && (
        <AlertDialog open onOpenChange={open => { if (!open && !verrou.current) fermer(); }}>
          <AlertDialogContent
            className="confirmation-action"
            container={container}
            aria-busy={envoi}
            onEscapeKeyDown={e => {
              e.stopPropagation();
              if (verrou.current) e.preventDefault();
            }}
            onCloseAutoFocus={e => {
              e.preventDefault();
              if (declencheur?.isConnected) declencheur.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{titre}</AlertDialogTitle>
              <AlertDialogDescription>{texte}</AlertDialogDescription>
            </AlertDialogHeader>
            {erreur && <p role="alert">{tr(erreur)}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" className="btn btn-2" disabled={envoi}>
                {tr("Annuler")}
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                variant={danger ? 'destructive' : 'default'}
                className={danger ? 'btn suppression' : 'btn'}
                disabled={envoi}
                onClick={e => { e.preventDefault(); void valider(); }}
              >
                {envoi ? tr('En cours…') : bouton}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

export function notifier(message: string) {
  window.dispatchEvent(new Event('stock-modifie'));
  toast.success(message);
}

export function Notifications({ sombre }: { sombre: boolean }) {
  return (
    <Toaster
      className="notifications no-print"
      theme={sombre ? 'dark' : 'light'}
      position="bottom-right"
      duration={5500}
      closeButton
      containerAriaLabel={tr("Notifications de traitement")}
      toastOptions={{ closeButtonAriaLabel: tr('Masquer le message') }}
    />
  );
}
