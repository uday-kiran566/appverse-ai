'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationPath = path.resolve(__dirname, '../db/migrations/001_identity_rbac.sql');
const migration = fs.readFileSync(migrationPath, 'utf8');

test('Phase 1 migration creates the normalized USER/DEVELOPER/ADMIN roles', () => {
  assert.match(migration, /CREATE TABLE roles/i);
  assert.match(migration, /CREATE TABLE user_roles/i);
  for (const role of ['user', 'developer', 'admin']) assert.match(migration, new RegExp(`\\('${role}'`, 'i'));
});

test('Phase 1 migration links Firebase identities and supports developer approval', () => {
  assert.match(migration, /firebase_uid VARCHAR\(128\)/i);
  assert.match(migration, /CREATE TABLE developer_access_requests/i);
  assert.match(migration, /uq_one_pending_dev_request/i);
  assert.match(migration, /reviewed_by/i);
});

test('service-account secret files are ignored by Git', () => {
  const ignore = fs.readFileSync(path.resolve(__dirname, '../../.gitignore'), 'utf8');
  assert.match(ignore, /server\/secrets\//);
  assert.match(ignore, /serviceAccountKey/);
});
