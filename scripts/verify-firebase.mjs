import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const clientDir = path.join(projectRoot, 'client');
const envPath = path.join(clientDir, '.env');

function parseEnv(text) {
  const result = {};
  for (const originalLine of text.split(/\r?\n/)) {
    const line = originalLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 0) continue;
    const name = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[name] = value;
  }
  return result;
}

let envText;
try {
  envText = await readFile(envPath, 'utf8');
} catch {
  console.error('FAIL: client/.env was not found. Extract the full ZIP and run this command from the project root.');
  process.exit(1);
}

const values = parseEnv(envText);
const required = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID'
];
const missing = required.filter(name => !values[name]);
if (missing.length) {
  console.error(`FAIL: Missing Firebase values: ${missing.join(', ')}`);
  process.exit(1);
}

const key = values.VITE_FIREBASE_API_KEY;
console.log(`Firebase project: ${values.VITE_FIREBASE_PROJECT_ID}`);
console.log(`Firebase API key: present (length ${key.length}, ending …${key.slice(-4)})`);
console.log(`Firebase Auth domain: ${values.VITE_FIREBASE_AUTH_DOMAIN}`);

const envFiles = (await readdir(clientDir, { withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name.startsWith('.env'))
  .map(entry => entry.name);
console.log(`Client env files: ${envFiles.join(', ')}`);
if (envFiles.length > 1) {
  console.warn('NOTE: Additional .env files exist. Vite mode-specific files can override client/.env. Check .env.local and .env.development.');
}
if (process.env.VITE_FIREBASE_API_KEY && process.env.VITE_FIREBASE_API_KEY !== key) {
  console.warn('WARNING: This terminal has a different VITE_FIREBASE_API_KEY environment variable, which can override client/.env.');
}

const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(key)}`;
try {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  });
  const payload = await response.json().catch(() => ({}));
  const message = String(payload?.error?.message || '');

  if (['MISSING_EMAIL', 'MISSING_PASSWORD', 'INVALID_EMAIL'].some(code => message.includes(code))) {
    console.log(`PASS: Identity Toolkit accepted the API key. Expected incomplete-request response: ${message}`);
    console.log('If the website still fails, inspect duplicate .env files and the key suffix shown in the browser console.');
    process.exit(0);
  }
  if (message.includes('API_KEY_INVALID')) {
    console.error('FAIL: Google Identity Toolkit rejected the API key in client/.env. Re-copy the current Web App config and check the key status/project association.');
    process.exit(2);
  }
  if (message.includes('API_KEY_SERVICE_BLOCKED')) {
    console.error('FAIL: The key was recognized, but Identity Toolkit is blocked by its API restrictions. Allow Identity Toolkit API for this Firebase Browser key.');
    process.exit(3);
  }
  if (message.includes('IDENTITY_TOOLKIT_API_DISABLED') || message.includes('SERVICE_DISABLED')) {
    console.error('FAIL: Identity Toolkit API is not enabled for this Google Cloud project.');
    process.exit(4);
  }
  console.error(`Firebase returned HTTP ${response.status}: ${message || 'No error message was provided.'}`);
  console.error('This diagnostic sends an empty request only; it never creates a user account.');
  process.exit(5);
} catch (error) {
  console.error(`NETWORK ERROR: Could not reach Firebase Identity Toolkit: ${error?.message || 'Unknown network error'}`);
  console.error('Check internet access, DNS, firewall or proxy settings, then run this command again.');
  process.exit(6);
}
