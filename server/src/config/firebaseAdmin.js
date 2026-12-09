'use strict';

let cachedAuth = null;
let cachedApp = null;

class FirebaseAdminConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FirebaseAdminConfigError';
    this.code = 'FIREBASE_ADMIN_NOT_CONFIGURED';
  }
}

function isFirebaseAdminConfigured() {
  if (String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()) return true;
  const credentialPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (!credentialPath) return false;
  const fs = require('node:fs');
  const path = require('node:path');
  return fs.existsSync(path.resolve(process.cwd(), credentialPath));
}

function getFirebaseAdminAuth() {
  if (cachedAuth) return cachedAuth;

  const configuredCredentialPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (!String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim() && configuredCredentialPath) {
    const fs = require('node:fs');
    const path = require('node:path');
    const resolvedPath = path.resolve(process.cwd(), configuredCredentialPath);
    if (!fs.existsSync(resolvedPath)) {
      throw new FirebaseAdminConfigError(`Firebase service-account file was not found at ${resolvedPath}. Check GOOGLE_APPLICATION_CREDENTIALS.`);
    }
  }
  if (!isFirebaseAdminConfigured()) {
    throw new FirebaseAdminConfigError(
      'Backend Firebase Admin credentials are not configured. Set GOOGLE_APPLICATION_CREDENTIALS to an existing service-account file or set FIREBASE_SERVICE_ACCOUNT_JSON in server/.env.'
    );
  }

  // Loaded lazily so the local demo API can start before Admin SDK credentials are configured.
  const { getApps, initializeApp, cert, applicationDefault } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const appName = 'appverse-ai-admin';
  const existing = getApps().find((item) => item.name === appName);
  let options;

  const rawServiceAccount = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawServiceAccount) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawServiceAccount);
    } catch {
      throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON. Paste the complete service-account JSON into the server environment, keeping it private.');
    }
    if (serviceAccount.private_key) {
      serviceAccount.private_key = String(serviceAccount.private_key).replace(/\\n/g, '\n');
    }
    const configuredProjectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
    if (configuredProjectId && serviceAccount.project_id && configuredProjectId !== serviceAccount.project_id) {
      throw new FirebaseAdminConfigError('FIREBASE_PROJECT_ID does not match the project_id in the service-account JSON. Use credentials from the same Firebase project.');
    }
    const projectId = configuredProjectId || serviceAccount.project_id;
    if (!projectId || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new FirebaseAdminConfigError('The Firebase service-account JSON is missing project_id, client_email, or private_key.');
    }
    options = { credential: cert(serviceAccount), projectId };
  } else {
    const credentialPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
    if (credentialPath) {
      const path = require('node:path');
      process.env.GOOGLE_APPLICATION_CREDENTIALS = path.resolve(process.cwd(), credentialPath);
    }
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
    if (!projectId) {
      throw new FirebaseAdminConfigError('Set FIREBASE_PROJECT_ID=appverse-ai-4581b in server/.env.');
    }
    options = { credential: applicationDefault(), projectId };
  }

  cachedApp = existing || initializeApp(options, appName);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

module.exports = {
  FirebaseAdminConfigError,
  getFirebaseAdminAuth,
  isFirebaseAdminConfigured
};
