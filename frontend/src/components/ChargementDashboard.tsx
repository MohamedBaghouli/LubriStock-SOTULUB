import { tr } from '../i18';
import { Carte } from './ui';
import { Skeleton } from './ui/skeleton';

export function AttenteCourbe() {
  return (
    <section className="evolution" role="status" aria-label={tr("Chargement de la consommation")}>
      <Skeleton className="h-6 w-36" />
      <Skeleton className="mt-2 h-3 w-48" />
      <Skeleton className="mt-3 w-full" />
    </section>
  );
}

export function AttenteRepartition() {
  return (
    <section className="repartition" role="status" aria-label={tr("Chargement de l’état des stocks")}>
      <Skeleton className="anneau" />
      <section className="grid w-2/5 gap-5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </section>
    </section>
  );
}

export function ChargementDashboard({ stock = false, courbe = true }: { stock?: boolean; courbe?: boolean }) {
  return (
    <>
      <section className="indicateurs" role="status" aria-label={tr("Chargement des indicateurs")}>
        {[1, 2, 3, 4].map(i => (
          <section key={i} className="carte indicateur">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </section>
        ))}
      </section>
      {courbe && (
        <section className={stock ? 'analyses' : undefined}>
          <Carte titre={tr("Coût de la consommation")}><AttenteCourbe /></Carte>
          {stock && <Carte titre={tr("État des stocks")}><AttenteRepartition /></Carte>}
        </section>
      )}
      <section className={stock ? 'alertes' : 'files-metier'} aria-hidden="true">
        {Array.from({ length: stock ? 2 : 3 }, (_, i) => (
          <Carte key={i}>
            <Skeleton className="mb-3 h-5 w-2/5" />
            {[1, 2, 3].map(j => (
              <section key={j} className="flex items-center gap-3 py-2">
                <Skeleton className="size-9 shrink-0" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="ml-auto h-4 w-1/5" />
              </section>
            ))}
          </Carte>
        ))}
      </section>
    </>
  );
}
