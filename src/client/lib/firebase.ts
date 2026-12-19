import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut as firebaseSignOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';

const DEV_TOKEN_KEY = 'ukraine_security_map_dev_token';
const EMAIL_LINK_STORAGE_KEY = 'ukraine_security_map_email_for_signin';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId,
);

export const isDevAuthEnabled =
  import.meta.env.VITE_ALLOW_DEV_AUTH === 'true' || !isFirebaseConfigured;

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

export function getFirebaseAuthInstance(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (!firebaseApp) {
    firebaseApp = getApps()[0] ?? initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);
  }
  return firebaseAuth;
}

export function encodeDevToken(email: string, name?: string): string {
  const payload = JSON.stringify({
    email: email.trim().toLowerCase(),
    name: name?.trim() || undefined,
  });
  const base64 = btoa(unescape(encodeURIComponent(payload)));
  return `dev:${base64}`;
}

export function getStoredDevToken(): string | null {
  return sessionStorage.getItem(DEV_TOKEN_KEY);
}

export function signInWithDevEmail(email: string, name?: string): string {
  const token = encodeDevToken(email, name);
  sessionStorage.setItem(DEV_TOKEN_KEY, token);
  window.dispatchEvent(new CustomEvent('dev-auth-changed'));
  return token;
}

export async function signInWithFirebaseEmail(email: string, password: string): Promise<void> {
  const auth = getFirebaseAuthInstance();
  if (!auth) throw new Error('Firebase не налаштовано у .env');
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithFirebaseEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<void> {
  const auth = getFirebaseAuthInstance();
  if (!auth) throw new Error('Firebase не налаштовано у .env');
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
}

export async function sendFirebaseMagicLink(email: string): Promise<void> {
  const auth = getFirebaseAuthInstance();
  if (!auth) throw new Error('Firebase не налаштовано у .env');
  const trimmed = email.trim().toLowerCase();
  await sendSignInLinkToEmail(auth, trimmed, {
    url: window.location.origin,
    handleCodeInApp: true,
  });
  localStorage.setItem(EMAIL_LINK_STORAGE_KEY, trimmed);
}

export async function completeFirebaseMagicLinkIfPresent(): Promise<boolean> {
  const auth = getFirebaseAuthInstance();
  if (!auth) return false;
  if (!isSignInWithEmailLink(auth, window.location.href)) return false;

  const storedEmail =
    localStorage.getItem(EMAIL_LINK_STORAGE_KEY) ??
    window.prompt('Підтвердіть вашу електронну пошту для завершення входу:');
  if (!storedEmail) return false;

  await signInWithEmailLink(auth, storedEmail, window.location.href);
  localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
  window.history.replaceState({}, document.title, window.location.pathname);
  return true;
}

export async function signOutCurrentUser(): Promise<void> {
  sessionStorage.removeItem(DEV_TOKEN_KEY);
  window.dispatchEvent(new CustomEvent('dev-auth-changed'));
  const auth = getFirebaseAuthInstance();
  if (auth) {
    await firebaseSignOut(auth);
  }
}

export function subscribeToAuthToken(callback: (token: string | null) => void): () => void {
  const auth = getFirebaseAuthInstance();

  const handleDevChange = () => {
    const devToken = getStoredDevToken();
    if (devToken) {
      callback(devToken);
    } else if (!auth?.currentUser) {
      callback(null);
    }
  };

  window.addEventListener('dev-auth-changed', handleDevChange);

  let unsubFirebase: (() => void) | null = null;
  if (auth) {
    unsubFirebase = onIdTokenChanged(auth, async (user) => {
      if (user) {
        const idToken = await user.getIdToken();
        callback(idToken);
      } else {
        callback(getStoredDevToken());
      }
    });
  } else {
    callback(getStoredDevToken());
  }

  return () => {
    window.removeEventListener('dev-auth-changed', handleDevChange);
    unsubFirebase?.();
  };
}
