// Primitives Table de shadcn/ui adaptées au conteneur responsive de LubriStock.
import type { ComponentProps, ReactNode } from 'react';
import { cn } from 'cn';

export function Table({ className, avant, ...props }: ComponentProps<'table'> & { avant?: ReactNode }) {
  return (
    <section data-slot="table-container" className="table-wrap relative w-full overflow-x-auto">
      {avant}
      <table data-slot="table" className={cn('w-full caption-bottom text-left text-sm', className)} {...props} />
    </section>
  );
}
export function TableHeader(props: ComponentProps<'thead'>) {
  return <thead data-slot="table-header" {...props} />;
}
export function TableBody(props: ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" {...props} />;
}
export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return <tr data-slot="table-row" className={cn('transition-colors hover:bg-(--mist) data-[state=selected]:bg-(--soft)', className)} {...props} />;
}
export function TableHead(props: ComponentProps<'th'>) {
  return <th scope="col" data-slot="table-head" {...props} />;
}
export function TableCell(props: ComponentProps<'td'>) {
  return <td data-slot="table-cell" {...props} />;
}
