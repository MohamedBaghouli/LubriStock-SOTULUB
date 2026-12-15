import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { config } from '../config';
import { prisma } from '../db';
import { ErreurMetier } from './errors';

declare global {
  namespace Express {
    interface Request {
      user: { id: number; role: Role; nom: string };
    }
  }
}

// The user is reloaded on each request so deactivation and role changes apply immediately.
export const authentifier: RequestHandler = async (req, _res, next) => {
  try {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) throw new ErreurMetier('Authentification requise', 401);
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    } catch {
      throw new ErreurMetier('Session expirée', 401);
    }
    const u = await prisma.utilisateur.findUnique({ where: { id: Number(payload.sub) } });
    if (!u?.actif) throw new ErreurMetier('Compte désactivé', 401);
    if ((payload.version ?? 0) !== u.session_version) throw new ErreurMetier('Session révoquée', 401);
    req.user = { id: u.id, role: u.role, nom: u.nom };
    next();
  } catch (e) {
    next(e);
  }
};

export const autoriser =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) =>
    next(
      req.user.role === 'ADMIN' || roles.includes(req.user.role)
        ? undefined
        : new ErreurMetier('Action non autorisée pour votre rôle', 403),
    );
