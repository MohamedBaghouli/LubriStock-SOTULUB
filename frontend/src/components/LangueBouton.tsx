import { useState } from 'react';
import { Check, Languages } from 'lucide-react';
import { changerLangue, langue, langues, tr, type Langue } from '../i18';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

export function LangueBouton() {
  const [ouvert, afficher] = useState(false);
  const active = langue();
  const titre = tr('Changer de langue');
  return (
    <Popover open={ouvert} onOpenChange={afficher}>
      <PopoverTrigger asChild>
        <button type="button" className="outil langue" title={titre} aria-label={titre + ' · ' + langues[active]}>
          <Languages aria-hidden="true" />
          <b className="hidden text-xs sm:block">{active.toUpperCase()}</b>
        </button>
      </PopoverTrigger>
      <PopoverContent className="grid w-44 gap-1 p-1" aria-label={tr('Langue')}>
        {(Object.keys(langues) as Langue[]).map(code => (
          <button key={code} type="button" lang={code} aria-pressed={active === code}
            className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-(--soft) focus-visible:bg-(--soft) aria-pressed:bg-(--mist) aria-pressed:font-semibold"
            onClick={() => { changerLangue(code); afficher(false); }}>
            <bdi>{langues[code]}</bdi>
            {active === code && <Check aria-hidden="true" size={16} />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
