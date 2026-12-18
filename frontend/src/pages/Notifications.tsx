import { tr } from '../i18';
import { useEffect, useState } from 'react';
import { type ColumnDef, type RowSelectionState, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Ellipsis, EyeOff, Mail, MailOpen, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { BarreSelection, DataTable } from '../components/ui/data-table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';
import { type Avis, categories, dateAvis, IconeAvis, messageAvis, titreAvis, priorites, useNotifications } from '../components/Cloche';
import { Erreur } from '../components/ui';
import BarreFiltres from '../components/BarreFiltres';
import type { User } from '../types';

const onglets = { toutes: 'Toutes', 'non-vues': 'Non vues', vues: 'Vues', masquees: 'Masquées', archives: 'Archives' };
type Vue = keyof typeof onglets;
type Resultat = { total: number; lignes: Avis[]; taille: number; utilisateurs?: Pick<User, 'id' | 'nom'>[] };
const options = (liste: Record<string, string>) => Object.entries(liste).map(([value, label]) => ({ value, label: tr(label) }));
const vides = { recherche: '', categorie: '', priorite: '', debut: '', fin: '', utilisateur: '' };
const largeurs: Record<string, string> = {
  categorie: 'w-32', priorite: 'w-32', vue_le: 'w-24',
  created_at: 'w-44', motif: 'w-40', actions: 'w-20',
};

export default function Notifications({ user }: { user: User }) {
  const [vue, choisir] = useState<Vue>('toutes');
  const [f, filtrer] = useState(vides);
  const [page, paginer] = useState(1);
  const [tri, trier] = useState({ id: 'created_at', desc: true });
  const [avantTri, memoriser] = useState<{ data: Resultat; page: number }>();
  const [selection, cocher] = useState<RowSelectionState>({});
  const [suppression, confirmer] = useState<number[]>([]);
  const masquees = vue === 'masquees';
  const archives = vue === 'archives';
  const admin = archives && user.role === 'ADMIN';
  const actives = !archives && !masquees;
  const params = new URLSearchParams({ page: String(page), tri: tri.id, sens: tri.desc ? 'desc' : 'asc' });
  if (masquees) params.set('masquees', '1');
  if (vue === 'vues' || vue === 'non-vues') params.set('etat', vue);
  for (const [k, v] of Object.entries(f)) if (v) params.set(k, v);
  const chemin = '/notifications' + (actives ? '' : '/archives') + '?' + params;
  const { data: resultat, erreur, attente: actionEnCours, agir, consulter, recharger } = useNotifications<Resultat>(chemin);
  // Seul un tri peut conserver les lignes affichées, jamais un changement de filtre ou d’onglet.
  const chargement = !resultat && !erreur;
  const precedent = chargement ? avantTri : undefined;
  const data = resultat ?? precedent?.data;
  const attente = actionEnCours || chargement;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.taille)) : page;
  function changerPage(numero: number) {
    memoriser(undefined);
    paginer(numero);
    cocher({});
  }
  useEffect(() => { if (page > pages) changerPage(pages); }, [page, pages]);
  function modifier(champs: Partial<typeof vides>) {
    filtrer({ ...f, ...champs });
    changerPage(1);
  }
  function changerTri(nouveau: typeof tri) {
    if (resultat) memoriser({ data: resultat, page });
    trier(nouveau);
    paginer(1);
    cocher({});
  }
  async function appliquer(action: 'lecture' | 'masquer' | 'restaurer' | 'archives', ids: number[], lu = true) {
    if (await agir(action, ids, lu)) cocher({});
    confirmer([]);
  }
  function actions(ids: number[], ligne?: Avis) {
    if (admin) return [{ texte: tr('Supprimer définitivement'), Icon: Trash2, faire: () => confirmer(ids) }];
    if (masquees) return [{ texte: tr('Restaurer'), Icon: Undo2, faire: () => appliquer('restaurer', ids) }];
    if (archives) return [];
    return [
      ...(!ligne?.vue_le ? [{ texte: tr('Marquer comme vue'), Icon: MailOpen, faire: () => appliquer('lecture', ids) }] : []),
      ...(!ligne || ligne.vue_le ? [{ texte: tr('Marquer comme non vue'), Icon: Mail, faire: () => appliquer('lecture', ids, false) }] : []),
      { texte: tr('Masquer'), Icon: EyeOff, faire: () => appliquer('masquer', ids) },
    ];
  }
  const selectable = !archives || admin;
  const columns: ColumnDef<Avis>[] = [];
  columns.push({
    accessorKey: 'titre', enableHiding: false, header: tr('Notification'),
    cell: ({ row: { original: n } }) => {
      const contenu = <><IconeAvis avis={n} /><section className="grid gap-1"><strong>{titreAvis(n)}</strong><small>{messageAvis(n)}</small></section></>;
      return actives ? <button className="contenu-avis" disabled={attente} onClick={() => consulter(n)}>{contenu}</button>
        : <section className="contenu-avis">{contenu}</section>;
    },
  });
  if (admin) columns.push({ id: 'destinataire', header: tr('Destinataire'), cell: ({ row }) => row.original.destinataire?.nom });
  columns.push(
    { accessorKey: 'categorie', header: tr('Catégorie'), cell: ({ row }) => tr(categories[row.original.categorie]) },
    { accessorKey: 'priorite', header: tr('Priorité'), cell: ({ row }) => <b className="niveau-avis" data-priorite={row.original.priorite}>
      {tr(priorites[row.original.priorite])}</b> },
    { accessorKey: 'vue_le', header: tr('État'), cell: ({ row }) => row.original.vue_le ? tr('Vue') : <b className="non-vue">{tr("Non vue")}</b> },
    { accessorKey: 'created_at', header: tr('Réception'), cell: ({ row }) => dateAvis(row.original.created_at) },
  );
  if (archives) columns.push({ id: 'motif', header: tr('Archivage'), cell: ({ row }) =>
    <section>{row.original.motif === 'MASQUEE' ? tr('Masquée') : tr('Résolue')}<small className="block">{dateAvis(row.original.archivee_le!)}</small></section> });
  if (selectable) columns.push({ id: 'actions', enableHiding: false, header: tr('Actions'), cell: ({ row: { original: n } }) =>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="outil" disabled={attente} aria-label={tr('Actions · ') + titreAvis(n)}><Ellipsis size={18} /></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu-avis" align="end" sideOffset={4}>
          {actions([n.id], n).map(({ texte, Icon, faire }) =>
            <DropdownMenu.Item key={texte} onSelect={faire} className={admin ? 'danger-avis' : ''}>
              <Icon size={16} />{texte}
            </DropdownMenu.Item>)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>,
  });
  const table = useReactTable({
    columns, data: data?.lignes ?? [], getCoreRowModel: getCoreRowModel(), getRowId: n => String(n.id),
    manualPagination: true, manualSorting: true, pageCount: pages,
    state: { rowSelection: selection, sorting: [tri] }, onRowSelectionChange: cocher,
  });
  const ids = table.getSelectedRowModel().rows.map(r => r.original.id);
  return (
    <section className="centre-avis grid min-w-0 gap-4">
      <nav aria-label={tr("État des notifications")} className="onglets flex-wrap">
        {options(onglets).map(({ value, label }) => <button key={value} aria-pressed={value === vue}
          onClick={() => { choisir(value as Vue); modifier({ utilisateur: '' }); }}>{label}</button>)}
      </nav>
      <section className="carte registre">
        <BarreFiltres label={tr("Filtrer les notifications")}
          recherche={{ nom: tr('Rechercher une notification'), placeholder: tr('Rechercher…'), valeur: f.recherche, modifier: recherche => modifier({ recherche }) }}
          filtres={[
            { label: tr('Catégorie'), value: f.categorie, onChange: categorie => modifier({ categorie }),
              options: [{ value: '', label: tr('Toutes les catégories') }, ...options(categories)] },
            { label: tr('Priorité'), value: f.priorite, onChange: priorite => modifier({ priorite }),
              options: [{ value: '', label: tr('Toutes les priorités') }, ...options(priorites)] },
            ...(admin ? [{ label: tr('Destinataire'), value: f.utilisateur, onChange: (utilisateur: string) => modifier({ utilisateur }),
              options: [{ value: '', label: tr('Tous les destinataires') }, ...(data?.utilisateurs ?? []).map(u => ({ value: String(u.id), label: u.nom }))] }] : []),
          ]}
          dates={[
            { label: tr('Du'), value: f.debut, onChange: debut => modifier({ debut }) },
            { label: tr('Au'), value: f.fin, onChange: fin => modifier({ fin }) },
          ]}
          reinitialiser={() => modifier(vides)}
          actions={[{ label: tr('Actualiser'), tooltip: tr('Actualiser'), isIconOnly: true, icon: <RefreshCw size={16} />, onClick: recharger }]}
        />
        <Erreur message={erreur} />
        <BarreSelection nombre={ids.length} annuler={() => cocher({})}>
          {actions(ids).map(({ texte, Icon, faire }) =>
            <button key={texte} disabled={attente} className={admin ? 'action-avis danger-avis' : 'action-avis'} onClick={faire}>
              <Icon size={16} />{texte}
            </button>)}
        </BarreSelection>
        <DataTable
          table={table} titre={tr(onglets[vue])} attente={chargement} largeurs={largeurs}
          vide={tr('Aucune notification dans cette vue.')} nom="notification"
          serveur={{ page: precedent?.page ?? page, taille: data?.taille ?? 10, total: data?.total ?? 0,
            aller: changerPage, trier: changerTri }}
          selection={selectable ? titreAvis : undefined}
        />
      </section>
      <AlertDialog open={!!suppression.length} onOpenChange={open => { if (!open && !attente) confirmer([]); }}>
        <AlertDialogContent className="confirmation-action">
          <AlertDialogHeader>
            <AlertDialogTitle>{suppression.length === 1 ? tr('Supprimer cette archive ?') : tr('Supprimer ces archives ?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {suppression.length === 1 ? tr('Une notification sera supprimée.') : tr('{n} notifications seront supprimées.', { n: suppression.length })}{' '}
              {tr("Cette opération est irréversible. Les dossiers associés sont conservés.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={attente} className="btn-2">{tr("Annuler")}</AlertDialogCancel>
            <AlertDialogAction disabled={attente} variant="destructive" className="suppression"
              onClick={e => { e.preventDefault(); void appliquer('archives', suppression); }}>{tr("Supprimer définitivement")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
