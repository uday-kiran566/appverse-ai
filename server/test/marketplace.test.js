'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateApp, forecastLinear, appDto } = require('../src/marketplaceUtils');

const validApp = {
  name: 'Orbit Quest',
  description: 'Explore colorful worlds and solve clever space puzzles in short adventures.',
  category: 'Games',
  price: 'Free',
  packageUrl: 'https://downloads.example.com/orbit-quest.apk',
  websiteUrl: 'https://example.com/orbit-quest'
};

test('marketplace accepts a valid HTTPS app listing', () => {
  const result = validateApp(validApp);
  assert.equal(result.valid, true);
  assert.equal(result.value.name, 'Orbit Quest');
});

test('marketplace rejects paid listings without a positive price', () => {
  const result = validateApp({ ...validApp, price: 'Paid', priceAmount: 0 });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('greater than zero')));
});

test('marketplace rejects insecure package URLs', () => {
  const result = validateApp({ ...validApp, packageUrl: 'http://downloads.example.com/app.apk' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('Package URL must use HTTPS')));
});

test('marketplace validates optional SHA-256 package checksums', () => {
  const result = validateApp({ ...validApp, checksumSha256: 'abc' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('64 hexadecimal')));
});

test('six-month forecast has six non-negative monthly values', () => {
  const result = forecastLinear([
    { month: '2026-06', downloads: 10 },
    { month: '2026-07', downloads: 15 },
    { month: '2026-08', downloads: 20 },
    { month: '2026-09', downloads: 25 }
  ]);
  assert.equal(result.length, 6);
  assert.ok(result.every((item) => item.predictedDownloads >= 0));
  assert.ok(result.every((item) => item.method === 'linear-trend-baseline'));
});

test('forecast gracefully handles empty download history', () => {
  assert.deepEqual(forecastLinear([]), []);
});

test('application DTO normalizes database data for the marketplace UI', () => {
  const result = appDto({
    public_id: 'orbit-quest', name: 'Orbit Quest', developer_id: 3,
    developer_name: 'Nova Arcade', category_name: 'Games', description: 'Puzzle game',
    average_rating: '4.80', review_count: 12, download_count: 2000,
    price_type: 'Free', tags: 'Adventure,Puzzle', platforms: 'Android'
  });
  assert.equal(result.id, 'orbit-quest');
  assert.equal(result.rating, 4.8);
  assert.deepEqual(result.tags, ['Adventure', 'Puzzle']);
});

// APPVERSE_INSTALL_UPDATE_ROUTE_TESTS
const express = require('express');
const { createMarketplaceRouter } = require('../src/routes/marketplaceRoutes');

async function startMarketplaceTestServer(pool) {
  const app = express();
  app.use(express.json());

  const router = createMarketplaceRouter({
    requireFirebaseAuth: (req, res, next) => {
      req.user = { id: 7, roles: ['user'] };
      next();
    },
    getPool: () => pool,
    askAI: async () => 'Test response'
  });

  app.use('/marketplace', router);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/marketplace`
  };
}

async function closeMarketplaceTestServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

const approvedRelease = {
  application_id: 10,
  version_id: 20,
  version_name: '1.0.0',
  package_url: 'https://downloads.example.com/app.apk',
  installed_version_code: null
};

test('confirm-install accepts a matching marketplace download', async (t) => {
  let insertCalled = false;

  const pool = {
    execute: async (sql) => {
      if (sql.includes('SELECT')) return [[approvedRelease]];
      if (sql.includes('INSERT INTO user_installed_apps')) {
        insertCalled = true;
        return [{ affectedRows: 1 }];
      }
      throw new Error('Unexpected SQL');
    }
  };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/confirm-install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 1 })
  });

  assert.equal(response.status, 201);
  assert.equal(insertCalled, true);
});

test('confirm-install rejects when no matching download exists', async (t) => {
  let insertCalled = false;

  const pool = {
    execute: async (sql) => {
      if (sql.includes('SELECT')) return [[]];
      insertCalled = true;
      return [{}];
    }
  };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/confirm-install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 1 })
  });

  assert.equal(response.status, 409);
  assert.equal(insertCalled, false);
});

test('confirm-install prevents an older or already-installed version', async (t) => {
  let insertCalled = false;

  const pool = {
    execute: async (sql) => {
      if (sql.includes('SELECT')) {
        return [[{ ...approvedRelease, installed_version_code: 2 }]];
      }
      insertCalled = true;
      return [{}];
    }
  };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/confirm-install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 1 })
  });

  assert.equal(response.status, 409);
  assert.equal(insertCalled, false);
});

test('confirm-install rejects an invalid version code', async (t) => {
  let databaseCalled = false;

  const pool = {
    execute: async () => {
      databaseCalled = true;
      return [[]];
    }
  };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/confirm-install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 0 })
  });

  assert.equal(response.status, 400);
  assert.equal(databaseCalled, false);
});

test('update/complete accepts a matching update download and commits', async (t) => {
  let committed = false;
  let updated = false;
  let released = false;

  const connection = {
    beginTransaction: async () => {},
    execute: async (sql) => {
      if (sql.includes('SELECT')) {
        return [[{
          application_id: 10,
          version_id: 30,
          version_name: '2.0.0',
          package_url: 'https://downloads.example.com/app-v2.apk'
        }]];
      }
      if (sql.includes('UPDATE user_installed_apps')) {
        updated = true;
        return [{ affectedRows: 1 }];
      }
      throw new Error('Unexpected SQL');
    },
    commit: async () => { committed = true; },
    rollback: async () => {},
    release: () => { released = true; }
  };

  const pool = { getConnection: async () => connection };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/update/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 2 })
  });

  assert.equal(response.status, 200);
  assert.equal(updated, true);
  assert.equal(committed, true);
  assert.equal(released, true);
});

test('update/complete rejects when no matching update download exists', async (t) => {
  let committed = false;
  let rolledBack = false;
  let updated = false;

  const connection = {
    beginTransaction: async () => {},
    execute: async (sql) => {
      if (sql.includes('SELECT')) return [[]];
      updated = true;
      return [{}];
    },
    commit: async () => { committed = true; },
    rollback: async () => { rolledBack = true; },
    release: () => {}
  };

  const pool = { getConnection: async () => connection };

  const { server, url } = await startMarketplaceTestServer(pool);
  t.after(() => closeMarketplaceTestServer(server));

  const response = await fetch(`${url}/apps/orbit-quest/update/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ versionCode: 2 })
  });

  assert.equal(response.status, 409);
  assert.equal(rolledBack, true);
  assert.equal(committed, false);
  assert.equal(updated, false);
});
