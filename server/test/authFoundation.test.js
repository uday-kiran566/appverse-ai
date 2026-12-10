'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractBearerToken, normalizeRoles, hasAnyRole } = require('../src/authTokens');
const { createRequireFirebaseAuth } = require('../src/middleware/requireFirebaseAuth');
const { requireRoles } = require('../src/middleware/requireRoles');
const { providerFromFirebaseToken } = require('../src/services/identityService');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('extractBearerToken accepts a valid Bearer header only', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer token-123'), 'token-123');
  assert.equal(extractBearerToken('Basic abc'), null);
  assert.equal(extractBearerToken('Bearer'), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('normalizeRoles deduplicates and rejects unknown roles', () => {
  assert.deepEqual(normalizeRoles(['USER', 'developer', 'unknown', 'user']), ['user', 'developer']);
  assert.deepEqual(normalizeRoles('admin, user'), ['admin', 'user']);
});

test('hasAnyRole checks the authenticated profile roles', () => {
  assert.equal(hasAnyRole({ roles: ['user', 'developer'] }, ['developer']), true);
  assert.equal(hasAnyRole({ roles: ['user'] }, ['admin', 'developer']), false);
});

test('Firebase provider claims are mapped to AppVerse auth provider values', () => {
  assert.equal(providerFromFirebaseToken({ firebase: { sign_in_provider: 'google.com' } }), 'google');
  assert.equal(providerFromFirebaseToken({ firebase: { sign_in_provider: 'password' } }), 'password');
  assert.equal(providerFromFirebaseToken({ firebase: { sign_in_provider: 'custom' } }), 'custom');
  assert.equal(providerFromFirebaseToken({}), 'other');
});

test('auth middleware rejects requests without a bearer token', async () => {
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => { throw new Error('must not be called'); },
    getPool: () => null,
    syncIdentity: async () => null
  });
  const res = responseRecorder();
  await middleware({ headers: {} }, res, () => assert.fail('next should not run'));
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'AUTH_TOKEN_MISSING');
});

test('auth middleware returns setup guidance when Admin credentials are missing', async () => {
  const configError = new Error('Firebase Admin credentials not configured');
  configError.code = 'FIREBASE_ADMIN_NOT_CONFIGURED';
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => { throw configError; },
    getPool: () => null,
    syncIdentity: async () => null
  });
  const res = responseRecorder();
  await middleware({ headers: { authorization: 'Bearer test-token' } }, res, () => assert.fail('next should not run'));
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'FIREBASE_ADMIN_NOT_CONFIGURED');
});

test('auth middleware rejects an invalid Firebase ID token', async () => {
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => ({ verifyIdToken: async () => { throw new Error('invalid token'); } }),
    getPool: () => ({}) ,
    syncIdentity: async () => null
  });
  const res = responseRecorder();
  await middleware({ headers: { authorization: 'Bearer invalid-token' } }, res, () => assert.fail('next should not run'));
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'AUTH_TOKEN_INVALID');
});

test('auth middleware synchronizes a verified identity and continues', async () => {
  const expectedUser = { id: 7, firebaseUid: 'uid-7', email: 'user@example.com', roles: ['user'], accountStatus: 'active' };
  const req = { headers: { authorization: 'Bearer valid-token' } };
  const res = responseRecorder();
  let nextCalled = false;
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => ({ verifyIdToken: async (token, checkRevoked) => {
      assert.equal(token, 'valid-token');
      assert.equal(checkRevoked, true);
      return { uid: 'uid-7', email: 'user@example.com' };
    } }),
    getPool: () => ({ connected: true }),
    syncIdentity: async (_pool, decoded) => {
      assert.equal(decoded.uid, 'uid-7');
      return expectedUser;
    }
  });
  await middleware(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.deepEqual(req.user, expectedUser);
  assert.equal(req.firebase.uid, 'uid-7');
});

test('role guard allows an authorized role and denies an unauthorized role', () => {
  const guard = requireRoles('developer', 'admin');
  const allowedRes = responseRecorder();
  let allowedNext = false;
  guard({ user: { roles: ['user', 'developer'] } }, allowedRes, () => { allowedNext = true; });
  assert.equal(allowedNext, true);

  const deniedRes = responseRecorder();
  guard({ user: { roles: ['user'] } }, deniedRes, () => assert.fail('next should not run'));
  assert.equal(deniedRes.statusCode, 403);
  assert.equal(deniedRes.body.code, 'ROLE_FORBIDDEN');
});

test('auth middleware reports a missing MySQL connection after token verification', async () => {
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => ({ verifyIdToken: async () => ({ uid: 'uid-8', email: 'user@example.com' }) }),
    getPool: () => null,
    syncIdentity: async () => null
  });
  const res = responseRecorder();
  await middleware({ headers: { authorization: 'Bearer valid-token' } }, res, () => assert.fail('next should not run'));
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'DATABASE_NOT_CONFIGURED');
});

test('auth middleware blocks suspended accounts after profile synchronization', async () => {
  const middleware = createRequireFirebaseAuth({
    getFirebaseAuth: () => ({ verifyIdToken: async () => ({ uid: 'uid-9', email: 'suspended@example.com' }) }),
    getPool: () => ({ connected: true }),
    syncIdentity: async () => ({ id: 9, roles: ['user'], accountStatus: 'suspended' })
  });
  const res = responseRecorder();
  await middleware({ headers: { authorization: 'Bearer valid-token' } }, res, () => assert.fail('next should not run'));
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'ACCOUNT_SUSPENDED');
});
