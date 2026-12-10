import { auth } from './firebaseAuth.js';

/**
 * API fetch helper for authenticated AppVerse endpoints.
 * Firebase ID tokens are verified by the Express Firebase Admin middleware.
 * Do not pass Firebase Admin credentials or other server secrets to the client.
 */
export async function apiFetch(input, options = {}) {
  const headers = new Headers(options.headers || {});
  const currentUser = auth?.currentUser;

  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  return fetch(input, { ...options, headers });
}

export async function getCurrentBackendProfile(apiBase = '') {
  const response = await apiFetch(`${apiBase}/api/v1/auth/me`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || payload.error || 'Could not load the AppVerse profile.');
    error.status = response.status;
    error.code = payload.code;
    throw error;
  }
  return payload.user;
}
