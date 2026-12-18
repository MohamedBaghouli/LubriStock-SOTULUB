import { tr } from '../i18';
import type { ComponentProps, ReactNode } from 'react';
import { Theme, useTheme } from '@astryxdesign/core/theme';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import { HStack } from '@astryxdesign/core/HStack';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Button } from '@astryxdesign/core/Button';
import { Search, RotateCcw } from 'lucide-react';
import { themes } from '../astryx-themes';

export type ActionFiltre = ComponentProps<typeof Button>;
type Choix = {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  hasSearch?: boolean;
  isClearable?: boolean;
};
type Props = {
  label: string;
  recherche?: { nom: string; valeur: string; modifier: (value: string) => void; placeholder?: string; onEnter?: () => void };
  filtres?: Choix[];
  dates?: { label: string; type?: 'date' | 'month'; value: string; onChange: (value: string) => void; min?: string; max?: string }[];
  cases?: { label: string; value: boolean; onChange: (value: boolean) => void }[];
  actions?: (ActionFiltre | false | null | undefined)[];
  reinitialiser?: () => void;
  children?: ReactNode;
};

/** Même disposition, mêmes contrôles et même thème pour toutes les listes. */
export default function BarreFiltres({ label, recherche, filtres = [], dates = [], cases = [], actions = [], reinitialiser, children }: Props) {
  const { mode } = useTheme();
  const compact = useMediaQuery('(max-width: 40rem)');
  return (
    <section className="no-print">
      <Theme theme={themes['lubristock-controls']} mode={mode}>
        <Toolbar
          label={label}
          size="md"
          gap={2}
          startContent={
            <HStack gap={2} vAlign="center" wrap="wrap" className="w-full min-w-0 flex-1">
              <HStack gap={2} vAlign="center" wrap="wrap" width={compact ? '100%' : undefined} className="min-w-0 lg:flex-1">
                {recherche && (
                  <TextInput
                    type="search"
                    label={recherche.nom}
                    isLabelHidden
                    placeholder={recherche.placeholder ?? recherche.nom + '…'}
                    startIcon={Search}
                    hasClear
                    value={recherche.valeur}
                    onChange={recherche.modifier}
                    onEnter={recherche.onEnter}
                    width={compact ? '100%' : undefined}
                    containerClassName="min-w-0 sm:min-w-56 sm:flex-1"
                  />
                )}
                {dates.map(champ => (
                  <label key={champ.label} className="min-w-0 text-sm">
                    {champ.label}
                    <input className="champ" type={champ.type ?? 'date'} value={champ.value} min={champ.min} max={champ.max} onChange={e => champ.onChange(e.target.value)} />
                  </label>
                ))}
                {filtres.map(filtre => {
                  const tous = filtre.options.find(option => option.value === '');
                  const clearable = filtre.isClearable ?? !!tous;
                  const selection = clearable
                    ? { hasClear: true as const, value: String(filtre.value) || null, onChange: (value: string | null) => filtre.onChange(value ?? '') }
                    : { hasClear: false as const, value: String(filtre.value), onChange: filtre.onChange };
                  return (
                    <Selector
                      key={filtre.label}
                      label={filtre.label}
                      isLabelHidden
                      placeholder={filtre.placeholder ?? tous?.label ?? filtre.label}
                      hasSearch={filtre.hasSearch}
                      searchPlaceholder={tr("Rechercher…")}
                      emptySearchText={tr("Aucun résultat")}
                      options={filtre.options.filter(option => option.value !== '')}
                      {...selection}
                      width={compact ? filtres.length === 1 ? '100%' : 'calc(50% - var(--spacing-1))' : undefined}
                      containerClassName="min-w-0"
                    />
                  );
                })}
                {cases.map(champ => <CheckboxInput key={champ.label} {...champ} />)}
                {children}
                {reinitialiser && (
                  <Button label={tr("Effacer les filtres")} variant="ghost" icon={<RotateCcw className="size-4" />} onClick={reinitialiser} />
                )}
              </HStack>
              {actions.some(Boolean) && (
                <HStack gap={2} vAlign="center" wrap="wrap" className="ml-auto">
                  {actions.map(action => action && <Button key={action.label} variant="secondary" {...action} />)}
                </HStack>
              )}
            </HStack>
          }
        />
      </Theme>
    </section>
  );
}
