import { tr, locale } from '../i18';
import { useId } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from './ui/chart';
import { dinars, nombre } from '../lib';

export type Cout = { date: string; cout: number; moyenne: number };

const axe = { tickLine: false, axisLine: false, tickMargin: 8, tick: { fill: 'var(--muted)' } };
const jour = (date: string) => new Date(date).toLocaleDateString(locale(), { timeZone: 'UTC' });
const dateCourte = (date: string) => new Date(date).toLocaleDateString(locale(), {
  day: '2-digit', month: '2-digit', timeZone: 'UTC',
});

function Reperes({ negatif }: { negatif: boolean }) {
  const compact = new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 });
  const graduation = (n: number) => Math.abs(n) >= 10000 ? compact.format(n) : nombre(n);
  return (
    <>
      <CartesianGrid vertical={false} stroke="var(--line)" strokeOpacity={0.6} />
      <YAxis {...axe} tickFormatter={graduation} tickCount={4} />
      {negatif && <ReferenceLine y={0} ifOverflow="extendDomain" stroke="var(--muted)" />}
    </>
  );
}

// shadcn chart-bar-default, avec les sept intervalles contigus de la vue du stock.
export function Histogramme({ couts }: { couts: Cout[] }) {
  const nombreGroupes = Math.min(7, couts.length);
  const groupes = Array.from({ length: nombreGroupes }, (_, i) => {
    const debut = Math.floor((i * couts.length) / nombreGroupes);
    const fin = Math.floor(((i + 1) * couts.length) / nombreGroupes);
    const lignes = couts.slice(debut, fin);
    const du = dateCourte(lignes[0].date);
    const au = dateCourte(lignes.at(-1)!.date);
    return { periode: du === au ? du : du + ' – ' + au, cout: lignes.reduce((s, x) => s + x.cout, 0) };
  });
  return (
    <section className="histogramme">
      <strong className="chiffre">{dinars(couts.reduce((s, x) => s + x.cout, 0))}</strong>
      <p>{tr("Du")} {jour(couts[0].date)} {tr("au")} {jour(couts.at(-1)!.date)}</p>
      <ChartContainer label={tr("Coût net par intervalle en dinars")}>
        <BarChart accessibilityLayer data={groupes}>
          <Reperes negatif={groupes.some(g => g.cout < 0)} />
          <XAxis {...axe} dataKey="periode" minTickGap={12} tickFormatter={periode => periode.split(' – ')[0]} />
          <ChartTooltip
            cursor={false}
            content={({ active, activeIndex }) => {
              const groupe = active && activeIndex != null && groupes[Number(activeIndex)];
              if (!groupe) return null;
              return (
                <ChartTooltipContent label={groupe.periode}>
                  <dt>{tr("Coût net")}</dt>
                  <dd>{dinars(groupe.cout)}</dd>
                </ChartTooltipContent>
              );
            }}
          />
          <Bar dataKey="cout" fill="var(--teal)" radius={8} activeBar={{ fill: 'var(--deep)' }} />
        </BarChart>
      </ChartContainer>
    </section>
  );
}

export default function Courbe({ couts, cumulee = false }: { couts: Cout[]; cumulee?: boolean }) {
  const gradient = useId();
  const moisCourt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  let cumul = 0;
  const points = couts.map(p => ({ ...p, total: (cumul += p.cout) }));
  const dernier = points.at(-1);
  if (!dernier) return <p className="vide">{tr("Aucun mouvement sur cette période")}</p>;
  const negatif = points.some(p => cumulee ? p.total < 0 : p.cout < 0 || p.moyenne < 0);
  const label = cumulee ? tr('Coût net cumulé') : tr('Coût net journalier et moyenne mobile sur sept jours');
  return (
    <section className={cumulee ? 'courbe' : 'evolution'}>
      <section className="flex flex-wrap items-center justify-between gap-2">
        <section>
          <strong className="chiffre">{dinars(dernier.total)}</strong>
          <p>{cumulee
            ? tr('Cumul au {date} · {cout} sur la journée', { date: jour(dernier.date), cout: dinars(dernier.cout) })
            : tr('Du {debut} au {fin}', { debut: jour(points[0].date), fin: jour(dernier.date) })}</p>
        </section>
        {!cumulee && (
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <li className="flex items-center gap-2">
              <i aria-hidden="true" className="size-2.5 rounded-sm bg-cout" />
              {tr("Coût journalier")}
            </li>
            <li className="flex items-center gap-2">
              <i aria-hidden="true" className="size-2.5 rounded-sm bg-moyenne" />
              {tr("Moyenne sur 7 j")}
            </li>
          </ul>
        )}
      </section>
      <ChartContainer label={label + tr(' en dinars')}>
        <AreaChart accessibilityLayer data={points}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-cout)" stopOpacity={0.55} />
              <stop offset="100%" stopColor="var(--color-cout)" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <Reperes negatif={negatif} />
          <XAxis {...axe} dataKey="date" interval="preserveStartEnd" minTickGap={18}
            tickFormatter={date => moisCourt.format(new Date(date))} />
          <ChartTooltip
            cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
            content={({ active, activeIndex }) => {
              const point = active && activeIndex != null && points[Number(activeIndex)];
              if (!point) return null;
              return (
                <ChartTooltipContent label={jour(point.date)}>
                  <dt>{tr("Journée")}</dt>
                  <dd>{dinars(point.cout)}</dd>
                  <dt>{cumulee ? tr('Cumul') : tr('Moyenne sur 7 j')}</dt>
                  <dd>{dinars(cumulee ? point.total : point.moyenne)}</dd>
                </ChartTooltipContent>
              );
            }}
          />
          <Area
            dataKey={cumulee ? 'total' : 'cout'}
            type="monotone"
            stroke="var(--color-cout)"
            strokeWidth={1.25}
            fill={`url(#${gradient})`}
            fillOpacity={1}
          />
          {!cumulee && (
            <Area dataKey="moyenne" type="monotone" stroke="var(--color-moyenne)" strokeWidth={1.5}
              fill={`url(#${gradient})`} fillOpacity={0.45} />
          )}
        </AreaChart>
      </ChartContainer>
    </section>
  );
}
