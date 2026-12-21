import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const INITIAL_ADMIN_EMAIL = '24wh1a05y9@bvrithyderabad.edu.in';

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

export interface AuthedRequest extends Request {
  authUser?: VerifiedUser;
}

let cachedWebApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  if (cachedWebApiKey) return cachedWebApiKey;
  if (process.env.FIREBASE_WEB_API_KEY) {
    cachedWebApiKey = process.env.FIREBASE_WEB_API_KEY;
    return cachedWebApiKey;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      if (cfg.apiKey) {
        cachedWebApiKey = cfg.apiKey;
        return cachedWebApiKey;
      }
    }
  } catch {
    // Ignore unreadable config file
  }
  return null;
}

function getAllowedAdminEmails(): Set<string> {
  const envRaw = process.env.ADMIN_EMAILS?.trim();
  if (envRaw) {
    return new Set(
      envRaw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    );
  }
  return new Set([INITIAL_ADMIN_EMAIL.toLowerCase()]);
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser | null> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey || !token || token.length < 20) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email) return null;

    const email = user.email.toLowerCase();
    const admins = getAllowedAdminEmails();
    const emailVerified = Boolean(user.emailVerified);
    const isAdmin = emailVerified && admins.has(email);

    return {
      uid: user.localId,
      email: user.email,
      emailVerified,
      isAdmin,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

/**
 * Requires a verified Firebase ID token AND admin email membership
 * before permitting mutations to the shared catalog JSON store.
 */
export async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sign in with an admin Google account to modify the catalog.' });
    return;
  }

  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Your sign-in session could not be verified. Please sign in again.' });
    return;
  }

  if (!user.isAdmin) {
    res.status(403).json({
      error: `Account (${user.email}) is read-only for the shared catalog. Sign in with a configured admin account.`,
    });
    return;
  }

  req.authUser = user;
  next();
}

export async function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (token) {
    const user = await verifyFirebaseIdToken(token);
    if (user) req.authUser = user;
  }
  next();
}
