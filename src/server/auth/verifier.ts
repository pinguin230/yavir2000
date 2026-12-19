import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedIdentity {
  uid: string;
  email: string;
  name?: string | null;
}

export interface TokenVerifier {
  readonly mode?: 'firebase' | 'dev';
  verifyToken(token: string): Promise<VerifiedIdentity>;
}

function ensureFirebaseAdminInitialized(): boolean {
  if (getApps().length > 0) return true;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson);
    initializeApp({ credential: cert(parsed) });
    return true;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
    return true;
  }

  if (projectId) {
    initializeApp({ projectId });
    return true;
  }

  return false;
}

export function createDefaultTokenVerifier(): TokenVerifier {
  const hasFirebase = ensureFirebaseAdminInitialized();
  const allowDevAuth = process.env.ALLOW_DEV_AUTH === 'true';

  return {
    mode: hasFirebase ? 'firebase' : 'dev',
    async verifyToken(token: string): Promise<VerifiedIdentity> {
      const trimmed = token.trim();
      if (!trimmed) {
        throw new Error('Порожній токен авторизації');
      }

      if (allowDevAuth && trimmed.startsWith('dev:')) {
        const rawPayload = trimmed.slice('dev:'.length);
        const decoded = Buffer.from(rawPayload, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded) as { email?: string; name?: string };
        const email = parsed.email?.trim().toLowerCase();
        if (!email || !email.includes('@')) {
          throw new Error('Некоректний dev-токен');
        }
        return {
          uid: `dev-${email}`,
          email,
          name: parsed.name?.trim() || null,
        };
      }

      if (!hasFirebase) {
        throw new Error(
          'Firebase Admin не налаштовано. Додайте FIREBASE_PROJECT_ID у .env або увімкніть ALLOW_DEV_AUTH=true.',
        );
      }

      const decodedToken = await getAuth().verifyIdToken(trimmed);
      if (!decodedToken.email) {
        throw new Error('Обліковий запис Firebase не містить електронної пошти');
      }

      return {
        uid: decodedToken.uid,
        email: decodedToken.email.trim().toLowerCase(),
        name: decodedToken.name ?? null,
      };
    },
  };
}
