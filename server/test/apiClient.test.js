'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '../../client/src/apiClient.js'), 'utf8');

test('authenticated frontend API helper attaches Firebase ID tokens as Bearer tokens', () => {
  assert.match(source, /currentUser\.getIdToken\(\)/);
  assert.match(source, /Authorization/);
  assert.match(source, /Bearer \$\{idToken\}/);
});

test('backend profile helper surfaces protected API errors without hiding status codes', () => {
  assert.match(source, /api\/v1\/auth\/me/);
  assert.match(source, /error\.status = response\.status/);
  assert.match(source, /error\.code = payload\.code/);
});
