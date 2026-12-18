import { tr } from '../i18';
import { ArrowUpRight, TriangleAlert } from 'lucide-react';
export type Indicateur = { label: string; valeur: number | string; legende: string; href: string };
export function Indicateurs({ kpis }: { kpis: Indicateur[] }) {
  return (
    <div className="indicateurs">
      {kpis.map(({ label, valeur, legende, href }) => (
        <a className="carte indicateur" href={href} key={label}>
          <header>
            <h2>{label}</h2>
            <ArrowUpRight />
          </header>
          <strong className="chiffre">{valeur}</strong>
          <small>
            {legende === tr('Sous le seuil') && <TriangleAlert size={17} />}
            {legende}
          </small>
        </a>
      ))}
    </div>
  );
}
