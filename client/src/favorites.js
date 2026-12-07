/** Build a separate browser-storage key for each signed-in AppVerse identity. */
export function getFavoritesStorageKey(baseKey, user) {
  const identity = user?.uid ? String(user.uid) : user?.email ? String(user.email).trim().toLowerCase() : 'guest';
  return `${baseKey}:${identity}`;
}

/** A new account always starts with an empty saved-app list. */
export function normalizeFavorites(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()))];
}

/** Firestore collection path used for one account's private saved-app list. */
export function getCloudFavoritesPath(uid) {
  if (!uid || typeof uid !== 'string') throw new Error('A Firebase user ID is required.');
  return `users/${uid}/savedApps`;
}
