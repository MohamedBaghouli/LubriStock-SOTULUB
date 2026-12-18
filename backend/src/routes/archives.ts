import { Router, type Request } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { h, ErreurMetier } from '../middleware/errors';
import { autoriser } from '../middleware/auth';
import { archiverDossier, classerDevisExpires, exigerActif, lecture, modules } from '../services/archives';
import { actualiserNotifications } from '../services/notifications';

export const archiveRoutes = Router();
const id = z.number().int().positive().max(2147483647);
const cle = z.object({ module: z.enum(modules), id }).strict();
const selection = z.object({ elements: z.array(cle).min(1).max(100) }).strict();
const tri = {
  reference: Prisma.sql`reference`, libelle: Prisma.sql`libelle`, module: Prisma.sql`module`,
  statut: Prisma.sql`statut`, motif: Prisma.sql`motif`, acteur: Prisma.sql`acteur`, archivee_le: Prisma.sql`archivee_le`,
};
const filtres = z.object({
  recherche: z.string().trim().max(100).optional(), module: z.enum(modules).optional(),
  motif: z.string().max(30).optional(), statut: z.string().max(30).optional(),
  debut: z.iso.date().optional(), fin: z.iso.date().optional(), acteur: z.coerce.number().int().positive().max(2147483647).optional(),
  role: z.nativeEnum(Role).optional(), page: z.coerce.number().int().min(1).max(1000000).default(1),
  tri: z.enum(['reference','libelle','module','statut','motif','acteur','archivee_le']).default('archivee_le'),
  sens: z.enum(['asc','desc']).default('desc'),
}).strict();

function perimetre({ role, id }: Request['user']) {
  if (role === 'ADMIN') return Prisma.sql`true`;
  const droits = [Prisma.sql`module IN (${Prisma.join([...lecture[role]])})`,
    Prisma.sql`(module <> 'Notification' OR (personne_id=${id} AND role::text=${role}))`];
  if (role === 'MAINTENANCE') droits.push(Prisma.sql`(module <> 'Demande' OR personne_id=${id})`);
  if (role === 'MAGASINIER') droits.push(Prisma.sql`(module <> 'Demande' OR statut='LIVREE')`);
  return Prisma.join(droits,' AND ');
}
archiveRoutes.use('/archives', (_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
archiveRoutes.get(['/archives','/archives/statistiques'], h(async (req,res) => {
  const f = filtres.parse(req.query);
  const admin = req.user.role === 'ADMIN';
  if (!admin && (f.acteur || f.role)) throw new ErreurMetier('Filtre réservé à l’administration.',403);
  if (f.debut && f.fin && f.debut > f.fin) throw new ErreurMetier('Dates inversées.');
  await actualiserNotifications();
  if (lecture[req.user.role].includes('Devis')) await classerDevisExpires();
  const clauses = [perimetre(req.user)];
  if (f.module) clauses.push(Prisma.sql`module=${f.module}`);
  if (f.statut) clauses.push(Prisma.sql`statut=${f.statut}`);
  if (f.motif) clauses.push(Prisma.sql`motif=${f.motif}`);
  if (f.acteur) clauses.push(Prisma.sql`acteur_id=${f.acteur}`);
  if (f.role) clauses.push(Prisma.sql`role::text=${f.role}`);
  if (f.recherche) clauses.push(Prisma.sql`strpos(lower(reference||' '||libelle||' '||coalesce(commentaire,'')),lower(${f.recherche}))>0`);
  if (f.debut) clauses.push(Prisma.sql`archivee_le >= ${new Date(f.debut+'T00:00:00+01:00')}`);
  if (f.fin) clauses.push(Prisma.sql`archivee_le < ${new Date(+new Date(f.fin+'T00:00:00+01:00')+86400000)}`);
  const base = Prisma.sql`FROM registre_archives WHERE ${Prisma.join(clauses,' AND ')}`;
  const taille = 10;
  const resultat = await prisma.$transaction(async tx => {
    const [stats] = await tx.$queryRaw<Record<string, number>[]>`
      SELECT count(*)::int total, count(*) FILTER(WHERE statut='DESACTIVE')::int desactives,
        count(*) FILTER(WHERE statut IN ('REFUSE','REFUSEE','ANNULE','ANNULEE'))::int annules,
        count(*) FILTER(WHERE motif='MANUEL')::int manuels ${base}`;
    if (req.path.endsWith('/statistiques')) return stats;
    const sens = f.sens === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const lignes = await tx.$queryRaw`SELECT * ${base} ORDER BY ${tri[f.tri]} ${sens} NULLS LAST, module,id DESC
      LIMIT ${taille} OFFSET ${(f.page-1)*taille}`;
    const acteurs = admin ? await tx.utilisateur.findMany({ select: { id:true, nom:true }, orderBy:{nom:'asc'} }) : undefined;
    return { ...stats, lignes, taille, acteurs, modules: lecture[req.user.role] };
  }, { isolationLevel: 'RepeatableRead' });
  res.json(resultat);
}));
archiveRoutes.get('/archives/:type/:id', h(async (req,res) => {
  const module = z.enum(modules).parse(req.params.type);
  const numero = id.parse(Number(req.params.id));
  const [ligne] = await prisma.$queryRaw<unknown[]>`SELECT * FROM registre_archives
    WHERE ${perimetre(req.user)} AND module=${module} AND id=${numero}`;
  if (!ligne) throw new ErreurMetier('Archive introuvable.',404);
  res.json(ligne);
}));

type Tx = Prisma.TransactionClient;
async function verifierSession(tx: Tx, req: Request) {
  const u = await tx.utilisateur.findUniqueOrThrow({where:{id:req.user.id}, select:{actif:true,role:true,session_version:true}});
  if (!u.actif || u.role !== req.user.role || u.session_version !== req.authVersion) throw new ErreurMetier('Accès révoqué',403);
}
function tracer(tx: Tx, req: Request, action: string, ligne: { module:string; source_id:number; reference:string }, motif: string) {
  return tx.journal.create({data:{
    domaine: ligne.module, action, cible_id: ligne.source_id, cible: ligne.reference,
    acteur_id:req.user.id, acteur:req.user.nom, role:req.user.role, apres:{ motif },
  }});
}
const motif = z.string().trim().min(3).max(500);
const demandeArchivage = z.union([
  cle.extend({ motif }),
  z.object({ module: z.enum(modules), ids: z.array(id).min(1).max(50), motif }).strict(),
]);

archiveRoutes.post('/archives', h(async (req,res) => {
  const d = demandeArchivage.parse(req.body);
  const ids = 'id' in d ? [d.id] : d.ids;
  if (new Set(ids).size !== ids.length) throw new ErreurMetier('Sélection invalide.');
  // Les mêmes contrôles et la même transaction couvrent chaque ligne du lot.
  const archives = await operation(req.user.id, async tx => {
    await verifierSession(tx,req);
    const resultat = [];
    for (const source of ids.sort((a,b) => a-b)) {
      const a = await archiverDossier(tx,req.user,d.module,source,d.motif);
      await tracer(tx,req,'Archivage',a,d.motif);
      resultat.push(a.id);
    }
    return resultat;
  });
  res.status(201).json('id' in d ? {id:archives[0]} : {ids:archives});
}));

function traiter(restaurer: boolean) {
  return h(async (req,res) => {
    const { elements } = selection.parse(req.body);
    await operation(req.user.id, async tx => {
      await verifierSession(tx,req);
      if (elements.some(e => e.module === 'Notification')) await tx.$executeRaw`SELECT pg_advisory_xact_lock(7710010)`;
      for (const {module,id} of elements.sort((a,b) => Number(b.module === 'Fournisseur') - Number(a.module === 'Fournisseur') || a.id-b.id)) {
        const conflit = () => new ErreurMetier('Archive indisponible. Actualisez la liste.',409);
        if (module === 'Notification') {
          const n = await tx.notificationArchive.findUnique({where:{id}});
          if (!n || restaurer) throw conflit();
          await tx.notificationArchive.delete({where:{id}});
          await tracer(tx,req,'Suppression définitive',{module,source_id:id,reference:'NOT-'+id},n.motif);
          continue;
        }
        const where = {id,module,restauree_le:null,supprimee_le:null};
        const a = await tx.archive.findFirst({where});
        if (!a) throw conflit();
        const r = await tx.archive.updateMany({where,data:restaurer ? {restauree_le:new Date()} : {supprimee_le:new Date()}});
        if (!r.count) throw conflit();
        if (restaurer && a.statut === 'DESACTIVE') {
          const source = {id:a.source_id,actif:false};
          const data = {actif:true};
          if (module === 'Utilisateur') await tx.utilisateur.update({where:source,data});
          if (module === 'Produit') {
            const p = await tx.produit.findUniqueOrThrow({where:source});
            await exigerActif(tx,'Fournisseur',p.fournisseur_id);
            await tx.produit.update({where:source,data});
          }
          if (module === 'Equipement') await tx.equipement.update({where:source,data});
          if (module === 'Fournisseur') await tx.fournisseur.update({where:source,data});
        }
        await tracer(tx,req,restaurer ? 'Restauration' : 'Suppression de l’archive',a,a.commentaire ?? a.motif);
      }
    });
    res.json({ok:true});
  });
}
archiveRoutes.post('/archives/restaurer',autoriser('ADMIN'),traiter(true));
archiveRoutes.delete('/archives',autoriser('ADMIN'),traiter(false));
