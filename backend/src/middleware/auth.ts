import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { config } from '../config';
import { prisma } from '../db';
import { ErreurMetier } from './errors';

declare global {
  namespace Express {
    interface Request {
      user: { id: number; role: Role; nom: string; email: string; changement_mdp_requis: boolean; photo?: string | null };
      authVersion: number;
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
    const u = await prisma.utilisateur.findUnique({
      where: { id: Number(payload.sub) },
      select: {
        id: true, role: true, nom: true, email: true, changement_mdp_requis: true,
        actif: true, session_version: true, photo: req.path === '/auth/me',
      },
    });
    if (!u?.actif) throw new ErreurMetier('Compte désactivé', 401);
    if ((payload.version ?? 0) !== u.session_version) throw new ErreurMetier('Session révoquée', 401);
    req.authVersion = u.session_version;
    req.user = { id: u.id, role: u.role, nom: u.nom, email: u.email, changement_mdp_requis: u.changement_mdp_requis, photo: u.photo };
    const permis = (req.method === 'GET' && ['/auth/me', '/compte'].includes(req.path))
      || (req.method === 'POST' && ['/auth/logout', '/compte/mot-de-passe'].includes(req.path));
    if (u.changement_mdp_requis && !permis) {
      _res.status(403).json({ message: 'Veuillez changer votre mot de passe initial.', code: 'MOT_DE_PASSE_A_CHANGER' });
      return;
    }
    next();
  } catch (e) {
    next(e);
  }
};

export const autoriser =
  (...roles: [Role, ...Role[]]): RequestHandler =>
  (req, _res, next) =>
    next(
      roles.includes(req.user.role)
        ? undefined
        : new ErreurMetier('Action non autorisée pour votre rôle', 403),
    );
