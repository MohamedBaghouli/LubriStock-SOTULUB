import { prixVisible, stockVisible } from '../services/visibilite';
import { avecArchivage, exigerActif, verifierRetrait } from '../services/archives';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, operation } from '../db';
import { h, ErreurMetier } from '../middleware/errors';
import { autoriser } from '../middleware/auth';
import { listerProduits, listerStocks } from '../services/catalogue';

export const catalogueRoutes = Router();
const id = (v: unknown) => z.coerce.number().int().positive().parse(v);
// PUT replaces the whole resource: an empty or omitted optional field is cleared.
const vide = (v: unknown) => (v === '' || v === undefined ? null : v);
const texte = z.preprocess(vide, z.string().trim().nullish());
const lien = z.preprocess(vide, z.string().url().regex(/^https?:\/\//, 'Lien http(s) requis').nullish());

const produit = z.object({
  code: z.string().trim().min(2), designation: z.string().trim().min(2), marque: z.string().trim().min(1),
  categorie: z.enum(['HUILE_MOTEUR', 'HUILE_HYDRAULIQUE', 'HUILE_ENGRENAGE', 'GRAISSE', 'FLUIDE_DE_COUPE', 'HUILE_DE_BASE', 'AUTRE']),
  type_base: z.enum(['MINERALE', 'SEMI_SYNTHETIQUE', 'SYNTHETIQUE']),
  type_grade: z.enum(['ISO_VG', 'SAE', 'NLGI', 'AUCUN']), grade: texte,
  unite_base: z.enum(['L', 'KG']),
  seuil_alerte: z.coerce.number().min(0).max(10_000_000).multipleOf(0.001),
  stock_securite: z.coerce.number().min(0).max(10_000_000).multipleOf(0.001),
  stock_cible: z.coerce.number().min(0).max(10_000_000).multipleOf(0.001),
  prix_unitaire: z.coerce.number().min(0).max(999_999_999.999).multipleOf(0.001),
  fds_url: lien, ft_url: lien, fds_revision: z.preprocess(vide, z.coerce.date().nullish()),
  fournisseur_id: z.preprocess(vide, z.coerce.number().int().nullish()),
  actif: z.boolean().default(true),
});
function lireProduit(body: unknown) {
  const d = produit.parse(body);
  if (d.stock_securite > d.seuil_alerte || d.seuil_alerte > d.stock_cible)
    throw new ErreurMetier('Il faut : stock de sécurité ≤ seuil d’alerte ≤ stock cible');
  return d;
}

catalogueRoutes.get('/produits', h(async (req, res) => {
  const produits = (await listerProduits()).map(p => prixVisible(req.user.role, p));
  res.json(req.query.archivage === '1' ? await avecArchivage('Produit', req.user.role, produits) : produits);
}));
// Modifier les pièces du catalogue sans réécrire les seuils ni les tarifs.
catalogueRoutes.put('/produits/:id/documents', autoriser('GESTIONNAIRE_STOCK'), h(async (req,res) => {
  const data = produit.pick({fds_url:true, ft_url:true, fds_revision:true}).strict().parse(req.body);
  if (data.fds_revision && !data.fds_url) throw new ErreurMetier('Indiquez le lien de la fiche de sécurité ou effacez sa date de révision.');
  await operation(req.user.id, tx => tx.produit.update({ where:{id:id(req.params.id),actif:true},data }));
  res.json({ok:true});
}));
catalogueRoutes.post('/produits', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  res.status(201).json(await operation(req.user.id, async tx => {
    const data = lireProduit(req.body);
    await exigerActif(tx, 'Fournisseur', data.fournisseur_id);
    return tx.produit.create({ data });
  }));
}));
catalogueRoutes.put('/produits/:id', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  const d = lireProduit(req.body);
  const pid = id(req.params.id);
  const resultat = await operation(req.user.id, async tx=>{
    await tx.$queryRaw`SELECT id FROM "Produit" WHERE id = ${pid} FOR UPDATE`;
    const actuel = await tx.produit.findUniqueOrThrow({ where: { id: pid }, include: { _count: { select: { lots: true, commandes: true, devis:true, demandes: true, interventions: true } } } });
    if (!actuel.actif) throw new ErreurMetier('Produit désactivé.',409);
    await exigerActif(tx, 'Fournisseur', d.fournisseur_id);
    if (!d.actif) await verifierRetrait(tx,'Produit',pid);
    if (actuel.unite_base !== d.unite_base && Object.values(actuel._count).some(Boolean))
      throw new ErreurMetier("L’unité de ce produit est déjà utilisée.", 409);
    return tx.produit.update({ where: { id: pid }, data: d });
  });
  res.json(resultat);
}));

const fournisseur = z.object({
  nom: z.string().trim().min(2), contact: texte, telephone: texte, adresse: texte,
  email: z.preprocess(vide, z.string().email().nullish()),
  delai_livraison_jours: z.coerce.number().int().min(0),
});
catalogueRoutes.get('/fournisseurs', autoriser('ADMIN', 'GESTIONNAIRE_STOCK', 'MAGASINIER'), h(async (req, res) => {
  const fournisseurs = await prisma.fournisseur.findMany({
    orderBy: { nom: 'asc' },
  });
  res.json(req.query.archivage === '1' ? await avecArchivage('Fournisseur', req.user.role, fournisseurs) : fournisseurs);
}));
catalogueRoutes.post('/fournisseurs', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  res.status(201).json(await operation(req.user.id, tx => tx.fournisseur.create({ data: fournisseur.parse(req.body) })));
}));
catalogueRoutes.put('/fournisseurs/:id', autoriser('GESTIONNAIRE_STOCK'), h(async (req, res) => {
  res.json(await operation(req.user.id, tx => tx.fournisseur.update({ where: { id: id(req.params.id), actif: true }, data: fournisseur.parse(req.body) })));
}));

catalogueRoutes.get('/references', h(async (req, res) => {
  const [conditionnements, emplacements, equipements] = await Promise.all([
    prisma.conditionnement.findMany({ orderBy: { id: 'asc' } }),
    prisma.emplacement.findMany({ orderBy: { code: 'asc' } }),
    prisma.equipement.findMany({ where: { actif: true }, orderBy: { code: 'asc' } }),
  ]);
  res.json({
    conditionnements: conditionnements.map((c) => ({ ...c, contenance: Number(c.contenance) })),
    emplacements: emplacements.map((e) => ({ ...e, capacite: Number(e.capacite) })),
    equipements: req.query.archivage === '1' ? await avecArchivage('Equipement', req.user.role, equipements) : equipements,
  });
}));

catalogueRoutes.get('/stocks', h(async (req, res) => res.json((await listerStocks()).map(s => stockVisible(req.user.role, s)))));
