import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'firebase/auth';

// The Firebase Web config is public client configuration. It is deliberately
// read from Vite's client/.env file and never includes a service-account secret.
const config = {
  apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
  projectId: String(import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
  appId: String(import.meta.env.VITE_FIREBASE_APP_ID || '').trim()
};

export const firebaseConfigured = Object.values(config).every(value => value.length > 0);
export const firebaseConfigStatus = Object.freeze({
  configured: firebaseConfigured,
  projectId: config.projectId,
  apiKeyLength: config.apiKey.length,
  apiKeySuffix: config.apiKey ? config.apiKey.slice(-4) : '',
  authDomain: config.authDomain,
  appIdPresent: Boolean(config.appId)
});

const APP_NAME = 'appverse-ai-web';
const existingFirebaseApp = getApps().find(app => app.name === APP_NAME);
export const firebaseApp = firebaseConfigured
  ? (existingFirebaseApp || initializeApp(config, APP_NAME))
  : null;
export const auth = firebaseApp ? getAuth(firebaseApp) : null;

if (import.meta.env.DEV) {
  console.info('[AppVerse] Firebase client configuration:', {
    configured: firebaseConfigStatus.configured,
    projectId: firebaseConfigStatus.projectId || '(missing)',
    apiKeySuffix: firebaseConfigStatus.apiKeySuffix ? `…${firebaseConfigStatus.apiKeySuffix}` : '(missing)',
    apiKeyLength: firebaseConfigStatus.apiKeyLength,
    authDomain: firebaseConfigStatus.authDomain || '(missing)'
  });
}

async function ensurePersistentSession() {
  if (!auth) throw new Error('Firebase Authentication is not configured. Check client/.env and restart the Vite server.');
  await setPersistence(auth, browserLocalPersistence);
}

export async function firebaseSignInGoogle() {
  await ensurePersistentSession();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function firebaseSignInEmail(email, password) {
  await ensurePersistentSession();
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function firebaseCreateAccount(email, password, displayName) {
  await ensurePersistentSession();
  const result = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName) await updateProfile(result.user, { displayName });
  return result.user;
}

export async function firebaseSendPasswordReset(email) {
  await ensurePersistentSession();
  return sendPasswordResetEmail(auth, email);
}

export async function firebaseSignOut() {
  if (auth) return signOut(auth);
}

export function firebaseAuthListener(callback) {
  if (!auth) return () => {};
  return onAuthStateChanged(auth, callback);
}

export function firebaseUserProfile(user) {
  const provider = user.providerData?.some(item => item.providerId === 'google.com') ? 'google' : 'password';
  return {
    uid: user.uid,
    name: user.displayName || user.email?.split('@')[0] || 'AppVerse User',
    email: user.email || '',
    picture: user.photoURL || '',
    provider
  };
}

// Safe, non-mutating smoke test. An incomplete sign-up body must be rejected
// for a missing field when the API key is accepted; it never creates an account.
export async function diagnoseFirebaseConfiguration() {
  if (!firebaseConfigured) {
    return { ok: false, code: 'CONFIG_MISSING', message: 'Firebase settings are missing. Check client/.env.' };
  }
  const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(config.apiKey)}`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    const body = await response.json().catch(() => ({}));
    const code = String(body?.error?.message || '');
    if (['MISSING_EMAIL', 'MISSING_PASSWORD', 'INVALID_EMAIL'].some(value => code.includes(value))) {
      return { ok: true, code, message: 'Firebase accepted the API key. The remaining issue is not an invalid API key.' };
    }
    if (code.includes('API_KEY_INVALID')) {
      return { ok: false, code, message: 'Google Identity Toolkit rejected the API key loaded by this website. Re-copy the current Web App config and check duplicate .env files or API-key status.' };
    }
    if (code.includes('API_KEY_SERVICE_BLOCKED')) {
      return { ok: false, code, message: 'The API key is valid but Identity Toolkit is blocked by its API restrictions. Allow Identity Toolkit API for this Firebase Browser key.' };
    }
    if (code.includes('IDENTITY_TOOLKIT_API_DISABLED') || code.includes('SERVICE_DISABLED')) {
      return { ok: false, code, message: 'Identity Toolkit API is not enabled for this Google Cloud project.' };
    }
    return { ok: response.ok, code: code || `HTTP_${response.status}`, message: code || `Firebase returned HTTP ${response.status}. Check the browser console for details.` };
  } catch (error) {
    return { ok: false, code: 'NETWORK_ERROR', message: `Could not reach Firebase for the configuration test: ${error?.message || 'network error'}` };
  }
}

export function friendlyFirebaseError(error) {
  const code = String(error?.code || '');
  const rawMessage = String(error?.message || '');
  if (/api-key-not-valid|API_KEY_INVALID|invalid-api-key/i.test(`${code} ${rawMessage}`)) {
    return 'Firebase rejected the API key loaded by this website. Use “Test Firebase connection” below; this checks the exact key Vite loaded without creating an account.';
  }
  const messages = {
    'auth/invalid-credential': 'Email or password is incorrect. Check your details or reset your password.',
    'auth/user-not-found': 'No account was found for that email. Create an account first.',
    'auth/wrong-password': 'The password is incorrect. Try again or reset it.',
    'auth/email-already-in-use': 'An account already exists with this email. Sign in instead.',
    'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before sign-in finished.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.',
    'auth/unauthorized-domain': 'This website domain is not authorized in Firebase Authentication. Add it in Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed': 'This sign-in provider is not enabled in Firebase Authentication.',
    'auth/network-request-failed': 'A network error interrupted sign-in. Check your connection and try again.'
  };
  return messages[code] || rawMessage || 'Authentication failed. Please try again.';
}
