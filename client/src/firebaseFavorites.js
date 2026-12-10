import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc
} from 'firebase/firestore';
import { firebaseApp } from './firebaseAuth.js';

// Firestore is initialized only when Firebase Authentication has been configured.
// The Firestore database itself must also be created in the Firebase Console.
const db = firebaseApp ? getFirestore(firebaseApp) : null;

function savedAppsCollection(uid) {
  if (!db) throw new Error('Firebase is not configured.');
  if (!uid || typeof uid !== 'string') throw new Error('A signed-in Firebase user is required.');
  return collection(db, 'users', uid, 'savedApps');
}

function savedAppDocument(uid, appId) {
  const normalizedId = String(appId || '').trim();
  if (!normalizedId || normalizedId.includes('/')) throw new Error('Invalid application ID.');
  return doc(savedAppsCollection(uid), normalizedId);
}

/** Subscribe to the signed-in user's saved apps. Updates arrive across devices in real time. */
export function subscribeToCloudFavorites(uid, onIds, onError) {
  try {
    return onSnapshot(
      savedAppsCollection(uid),
      (snapshot) => onIds(snapshot.docs.map((item) => item.id)),
      (error) => onError?.(error)
    );
  } catch (error) {
    onError?.(error);
    return () => {};
  }
}

/** Save or remove one app in the signed-in user's private Firestore collection. */
export async function setCloudFavorite(uid, appId, shouldSave) {
  const reference = savedAppDocument(uid, appId);
  if (shouldSave) {
    await setDoc(reference, { appId: String(appId), savedAt: serverTimestamp() });
  } else {
    await deleteDoc(reference);
  }
}

export function getFavoritesSyncError(error) {
  const code = error?.code || '';
  if (code === 'permission-denied' || code === 'firestore/permission-denied') {
    return 'Cloud sync is blocked by Firestore rules. Publish the rules in firestore.rules, then refresh AppVerse AI.';
  }
  if (code === 'unavailable' || code === 'failed-precondition') {
    return 'Cloud sync is not ready yet. Create the Firestore database in Firebase Console, then refresh AppVerse AI.';
  }
  return 'Cloud sync is unavailable. Your saved apps are still kept on this device.';
}
