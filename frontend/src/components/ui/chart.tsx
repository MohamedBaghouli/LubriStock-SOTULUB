// Adaptation du composant Chart de shadcn/ui (new-york) aux couleurs de LubriStock.
import type { ComponentProps, ReactNode } from 'react';
import { ResponsiveContainer, Tooltip } from 'recharts';

export function ChartContainer({ children, label }: {
  children: ComponentProps<typeof ResponsiveContainer>['children'];
  label: string;
}) {
  return (
    <figure data-slot="chart" aria-label={label} className="mt-3 w-full min-w-0 text-xs">
      <ResponsiveContainer initialDimension={{ width: 320, height: 200 }}>
        {children}
      </ResponsiveContainer>
    </figure>
  );
}

export const ChartTooltip = Tooltip;

export function ChartTooltipContent({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      role="status"
      className="grid gap-1.5 rounded-lg border border-(--line) bg-(--paper) px-2.5 py-2 text-xs text-(--ink) shadow-lg"
    >
      <strong className="flex items-center gap-2 font-medium">
        <i aria-hidden="true" className="size-2.5 rounded-sm bg-(--teal)" />
        {label}
      </strong>
      <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 text-(--muted) [&_dd]:text-right [&_dd]:font-medium [&_dd]:text-(--ink) [&_dd]:tabular-nums">
        {children}
      </dl>
    </section>
  );
}
