import { createContext, useEffect, useId, useState, type ReactNode } from 'react';
import { Dialog } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { CheckCircle2, CircleHelp, X, type LucideIcon } from 'lucide-react';

export const ContexteModal = createContext<{ fermer: () => void; bloquer: (v: boolean) => void } | null>(null);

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
          <button type="button" className="outil" disabled={verrou} onClick={fermer} aria-label="Fermer">
            <X />
          </button>
        </header>
        <ContexteModal.Provider value={{ fermer, bloquer }}>{children}</ContexteModal.Provider>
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
  async function valider() {
    if (envoi) return;
    setEnvoi(true);
    try {
      await action();
      fermer();
    } catch (e) {
      setErreur((e as Error).message);
      setEnvoi(false);
    }
  }
  return (
    <Modal titre={titre} icone={CircleHelp} fermer={fermer} compacte attente={envoi}>
      <p>{texte}</p>
      {erreur && <p role="alert">{erreur}</p>}
      <footer className="pied-modal">
        <HStack gap={2} hAlign="end">
          <button className="btn btn-2" disabled={envoi} onClick={fermer}>
            Retour
          </button>
          <button className={danger ? 'btn suppression' : 'btn'} disabled={envoi} onClick={valider}>
            {envoi ? 'En cours…' : bouton}
          </button>
        </HStack>
      </footer>
    </Modal>
  );
}

const messages = new EventTarget();
export function notifier(message: string) {
  window.dispatchEvent(new Event('stock-modifie'));
  messages.dispatchEvent(new CustomEvent('succes', { detail: message }));
}

export function Notifications() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let timer: number;
    function afficher(e: Event) {
      setMessage((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(''), 5500);
    }
    messages.addEventListener('succes', afficher);
    return () => {
      clearTimeout(timer);
      messages.removeEventListener('succes', afficher);
    };
  }, []);
  return (
    <output className="notification no-print" aria-live="polite">
      {message && (
        <>
          <CheckCircle2 size={20} />
          {message}
          <button type="button" aria-label="Masquer le message" onClick={() => setMessage('')}>
            <X size={18} />
          </button>
        </>
      )}
    </output>
  );
}
