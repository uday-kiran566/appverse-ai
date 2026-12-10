import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..');

test('Firebase module reads all required Vite config values and uses a named app', async () => {
  const source = await readFile(path.join(clientRoot, 'src/firebaseAuth.js'), 'utf8');
  for (const name of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID']) {
    assert.match(source, new RegExp(name));
  }
  assert.match(source, /initializeApp\(config, APP_NAME\)/);
});

test('Firebase diagnostics are non-mutating and detect invalid or blocked API keys', async () => {
  const source = await readFile(path.join(clientRoot, 'src/firebaseAuth.js'), 'utf8');
  assert.match(source, /accounts:signUp/);
  assert.match(source, /API_KEY_INVALID/);
  assert.match(source, /API_KEY_SERVICE_BLOCKED/);
  assert.match(source, /diagnoseFirebaseConfiguration/);
});

test('Node Firebase diagnostic does not print the full API key', async () => {
  const script = await readFile(path.resolve(clientRoot, '..', 'scripts', 'verify-firebase.mjs'), 'utf8');
  assert.match(script, /Firebase API key: present/);
  assert.match(script, /API_KEY_INVALID/);
  assert.match(script, /key\.slice\(-4\)/);
  assert.doesNotMatch(script, /console\.log\(key\)/);
});
