import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..');

test('PWA manifest declares installable Android and maskable PNG icons', async () => {
  const manifest = JSON.parse(await readFile(path.join(clientRoot, 'public/manifest.webmanifest'), 'utf8'));
  const icons = manifest.icons || [];
  assert.ok(icons.some(icon => icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(icons.some(icon => icon.sizes === '512x512' && icon.type === 'image/png'));
  assert.ok(icons.some(icon => icon.purpose === 'maskable'));
  await access(path.join(clientRoot, 'public/icons/appverse-192.png'));
  await access(path.join(clientRoot, 'public/icons/appverse-512.png'));
  await access(path.join(clientRoot, 'public/icons/appverse-512-maskable.png'));
});

test('install button and browser install prompt handling are present', async () => {
  const source = await readFile(path.join(clientRoot, 'src/App.jsx'), 'utf8');
  assert.match(source, /beforeinstallprompt/);
  assert.match(source, /appinstalled/);
  assert.match(source, /InstallAppButton/);
  assert.match(source, /Add to Home Screen/);
});

test('service worker cache version includes the new install icons', async () => {
  const source = await readFile(path.join(clientRoot, 'public/sw.js'), 'utf8');
  assert.match(source, /appverse-ai-v3-5-0/);
  assert.match(source, /appverse-192\.png/);
  assert.match(source, /appverse-512\.png/);
  assert.match(source, /appverse-512-maskable\.png/);
});


test('first visit install offer includes Install App and Not now actions', async () => {
  const source = await readFile(path.join(clientRoot, 'src/App.jsx'), 'utf8');
  assert.match(source, /InstallOfferDialog/);
  assert.match(source, /Install AppVerse AI\?/);
  assert.match(source, />Install App /);
  assert.match(source, />Not now</);
  assert.match(source, /install-offer-dismissed-at/);
});

test('Firebase config file is prefilled for the AppVerse project and remains git-ignored', async () => {
  const env = await readFile(path.join(clientRoot, '.env'), 'utf8');
  assert.match(env, /^VITE_FIREBASE_API_KEY=AIza/m);
  assert.match(env, /^VITE_FIREBASE_AUTH_DOMAIN=appverse-ai-4581b\.firebaseapp\.com$/m);
  assert.match(env, /^VITE_FIREBASE_PROJECT_ID=appverse-ai-4581b$/m);
  const ignore = await readFile(path.resolve(clientRoot, '..', '.gitignore'), 'utf8');
  assert.match(ignore, /client\\?\/\.env/);
});

test('Vite explicitly loads environment variables from the client folder', async () => {
  const viteConfig = await readFile(path.join(clientRoot, 'vite.config.js'), 'utf8');
  assert.match(viteConfig, /envDir:\s*clientDir/);
});
