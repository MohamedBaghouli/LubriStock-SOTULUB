import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { autoriser } from '../middleware/auth';
import { h, ErreurMetier } from '../middleware/errors';
import { JOUR, jourDepot } from '../domain/calendrier';
import { versMilli, depuisMilli } from '../domain/stock';
import { prevoir } from '../domain/pilotage';
import { listerProduits } from '../services/catalogue';
import { historiqueIA } from '../services/historiqueIA';

export const iaRoutes = Router();
const lecture = autoriser('ADMIN', 'GESTIONNAIRE_STOCK');
const quantite = z.number().min(0).max(10_000_000).multipleOf(0.001);
const simulation = z
  .object({
    produit_id: z.number().int().positive(),
    libre: quantite,
    net: quantite,
    attendu: quantite,
    arrivee: z.number().int().min(1).max(30),
    frequence: z.number().int().min(1).max(30),
  })
  .strict();
const predictions = z.object({
  source: z.enum(['depot', 'simulation']),
  date: z.string(),
  resultats: z.array(
    z.object({
      risque: z.number().int().min(0).max(2),
      chemin: z.array(
        z.object({ variable: z.string(), seuil: z.number(), valeur: z.number(), oui: z.boolean() }),
      ),
    }),
  ),
});

async function ml(route: string, body?: unknown) {
  try {
    const r = await fetch((process.env.ML_URL || 'http://127.0.0.1:8000') + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(route === '/entrainer' ? 30000 : 8000),
    });
    if (r.status === 409) throw new ErreurMetier('Entraînement déjà en cours.', 409);
    if (r.status === 422 && route === '/entrainer')
      throw new ErreurMetier('Historique insuffisant. Modèle précédent conservé.', 409);
    if (!r.ok) throw new Error();
    return await r.json();
  } catch (e) {
    if (e instanceof ErreurMetier) throw e;
    throw new ErreurMetier('Service IA indisponible. Les opérations de stock restent accessibles.', 503);
  }
}

async function analyser(responsable: boolean, scenario?: z.infer<typeof simulation>) {
  const fin = jourDepot(new Date());
  const [produits, mouvements, commandes] = await Promise.all([
    listerProduits(),
    prisma.mouvement.findMany({
      where: {
        type: { in: ['SORTIE', 'RETOUR'] },
        created_at: {
          gte: new Date((fin - 29) * JOUR - 3600000),
          lte: new Date(),
        },
      },
      select: { produit_id: true, created_at: true, type: true, quantite: true },
    }),
    prisma.commande.findMany({
      where: { annule_at: null },
      select: {
        produit_id: true,
        quantite: true,
        livraison_prevue: true,
        receptions: { select: { quantite: true } },
      },
    }),
  ]);
  const actifs = produits.filter((p) => p.actif && (!scenario || p.id === scenario.produit_id));
  if (scenario && !actifs.length) throw new ErreurMetier('Produit actif introuvable.', 404);
  const flux = new Map<number, { net: number; jours: Set<number> }>();
  for (const m of mouvements) {
    const f = flux.get(m.produit_id) ?? { net: 0, jours: new Set<number>() };
    f.net += (m.type === 'SORTIE' ? 1 : -1) * versMilli(m.quantite);
    if (m.type === 'SORTIE') f.jours.add(jourDepot(m.created_at));
    flux.set(m.produit_id, f);
  }
  const achats = new Map<number, { total: number; attendu: number; arrivee: number }>();
  for (const c of commandes) {
    const reste = versMilli(c.quantite) - c.receptions.reduce((s, r) => s + versMilli(r.quantite), 0);
    if (reste <= 0) continue;
    const a = achats.get(c.produit_id) ?? { total: 0, attendu: 0, arrivee: 31 };
    a.total += reste;
    const delai = c.livraison_prevue ? c.livraison_prevue.getTime() / JOUR - fin : 31;
    if (delai >= 1 && delai <= 30) {
      a.attendu += reste;
      a.arrivee = Math.min(a.arrivee, delai);
    }
    achats.set(c.produit_id, a);
  }
  const lignes = actifs.map((p) => {
    const conso = flux.get(p.id),
      a = achats.get(p.id);
    const entree = scenario
      ? {
          libre: scenario.libre,
          net: scenario.net,
          frequence: scenario.frequence,
          attendu: scenario.attendu,
          arrivee: scenario.attendu ? scenario.arrivee : 31,
        }
      : {
          libre: p.libre,
          net: depuisMilli(Math.max(0, conso?.net ?? 0)),
          frequence: conso?.jours.size ?? 0,
          attendu: depuisMilli(a?.attendu ?? 0),
          arrivee: a?.arrivee ?? 31,
        };
    // Les achats utilisent les règles validées et tous les reliquats, même en retard.
    const besoin =
      responsable && !scenario
        ? prevoir(p, conso?.net ?? 0, a?.total ?? 0, 30, new Date(fin * JOUR))
        : undefined;
    return {
      id: p.id,
      code: p.code,
      designation: p.designation,
      unite: p.unite_base,
      niveau: p.niveau,
      reserve: p.reserve,
      entree,
      achat: besoin
        ? {
            quantite: besoin.quantite,
            ouvert: besoin.attendu,
            delai: p.delai_livraison_jours,
            urgence: besoin.risque,
          }
        : undefined,
    };
  });
  const entrees = lignes.map((l) => l.entree).filter((e) => e.libre > 0 && e.net > 0);
  const rep = predictions.safeParse(await ml('/predire', entrees));
  if (!rep.success || rep.data.resultats.length !== entrees.length)
    throw new ErreurMetier('Réponse IA incomplète.', 502);
  const { source, date, resultats } = rep.data;
  let idx = 0;
  return {
    source,
    date,
    lignes: lignes
      .map(({ entree, ...l }) => {
        const r = entree.libre > 0 && entree.net > 0 ? resultats[idx++] : null;
        return {
          ...l,
          ...entree,
          risque: entree.libre === 0 ? 3 : (r?.risque ?? -1),
          chemin: r?.chemin ?? [],
        };
      })
      .sort((a, b) => b.risque - a.risque || a.code.localeCompare(b.code)),
  };
}

iaRoutes.get('/dashboard/ruptures', lecture, h(async (_req, res) => {
  const { lignes } = await analyser(false);
  res.json(lignes.filter(l => l.risque >= 2).map(({ id, code, designation, libre, unite }) =>
    ({ id, code, designation, libre, unite })));
}));

iaRoutes.get(
  '/ia/risques',
  lecture,
  h(async (_req, res) => {
    res.json(await analyser(true));
  }),
);
iaRoutes.post(
  '/ia/simuler',
  autoriser('GESTIONNAIRE_STOCK'),
  h(async (req, res) => {
    res.json(await analyser(true, simulation.parse(req.body)));
  }),
);
iaRoutes.get(
  '/ia/performance',
  lecture,
  h(async (_req, res) => {
    res.json(await ml('/performance'));
  }),
);
let enCours = false;
iaRoutes.post(
  '/ia/entrainer',
  autoriser('ADMIN'),
  h(async (_req, res) => {
    if (enCours) throw new ErreurMetier('Entraînement déjà en cours.', 409);
    enCours = true;
    try {
      res.json(await ml('/entrainer', await historiqueIA()));
    } finally {
      enCours = false;
    }
  }),
);
