import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { userById } from '../db.js';
import type { AppUser, Role } from '../types.js';
import { HttpError } from '../utils/http.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user: AppUser;
    }
  }
}

export const COOKIE = 'wf_token';
const ISSUER = 'workforce360';
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/' } as const;

export function setSession(res: Response, user: AppUser) {
  const token = jwt.sign({ sub: user.id, v: user.tokenVersion }, config.jwtSecret, { expiresIn: '8h', issuer: ISSUER, algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: 8 * 3600 * 1000 });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, cookieOptions);
}

/** The user is re-read on every request, so role changes and deactivation apply at once. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, 'Please sign in');
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer: ISSUER }) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again');
  }
  const user = await userById(String(payload.sub));
  if (!user || !user.active || user.tokenVersion !== payload.v) {
    throw new HttpError(401, 'Your session has ended. Please sign in again');
  }
  req.user = user;
  next();
}

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction) {
  if (req.user.mustChangePassword) throw new HttpError(403, 'Change your temporary password first');
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!roles.includes(req.user.role as Role)) throw new HttpError(403, 'You do not have access to this');
    next();
  };
