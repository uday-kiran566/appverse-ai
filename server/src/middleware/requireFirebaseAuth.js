'use strict';

const { extractBearerToken } = require('../authTokens');

function createRequireFirebaseAuth({ getFirebaseAuth, getPool, syncIdentity }) {
  if (typeof getFirebaseAuth !== 'function' || typeof getPool !== 'function' || typeof syncIdentity !== 'function') {
    throw new TypeError('createRequireFirebaseAuth requires getFirebaseAuth, getPool, and syncIdentity functions.');
  }

  return async function requireFirebaseAuth(req, res, next) {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required.',
        code: 'AUTH_TOKEN_MISSING',
        message: 'Sign in with your AppVerse account and send its Firebase ID token as Authorization: Bearer <token>.'
      });
    }

    let firebaseAuth;
    try {
      firebaseAuth = getFirebaseAuth();
    } catch (error) {
      const isConfigError = error?.code === 'FIREBASE_ADMIN_NOT_CONFIGURED';
      return res.status(isConfigError ? 503 : 500).json({
        error: isConfigError ? 'Backend authentication is not configured.' : 'Authentication service is unavailable.',
        code: error?.code || 'AUTH_SERVICE_UNAVAILABLE',
        message: isConfigError ? error.message : 'Check the server configuration and logs.'
      });
    }

    let decodedToken;
    try {
      decodedToken = await firebaseAuth.verifyIdToken(token, true);
    } catch {
      return res.status(401).json({
        error: 'Your sign-in session is invalid or expired.',
        code: 'AUTH_TOKEN_INVALID',
        message: 'Sign out and sign in again, then retry the request.'
      });
    }

    const pool = getPool();
    if (!pool) {
      return res.status(503).json({
        error: 'The AppVerse database is not connected.',
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Configure MySQL and apply server/db/schema.sql followed by server/db/migrations/001_identity_rbac.sql.'
      });
    }

    try {
      const user = await syncIdentity(pool, decodedToken);
      if (user.accountStatus === 'suspended') {
        return res.status(403).json({ error: 'This AppVerse account is suspended.', code: 'ACCOUNT_SUSPENDED' });
      }
      req.firebase = decodedToken;
      req.user = user;
      return next();
    } catch (error) {
      if (error?.code === 'IDENTITY_EMAIL_CONFLICT') {
        return res.status(409).json({ error: 'This email is already linked to a different sign-in identity.', code: error.code });
      }
      console.error('[AppVerse identity sync]', error?.message || error);
      return res.status(500).json({ error: 'Could not synchronize your AppVerse profile.', code: 'IDENTITY_SYNC_FAILED' });
    }
  };
}

module.exports = { createRequireFirebaseAuth };
