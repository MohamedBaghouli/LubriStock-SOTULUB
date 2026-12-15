import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export class ErreurMetier extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Express 4 does not catch rejected promises by itself. */
export const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res).catch(next); };

export function gestionErreurs(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ErreurMetier) return res.status(err.status).json({ message: err.message });
  if (err instanceof RangeError) return res.status(409).json({ message: err.message });
  if (err instanceof ZodError)
    return res.status(400).json({ message: err.issues.map(i => {
      const champ = i.path.join('.').replaceAll('_',' ');
      if (i.code === 'not_multiple_of') return champ + ' — trois décimales maximum.';
      if (i.code === 'too_small') return champ + ' — valeur manquante ou trop petite.';
      if (i.code === 'too_big') return champ + ' — valeur trop grande.';
      return champ + ' — valeur invalide.';
    }).join(' ') });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ message: 'Cet enregistrement existe déjà' });
    if (err.code === 'P2003') return res.status(409).json({ message: 'Référence invalide ou enregistrement utilisé' });
    if (err.code === 'P2025') return res.status(404).json({ message: 'Enregistrement introuvable' });
  }
  console.error(err);
  return res.status(500).json({ message: 'Erreur interne du serveur' });
}
