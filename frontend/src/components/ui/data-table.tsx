import { useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type CellContext, type ColumnDef, type ColumnSort, type Table as TableInstance,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Download, Inbox } from 'lucide-react';
import { locale, tr } from '../../i18';
import { exporterCsv } from '../../lib';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Skeleton } from './skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

type Pagination = {
  page: number;
  taille: number;
  total: number;
  aller: (page: number) => void;
  trier: (tri: ColumnSort) => void;
};

type Props<T> = {
  table: TableInstance<T>;
  attente: boolean;
  vide: string;
  titre?: string;
  tailleInitiale?: number;
  nom?: string;
  serveur?: Pagination;
  largeurs?: Record<string, string>;
  selection?: (ligne: T, index: number) => string;
  impression?: boolean;
};

function Colonnes<T>({ table }: { table: TableInstance<T> }) {
  const choix = table.getAllLeafColumns().filter(c => c.getCanHide());
  if (!choix.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="choix-colonnes" title={tr('Colonnes')} aria-label={tr('Colonnes')}>
          <Columns3 size={16} aria-hidden="true" />{tr('Colonnes')}
        </button>
      </PopoverTrigger>
      <PopoverContent className="grid w-56 gap-1 p-1" aria-label={tr('Colonnes')}>
        {choix.map(c => (
          <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 hover:bg-(--soft)">
            <input type="checkbox" className="accent-(--teal)" disabled={!!c.getIsSorted()} checked={c.getIsVisible()}
              onChange={c.getToggleVisibilityHandler()} />
            {String(c.columnDef.header)}
          </label>
        ))}
        <button type="button" className="rounded-lg px-3 py-2 text-left hover:bg-(--soft)"
          onClick={() => table.resetColumnVisibility(true)}>{tr('Réinitialiser')}</button>
      </PopoverContent>
    </Popover>
  );
}

export function BarreSelection({ nombre, annuler, children }: {
  nombre: number; annuler: () => void; children: ReactNode;
}) {
  if (!nombre) return null;
  return <section className="no-print flex flex-wrap items-center gap-3 p-3 text-sm" aria-label={tr('Sélection')}>
    <b aria-live="polite">{tr('Sélection (')}{nombre})</b>
    {children}
    <button className="action-avis" type="button" onClick={annuler}>{tr('Désélectionner')}</button>
  </section>;
}

export function DataTable<T>({ table, attente, vide, titre, nom, tailleInitiale = 10, serveur, largeurs, selection, impression }: Props<T>) {
  const { pagination, sorting } = table.getState();
  const taille = serveur?.taille ?? pagination.pageSize;
  const total = serveur?.total ?? table.getPrePaginationRowModel().rows.length;
  const pages = Math.max(1, Math.ceil(total / taille));
  const page = serveur?.page ?? pagination.pageIndex + 1;
  const debut = (page - 1) * taille;
  const lignes = (impression ? table.getPrePaginationRowModel() : table.getRowModel()).rows;
  const colonnes = table.getVisibleLeafColumns();
  const selectable = selection && !impression;
  const casePage = (label: string) => (
    <input type="checkbox" className="size-4 cursor-pointer accent-(--teal) disabled:cursor-default" aria-label={label}
      disabled={attente || !lignes.some(r => r.getCanSelect())}
      ref={el => { if (el) el.indeterminate = table.getIsSomePageRowsSelected(); }}
      checked={table.getIsAllPageRowsSelected()} onChange={table.getToggleAllPageRowsSelectedHandler()} />
  );
  const tri = sorting[0];
  const triables = colonnes.filter(c => c.getCanSort());
  function trier(id: string, inverser = false) {
    const courant = tri?.id === id;
    const prochain = { id, desc: courant && !tri.desc };
    if (serveur) serveur.trier(prochain);
    else {
      if (selection) table.resetRowSelection();
      table.setSorting(!id || (!inverser && courant && tri.desc) ? [] : [prochain]);
      table.setPageIndex(0);
    }
  }
  function aller(numero: number) {
    if (serveur) serveur.aller(numero);
    else table.setPageIndex(numero - 1);
  }
  const numeros = Array.from({ length: Math.min(3, pages) },
    (_, i) => Math.max(1, Math.min(page - 1, pages - 2)) + i);
  const commandes = triables.length > 0 && (
    <section className="tri-table no-print">
      {selectable && <label className="flex items-center gap-2">
        {casePage(tr('Toute la page'))} {tr('Toute la page')}
      </label>}
      <select className="champ" aria-label={tr('Trier par')} value={tri?.id ?? ''}
        onChange={e => serveur ? serveur.trier({ id: e.target.value, desc: tri.desc }) : trier(e.target.value)}>
        {!serveur && <option value="">{tr('Ordre initial')}</option>}
        {triables.map(c => <option key={c.id} value={c.id}>{String(c.columnDef.header)}</option>)}
      </select>
      <button type="button" className="outil" disabled={!tri} aria-label={tr('Inverser le tri')}
        onClick={() => tri && trier(tri.id, true)}>
        {tri?.desc ? <ArrowDown /> : <ArrowUp />}
      </button>
    </section>
  );
  return (
    <>
      <Table avant={commandes} className={serveur ? 'table-fixed' : undefined} aria-label={titre} aria-busy={attente}>
        <TableHeader>
          {table.getHeaderGroups().map(group => <TableRow key={group.id}>
            {selectable && <TableHead className="w-12">{casePage(tr('Sélectionner la page'))}</TableHead>}
            {group.headers.map(h => {
              const sens = h.column.getIsSorted();
              const Icon = sens === 'asc' ? ArrowUp : sens ? ArrowDown : ArrowUpDown;
              const libelle = flexRender(h.column.columnDef.header, h.getContext());
              return (
                <TableHead key={h.id} className={largeurs?.[h.column.id]}
                  aria-sort={sens ? sens === 'asc' ? 'ascending' : 'descending' : undefined}>
                  {h.column.getCanSort() && !impression
                    ? <button type="button" className="entete-tri" onClick={() => trier(h.column.id)}>
                        {libelle}<Icon size={14} aria-hidden="true" />
                      </button>
                    : libelle}
                </TableHead>
              );
            })}
          </TableRow>)}
        </TableHeader>
        <TableBody>
          {!lignes.length && attente && [1, 2, 3].map(i => (
            <TableRow key={i} aria-hidden="true">
              {selectable && <TableCell />}
              {colonnes.map(c => <TableCell key={c.id}><Skeleton className="h-4 w-3/4 min-w-8" /></TableCell>)}
            </TableRow>
          ))}
          {lignes.map(row => (
            <TableRow key={row.id} aria-selected={selectable ? row.getIsSelected() : undefined}
              data-state={selectable && row.getIsSelected() ? 'selected' : undefined}>
              {selectable && <TableCell data-titre={tr('Sélection')}>
                <input type="checkbox" className="size-4 cursor-pointer accent-(--teal) disabled:cursor-default"
                  aria-label={tr('Sélectionner ') + selection(row.original, row.index)}
                  disabled={attente || !row.getCanSelect()} checked={row.getIsSelected()}
                  onChange={row.getToggleSelectedHandler()} />
              </TableCell>}
              {row.getVisibleCells().map(cell => (
                <TableCell key={cell.id} data-titre={cell.column.columnDef.header}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {!lignes.length && !attente && (
            <TableRow><TableCell colSpan={colonnes.length + Number(!!selectable)}>
              <p className="vide w-full" role="status"><Inbox size={20} aria-hidden="true" />{vide}</p>
            </TableCell></TableRow>
          )}
        </TableBody>
      </Table>
      {attente && <p className="sr-only" role="status">{tr('Chargement du tableau…')}</p>}
      {total > 0 && (total > 1 || nom || serveur) && (
        <footer className="pagination no-print">
          <small>
            {nom && (pages === 1 || serveur)
              ? total + ' ' + tr(nom + (total > 1 ? 's' : ''))
              : debut + 1 + ' – ' + Math.min(debut + taille, total) + tr(' sur ') + total}
            {serveur && <> {tr('· Page')} {page} {tr('sur')} {pages}</>}
          </small>
          <Colonnes table={table} />
          {!serveur && total > Math.min(5, tailleInitiale) && (
            <select aria-label={tr('Lignes par page')} title={tr('Lignes par page')} value={taille}
              onChange={e => table.setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}>
              {[...new Set([tailleInitiale, 5, 10, 20, 50])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          )}
          {pages > 1 && (
            <nav className="flex items-center gap-1" aria-label={tr('Pagination')}>
              <button type="button" disabled={attente || page === 1} aria-label={tr('Page précédente')} onClick={() => aller(page - 1)}>
                <ChevronLeft size={17} />
              </button>
              {numeros.map(n => <button type="button" key={n} disabled={attente} aria-current={n === page ? 'page' : undefined}
                onClick={() => aller(n)}>{n}</button>)}
              <button type="button" disabled={attente || page === pages} aria-label={tr('Page suivante')} onClick={() => aller(page + 1)}>
                <ChevronRight size={17} />
              </button>
            </nav>
          )}
        </footer>
      )}
    </>
  );
}

type Valeur = number | string | null | undefined;
// Les montants, dates et badges gardent leur valeur de tri indépendamment du rendu traduit.
export function cellule(valeur: Valeur, contenu: ReactNode) {
  return { valeur, contenu };
}
type Cellule = ReactNode | ReturnType<typeof cellule>;
function composee(c: Cellule): c is ReturnType<typeof cellule> {
  return typeof c === 'object' && c !== null && 'contenu' in c;
}

// Une fonction de rendu stable préserve le focus des champs de comptage.
function Contenu({ row, column, table }: CellContext<Cellule[], unknown>) {
  const c = row.original[table.getAllLeafColumns().indexOf(column)];
  return composee(c) ? c.contenu : c;
}

export type Cible = { id: number; libelle: string; disponible: boolean };
type ListeProps = {
  selection?: {
    elements: Cible[];
    actions: (elements: Cible[], annuler: () => void) => ReactNode;
  };
  colonnes: string[];
  lignes: Cellule[][];
  nom?: string;
  attente?: boolean;
  taille?: number;
  vide?: string;
  fixes?: number[];
  serveur?: Pagination & { champs: string[]; tri: ColumnSort };
};

export function Tableau({ colonnes, lignes, taille = 10, nom, attente = false, vide = tr('Aucun résultat'), serveur, fixes = [], selection }: ListeProps) {
  const [pagination, paginer] = useState({ pageIndex: 0, pageSize: taille });
  const [impression, imprimer] = useState(false);
  const derniere = Math.max(0, Math.ceil(lignes.length / pagination.pageSize) - 1);
  useEffect(() => {
    if (serveur) return;
    const avant = () => flushSync(() => imprimer(true));
    const apres = () => imprimer(false);
    window.addEventListener('beforeprint', avant);
    window.addEventListener('afterprint', apres);
    return () => {
      window.removeEventListener('beforeprint', avant);
      window.removeEventListener('afterprint', apres);
    };
  }, [serveur]);
  const comparaison = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  const masqueActions = colonnes.at(-1) === '' && !lignes.some(l => l.at(-1));
  const titres = masqueActions ? colonnes.slice(0, -1) : colonnes;
  const principale = titres.findIndex((_, index) => !fixes.includes(index));
  const columns: ColumnDef<Cellule[]>[] = titres.map((titre, index) => {
    const action = !titre || titre === tr('Actions');
    return {
      id: serveur?.champs[index] ?? String(index),
      header: titre || tr('Actions'),
      enableSorting: !action && !fixes.includes(index),
      enableHiding: index !== principale && !action && !fixes.includes(index),
      accessorFn: ligne => {
        const c = ligne[index];
        const valeur = composee(c) ? c.valeur : c;
        return valeur == null || valeur === '—' ? undefined : valeur;
      },
      sortUndefined: 'last',
      sortingFn: (a, b, id) => {
        const x = a.getValue(id), y = b.getValue(id);
        return typeof x === 'number' && typeof y === 'number' ? x - y : comparaison.compare(String(x), String(y));
      },
      cell: Contenu,
    };
  });
  const [choix, cocher] = useState<Record<string, boolean>>({});
  const identifiants = selection?.elements.map(l => l.id).join(',');
  useEffect(() => { if (identifiants !== undefined) cocher({}); }, [identifiants]);
  const table = useReactTable({
    data: lignes, columns,
    ...(selection && {
      getRowId: (_ligne: Cellule[], index: number) => String(selection.elements[index].id),
      onRowSelectionChange: cocher,
    }),
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false, manualSorting: !!serveur, manualPagination: !!serveur,
    state: {
      rowSelection: choix,
      pagination: { ...pagination, pageIndex: Math.min(derniere, pagination.pageIndex) },
      ...(serveur && { sorting: [serveur.tri] }),
    },
    onPaginationChange: maj => { if (selection) cocher({}); paginer(maj); },
  });
  const retenus = selection ? table.getRowModel().rows.filter(row => row.getIsSelected()) : [];
  function exporterSelection() {
    // Les colonnes de données exposent une valeur de tri, contrairement aux photos et aux actions.
    const champs = table.getVisibleLeafColumns().filter(c => c.getCanSort());
    exporterCsv('selection', retenus.map(row => Object.fromEntries(
      champs.map(c => [String(c.columnDef.header), row.getValue(c.id)]),
    )));
  }
  return <>
    {selection && retenus.length > 0 && !impression &&
      <BarreSelection nombre={retenus.length} annuler={() => cocher({})}>
        <button className="action-avis" type="button" onClick={exporterSelection}>
          <Download size={16} />{tr('Exporter la sélection')}
        </button>
        {selection.actions(retenus.map(row => selection.elements[row.index]), () => cocher({}))}
      </BarreSelection>}
    <DataTable<Cellule[]> table={table} attente={attente} vide={vide} nom={nom} tailleInitiale={taille}
      selection={selection && ((_, i) => selection.elements[i].libelle)}
      serveur={serveur} impression={impression} />
  </>;
}
