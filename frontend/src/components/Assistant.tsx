import { tr } from '../i18';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, Bot, ChevronRight, RotateCcw } from 'lucide-react';
import { expliquer, guide, rechercher, type Fiche, type Reponse } from '../aide';
import type { Role } from '../types';
import { Modal } from './Modal';
import { Bubble, BubbleContent } from './ui/bubble';
import { Message, MessageContent } from './ui/message';

type Echange = { question: string; reponse: Reponse };
type Props = {
  role: Role;
  menu: [string, string, ...unknown[]][];
  fermerMenu: () => void;
};

function Bulle({ children, utilisateur = false }: { children: ReactNode; utilisateur?: boolean }) {
  const align = utilisateur ? 'end' : 'start';
  return (
    <Message align={align} aria-label={utilisateur ? tr('Vous') : tr('Assistant')}>
      <MessageContent>
        <Bubble align={align} variant={utilisateur ? 'default' : 'secondary'}>
          <BubbleContent className="rounded-3xl py-2.5">{children}</BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
}

export default function Assistant({ role, menu, fermerMenu }: Props) {
  const [ouvert, ouvrir] = useState(false);
  const [historique, modifier] = useState<Echange[]>([]);
  const [saisie, saisir] = useState('');
  const fil = useRef<HTMLElement>(null);
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ouvert || !fil.current) return;
    const dernier = fil.current.querySelector<HTMLElement>('article:last-of-type');
    fil.current.scrollTop = dernier ? dernier.offsetTop : 0;
  }, [ouvert, historique]);

  const aide = guide(role, menu);
  const suggestions = historique.at(-1)?.reponse.choix ?? aide.accueil;
  function envoyer(fiche?: Fiche) {
    const question = fiche ? tr(fiche.question) : saisie.trim();
    if (!question) return;
    const reponse = fiche ? expliquer(fiche, aide) : rechercher(question, aide, tr);
    modifier(avant => [...avant, { question, reponse }]);
    saisir('');
    champ.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button type="button" className="a-propos" title={tr("Assistant")} aria-haspopup="dialog" onClick={() => ouvrir(true)}>
        <Bot size={19} aria-hidden="true" /> {tr("Assistant")}
      </button>
      {ouvert && (
        <Modal titre={tr("Assistant")} icone={Bot} compacte lecture fermer={() => ouvrir(false)}>
          <section className="assistant">
            <header className="flex items-center justify-between gap-2">
              <p>{tr("Guide LubriStock · Réponses prédéfinies")}</p>
              <button type="button" className="outil" title={tr("Recommencer")} aria-label={tr("Recommencer la conversation")}
                disabled={!historique.length && !saisie} onClick={() => {
                  modifier([]);
                  saisir('');
                  champ.current?.focus();
                }}>
                <RotateCcw aria-hidden="true" />
              </button>
            </header>
            <section ref={fil} className="assistant-fil" aria-label={tr("Conversation")} tabIndex={0}>
              <section role="log" aria-label={tr("Messages")} className="mx-auto max-w-sm">
                <Bulle>{tr("Bonjour ! Je suis votre assistant LubriStock. Comment puis-je vous aider aujourd’hui ?")}</Bulle>
                {historique.map(({ question, reponse }, index) => (
                  <article key={index} className="grid min-w-0 grid-cols-1 gap-8 pt-8">
                    <Bulle utilisateur>{question}</Bulle>
                    <Bulle>
                      {tr(reponse.texte)}
                      {reponse.route !== undefined && (
                        <a href={'#/' + reponse.route} onClick={() => { ouvrir(false); fermerMenu(); }}>
                          {tr("Accéder à cet espace")} <ArrowRight size={15} aria-hidden="true" />
                        </a>
                      )}
                    </Bulle>
                  </article>
                ))}
              </section>
              <nav aria-label={tr("Suggestions")} className="mx-auto flex max-w-sm flex-col items-end gap-2 py-6">
                {suggestions.map(fiche => (
                  <button key={fiche.question} type="button" onClick={() => envoyer(fiche)}>
                    {tr(fiche.question)}
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                ))}
              </nav>
            </section>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); envoyer(); }}>
              <input ref={champ} className="champ min-w-0 flex-1" aria-label={tr("Votre question")} placeholder={tr("Posez votre question…")}
                maxLength={500} autoComplete="off" value={saisie} onChange={e => saisir(e.target.value)} />
              <button type="submit" className="btn" title={tr("Envoyer")} aria-label={tr("Envoyer")} disabled={!saisie.trim()}>
                <ArrowUp size={20} aria-hidden="true" />
              </button>
            </form>
          </section>
        </Modal>
      )}
    </>
  );
}
