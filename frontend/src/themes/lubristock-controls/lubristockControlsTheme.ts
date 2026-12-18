import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

const control = {
  backgroundColor: 'var(--paper)',
  color: 'var(--ink)',
  borderColor: 'var(--contour)',
  borderRadius: 'var(--field)',
  minHeight: 'var(--control-height)',
  fontFamily: 'inherit',
};

export const lubristockControlsTheme = defineTheme({
  name: 'lubristock-controls',
  extends: neutralTheme,
  tokens: {
    '--color-text-primary': 'var(--ink, #0c1930)',
    '--color-text-secondary': 'var(--muted, #526278)',
    '--color-background-surface': 'var(--paper, #fff)',
    '--color-accent': 'var(--action, #007566)',
  },
  components: {
    button: {
      base: { minHeight: 'var(--control-height)', borderRadius: 'var(--field)', fontFamily: 'inherit' },
      'variant:primary': { backgroundColor: 'var(--action)', color: 'var(--sur-action)' },
      'variant:secondary': { ...control, borderStyle: 'solid', borderWidth: 'var(--border-width)' },
    },
    'text-input': { base: control },
    selector: { base: control },
  },
});
