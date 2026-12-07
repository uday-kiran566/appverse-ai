import test from 'node:test';
import assert from 'node:assert/strict';
import { getFavoritesStorageKey, getCloudFavoritesPath, normalizeFavorites } from '../src/favorites.js';

test('new user receives an empty saved-app list', () => {
  assert.deepEqual(normalizeFavorites(null), []);
  assert.deepEqual(normalizeFavorites(undefined), []);
});

test('saved apps are scoped to each user account', () => {
  const first = getFavoritesStorageKey('appverse:favorites', { uid: 'user-one' });
  const second = getFavoritesStorageKey('appverse:favorites', { uid: 'user-two' });
  assert.notEqual(first, second);
});

test('favorite normalization removes invalid and duplicate IDs', () => {
  assert.deepEqual(normalizeFavorites(['orbit', '', 'orbit', 4, 'pixel']), ['orbit', 'pixel']);
});

test('cloud favorites are stored under a user-specific Firestore path', () => {
  assert.equal(getCloudFavoritesPath('firebase-user-123'), 'users/firebase-user-123/savedApps');
});

test('cloud favorites path rejects an empty user ID', () => {
  assert.throws(() => getCloudFavoritesPath(''), /Firebase user ID/);
});
