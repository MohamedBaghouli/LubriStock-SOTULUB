import { useEffect, useState } from 'react';
import { type ColumnDef, type RowSelectionState, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Archive, Eye, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { api } from '../api';
import BarreFiltres from '../components/BarreFiltres';
import { type Avis, dateAvis, titreAvis, messageAvis } from '../components/Cloche';
import { Confirmer, Modal, notifier } from '../components/Modal';
import { Erreur } from '../components/ui';
import { BarreSelection, DataTable } from '../components/ui/data-table';
import { tr } from '../i18';
import { libelle, nombre, useApi } from '../lib';
import type { Role, User } from '../types';

type Ligne = {
  id: number; module: string; reference: string; libelle: string; statut: string; motif: string;
  commentaire: string | null; acteur: string | null; role: Role | null; archivee_le: string | null;
  destinataire: string | null; categorie: Avis['categorie'] | null;
};
type Resultat = {
  lignes: Ligne[]; taille: number; total: number; desactives: number; annules: number; manuels: number;
  modules: string[]; acteurs?: Pick<User, 'id' | 'nom'>[];
};
type Action = { restaurer: boolean; lignes: Ligne[] };
const vides = { recherche: '', module: '', motif: '', statut: '', debut: '', fin: '', acteur: '', role: '' };
const motifs = ['DESACTIVE', 'ANNULE', 'ANNULEE', 'REFUSE', 'REFUSEE', 'EXPIRE', 'MASQUEE', 'RESOLUE'];
const etats: Record<string, string> = {
  DESACTIVE: 'Désactivé', ANNULE: 'Annulé', ANNULEE: 'Annulée', REFUSE: 'Refusé', REFUSEE: 'Refusée',
  EXPIRE: 'Expiré', MASQUEE: 'Masquée', RESOLUE: 'Résolue', MANUEL: 'Archivage manuel',
  LIVREE: 'Livrée', VALIDE: 'Validé', ACCEPTE: 'Accepté', REALISEE: 'Réalisée', Equipement: 'Équipement',
};
const traduire = (code: string) => tr(etats[code] ?? code);
const options = (liste: string[]) => liste.map(value => ({ value, label: traduire(value) }));
const date = (l: Ligne) => l.archivee_le ? dateAvis(l.archivee_le) : '—';
const element = (l: Ligne) => l.module === 'Notification' ? titreAvis({ titre:l.libelle }) : l.libelle;
const commentaire = (l: Ligne) => l.categorie && l.commentaire
  ? messageAvis({ categorie:l.categorie, message:l.commentaire }) : l.commentaire;
const cle = (l: Ligne) => l.module + '/' + l.id;
const roles: Role[] = ['ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER', 'MAINTENANCE'];

function Detail({ ligne, fermer }: { ligne: Ligne; fermer: () => void }) {
  const { data: d, erreur } = useApi<Ligne>('/archives/' + cle(ligne));
  return <Modal lecture compacte titre={tr('Archive') + ' · ' + ligne.reference} icone={Archive} fermer={fermer}>
    <Erreur message={erreur} />
    {d && <dl className="grid gap-3 wrap-anywhere">
      {[
        ['Module', traduire(d.module)], ['Élément', element(d)], ['État', traduire(d.statut)],
        ['Motif', traduire(d.motif)], ['Commentaire', commentaire(d)], ['Destinataire', d.destinataire],
        ['Archivé par', d.acteur ?? '—'], ['Rôle', d.role ? libelle(d.role) : null], ['Date', date(d)],
      ].map(([titre, valeur]) => valeur && titre && <section key={titre}>
        <dt className="text-sm text-(--deep)">{tr(titre)}</dt><dd>{valeur}</dd>
      </section>)}
      {d.statut === 'MASQUEE' && <a className="lien" href="#/notifications">{tr('Notifications')} · {tr('Masquées')}</a>}
    </dl>}
  </Modal>;
}

export default function Archives({ user }: { user: User }) {
  const admin = user.role === 'ADMIN';
  const [f, filtrer] = useState(() => admin && new URLSearchParams(location.hash.split('?')[1]).get('module') === 'Utilisateur'
    ? { ...vides, module: 'Utilisateur' } : vides);
  const [page, paginer] = useState(1);
  const [tri, trier] = useState({ id: 'archivee_le', desc: true });
  const [avantTri, memoriser] = useState<{ data: Resultat; page: number }>();
  const [selection, cocher] = useState<RowSelectionState>({});
  const [detail, consulter] = useState<Ligne>();
  const [action, confirmer] = useState<Action>();
  const params = new URLSearchParams({ page: String(page), tri: tri.id, sens: tri.desc ? 'desc' : 'asc' });
  for (const [k, v] of Object.entries(f)) if (v) params.set(k, v);
  const { data: resultat, erreur, recharger } = useApi<Resultat>('/archives?' + params, true);
  const [choix, definirChoix] = useState<Pick<Resultat, 'modules' | 'acteurs'>>();
  useEffect(() => {
    if (resultat) definirChoix({ modules:resultat.modules, acteurs:resultat.acteurs });
  }, [resultat]);
  const attente = !resultat && !erreur;
  const precedent = attente ? avantTri : undefined;
  const data = resultat ?? precedent?.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.taille)) : page;
  function aller(numero: number) {
    memoriser(undefined);
    paginer(numero);
    cocher({});
  }
  function modifier(champs: Partial<typeof f>) {
    filtrer({ ...f, ...champs });
    aller(1);
  }
  useEffect(() => { if (page > pages) aller(pages); }, [page, pages]);
  function actualiser() {
    aller(page);
    recharger();
  }
  function changerTri(nouveau: typeof tri) {
    if (resultat) memoriser({ data: resultat, page });
    trier(nouveau);
    paginer(1);
    cocher({});
  }
  const columns: ColumnDef<Ligne>[] = [];
  columns.push(
    { accessorKey: 'reference', enableHiding: false, header: tr('Référence'), cell: ({row}) => <strong>{row.original.reference}</strong> },
    { accessorKey: 'libelle', header: tr('Élément'), cell: ({row}) => element(row.original) },
    { accessorKey: 'module', header: tr('Module'), cell: ({row}) => traduire(row.original.module) },
    { accessorKey: 'motif', header: tr('Motif'), cell: ({row: {original: l}}) =>
      <section>{traduire(l.motif)}{l.motif === 'MANUEL' && <small className="line-clamp-2">{l.commentaire}</small>}</section> },
    { accessorKey: 'acteur', header: tr('Archivé par'), cell: ({row}) => row.original.acteur ?? '—' },
    { accessorKey: 'archivee_le', header: tr('Date'), cell: ({row}) => date(row.original) },
    { id: 'actions', enableHiding: false, header: tr('Actions'), cell: ({row: {original: l}}) =>
      <section className="flex items-center gap-1">
        <button className="outil" disabled={attente} title={tr('Détail')} aria-label={tr('Détail')+' · '+l.reference}
          onClick={() => consulter(l)}><Eye size={17} /></button>
        {admin && l.module !== 'Notification' && <button className="outil" disabled={attente} title={tr('Restaurer')}
          aria-label={tr('Restaurer')+' · '+l.reference} onClick={() => confirmer({restaurer:true, lignes:[l]})}><Undo2 size={17} /></button>}
        {admin && <button className="outil danger-avis" disabled={attente} title={tr('Supprimer cette archive ?')}
          aria-label={tr('Supprimer')+' · '+l.reference} onClick={() => confirmer({restaurer:false, lignes:[l]})}><Trash2 size={17} /></button>}
      </section> },
  );
  const table = useReactTable({
    columns, data: data?.lignes ?? [], getCoreRowModel: getCoreRowModel(), getRowId: cle,
    manualPagination: true, manualSorting: true, pageCount: pages,
    state: { rowSelection: selection, sorting: [tri] }, onRowSelectionChange: cocher,
  });
  const lignes = table.getSelectedRowModel().rows.map(r => r.original);
  const indicateurs = [
    ['Archives', data?.total], ['Désactivés', data?.desactives], ['Annulés ou refusés', data?.annules],
    ['Archivage manuel', data?.manuels],
  ] as const;
  return <section className="centre-avis grid min-w-0 gap-4 wrap-anywhere">
    <dl className="carte grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
      {indicateurs.map(([label, n]) => <section key={label}>
        <dt className="text-sm">{tr(label)}</dt><dd className="text-2xl font-bold text-(--deep)">{n === undefined ? '—' : nombre(n)}</dd>
      </section>)}
    </dl>
    <section className="carte registre">
      <BarreFiltres label={tr('Filtrer les archives')}
        recherche={{ nom: tr('Référence ou élément'), valeur: f.recherche, modifier: recherche => modifier({ recherche }) }}
        filtres={[
          { label: tr('Module'), value: f.module, onChange: module => modifier({ module }),
            options: [{ value: '', label: tr('Tous les modules') }, ...options(choix?.modules ?? [])] },
          { label: tr('Motif'), value: f.motif, onChange: motif => modifier({ motif }),
            options: [{ value: '', label: tr('Tous les motifs') }, ...options([...motifs,'MANUEL'])] },
          { label: tr('État'), value: f.statut, onChange: statut => modifier({ statut }),
            options: [{ value: '', label: tr('Tous les états') }, ...options([...motifs,'LIVREE','VALIDE','ACCEPTE','REALISEE'])] },
          ...(admin ? [
            { label: tr('Archivé par'), value: f.acteur, onChange: (acteur:string) => modifier({ acteur }), hasSearch: true,
              options: [{ value: '', label: tr('Tous les acteurs') }, ...(choix?.acteurs ?? []).map(u => ({value:String(u.id), label:u.nom}))] },
            { label: tr('Rôle'), value: f.role, onChange: (role:string) => modifier({ role }),
              options: [{ value: '', label: tr('Tous les rôles') }, ...roles.map(value => ({value, label:libelle(value)}))] },
          ] : []),
        ]}
        dates={[
          { label: tr('Du'), value: f.debut, max:f.fin, onChange: debut => modifier({ debut }) },
          { label: tr('Au'), value: f.fin, min:f.debut, onChange: fin => modifier({ fin }) },
        ]}
        reinitialiser={() => modifier(vides)}
        actions={[{ label:tr('Actualiser'), tooltip:tr('Actualiser'), isIconOnly:true, icon:<RefreshCw size={16} />, onClick:actualiser }]}
      />
      <Erreur message={erreur} />
      {admin && <BarreSelection nombre={lignes.length} annuler={() => cocher({})}>
        {lignes.every(l => l.module !== 'Notification') && <button className="action-avis" disabled={attente}
          onClick={() => confirmer({restaurer:true,lignes})}><Undo2 size={16}/>{tr('Restaurer')}</button>}
        <button className="action-avis danger-avis" disabled={attente}
          onClick={() => confirmer({restaurer:false,lignes})}><Trash2 size={16}/>{tr('Supprimer')}</button>
      </BarreSelection>}
      <DataTable table={table} titre={tr('Archives')} attente={attente} vide={tr('Aucune archive pour ces filtres.')}
        largeurs={{ actions:admin ? 'w-40' : 'w-24' }}
        serveur={{ page:precedent?.page ?? page, taille:data?.taille ?? 10, total:data?.total ?? 0, aller, trier:changerTri }}
        selection={admin ? l => l.reference : undefined} />
    </section>
    {detail && <Detail ligne={detail} fermer={() => consulter(undefined)} />}
    {action && <Confirmer danger={!action.restaurer} fermer={() => confirmer(undefined)}
      titre={tr(action.restaurer ? 'Restaurer la sélection ?' : 'Supprimer ces archives ?')}
      texte={action.lignes.map(l => l.reference).join(', ') + ' · ' + tr(action.restaurer
        ? 'Les fiches désactivées seront réactivées. Les dossiers clôturés garderont leur état et les stocks resteront inchangés.'
        : 'Cette opération est irréversible. Les dossiers associés sont conservés.')}
      bouton={tr(action.restaurer ? 'Restaurer' : 'Supprimer définitivement')}
      action={async () => {
        const elements = action.lignes.map(({module,id}) => ({module,id}));
        await api(action.restaurer ? '/archives/restaurer' : '/archives', action.restaurer ? 'POST' : 'DELETE', {elements});
        actualiser();
        notifier(tr('Archives mises à jour.'));
      }} />}
  </section>;
}
