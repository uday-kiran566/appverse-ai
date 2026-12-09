const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const { catalog, filterCatalog, retrieveCatalog, localChatReply, localListingDraft } = require('./catalog');
const { getFirebaseAdminAuth, isFirebaseAdminConfigured } = require('./config/firebaseAdmin');
const { createRequireFirebaseAuth } = require('./middleware/requireFirebaseAuth');
const { createIdentityRouter } = require('./routes/identityRoutes');
const { syncFirebaseIdentity } = require('./services/identityService');
const { createMarketplaceRouter } = require('./routes/marketplaceRoutes');

const app = express();
app.disable('x-powered-by');
const PORT = Number(process.env.PORT || 5000);
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(value => value.trim());
app.use(cors({ origin: (origin, callback) => !origin || allowedOrigins.includes(origin) ? callback(null, true) : callback(new Error('Origin is not allowed by AppVerse API CORS policy.')) }));
app.use(express.json({ limit: '1mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  next();
});



let pool = null;
let databaseReady = false;
let runtimeApps = [...catalog];
let runtimeReviews = [];

const requireFirebaseAuth = createRequireFirebaseAuth({
  getFirebaseAuth: getFirebaseAdminAuth,
  getPool: () => pool,
  syncIdentity: syncFirebaseIdentity
});

// Protected identity, role and admin/developer foundation APIs.
app.use('/api/v1', createIdentityRouter({ requireFirebaseAuth, getPool: () => pool }));
app.use('/api/v1', createMarketplaceRouter({ requireFirebaseAuth, getPool: () => pool, askAI: askPythonService }));

function mapDbApp(row) {
  return {
    id: String(row.public_id || row.id), name: row.name,
    developer: row.developer_name || 'Independent developer', category: row.category_name || 'Productivity',
    description: row.description, rating: Number(row.rating || 0), downloads: Number(row.download_count || 0).toLocaleString('en-US'),
    price: row.price_type || 'Free', badge: row.badge || '', icon: row.icon_text || 'âœ¦', color: row.icon_color || 'lavender',
    tags: row.tags ? String(row.tags).split(',').filter(Boolean) : [], platform: row.platforms || 'Web'
  };
}

async function connectDatabase() {
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_DATABASE || !process.env.MYSQL_USER) {
    console.log('[AppVerse] MySQL not configured. Starting with the built-in demo catalog.');
    return;
  }
  try {
    const candidate = mysql.createPool({
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 8,
      queueLimit: 0,
      decimalNumbers: true,
      enableKeepAlive: true
    });
    await candidate.query('SELECT 1');
    pool = candidate;
    databaseReady = true;
    console.log(`[AppVerse] Connected to MySQL database: ${process.env.MYSQL_DATABASE}`);
  } catch (error) {
    console.warn(`[AppVerse] MySQL unavailable; demo catalog remains active. ${error.message}`);
  }
}

async function getApps() {
  if (!databaseReady) return runtimeApps;
  const [rows] = await pool.query(`
    SELECT a.id, a.public_id, a.name, a.description, a.price_type, a.download_count,
           a.badge, a.icon_text, a.icon_color, a.tags, a.platforms,
           c.name AS category_name, d.display_name AS developer_name,
           COALESCE(AVG(r.rating), a.rating, 0) AS rating
    FROM applications a
    LEFT JOIN categories c ON c.id = a.category_id
    LEFT JOIN developers d ON d.id = a.developer_id
    LEFT JOIN reviews r ON r.application_id = a.id AND r.status = 'published'
    WHERE a.status = 'published'
    GROUP BY a.id, a.public_id, a.name, a.description, a.price_type, a.download_count,
             a.badge, a.icon_text, a.icon_color, a.tags, a.platforms, c.name, d.display_name, a.rating
    ORDER BY a.created_at DESC
  `);
  return rows.map(mapDbApp);
}

async function askPythonService(path, body) {
  const base = process.env.AI_SERVICE_URL;
  if (!base) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 50000);
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Python AI service returned ${response.status}: ${detail.slice(0, 300)}`);
    }
    return await response.json();
  } finally { clearTimeout(timeout); }
}

// Small in-memory throttle for public AI endpoints. Use a shared store (e.g. Redis)
// when running multiple API instances; this guard keeps a single instance from abuse.
const aiRateBuckets = new Map();
let aiRateCleanupCounter = 0;
const AI_RATE_BUCKET_MAX = 10_000;

function limitAiRequests(maxRequests = 20, windowMs = 60_000) {
  return (req, res, next) => {
    const now = Date.now();
    const key = String(req.ip || req.socket.remoteAddress || 'unknown');

    // Periodically remove expired entries so old IPs do not accumulate indefinitely.
    aiRateCleanupCounter += 1;
    if (aiRateCleanupCounter % 100 === 0) {
      for (const [bucketKey, bucket] of aiRateBuckets) {
        if (bucket.resetAt <= now) aiRateBuckets.delete(bucketKey);
      }
    }

    const current = aiRateBuckets.get(key);
    if (!current || current.resetAt <= now) {
      // Keep memory bounded if many unique IPs reach this instance.
      if (aiRateBuckets.size >= AI_RATE_BUCKET_MAX) {
        const oldestKey = aiRateBuckets.keys().next().value;
        if (oldestKey !== undefined) aiRateBuckets.delete(oldestKey);
      }

      aiRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= maxRequests) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((current.resetAt - now) / 1000))));
      return res.status(429).json({ error: 'AI request limit reached for this minute. Please try again shortly.', code: 'AI_RATE_LIMITED' });
    }

    current.count += 1;
    return next();
  };
}

app.get('/api/health', async (_req, res) => {
  res.json({ status: 'ok', service: 'appverse-api', database: databaseReady ? 'mysql' : 'demo', identity: isFirebaseAdminConfigured() ? 'configured' : 'admin-credentials-required', ai_service: process.env.AI_SERVICE_URL ? 'configured' : 'local-fallback', timestamp: new Date().toISOString() });
});

app.get('/api/apps', async (req, res) => {
  try {
    const all = await getApps();
    const apps = filterCatalog(all, req.query.q, req.query.category);
    res.json({ count: apps.length, apps });
  } catch (error) {
    console.error('[GET /api/apps]', error.message);
    res.status(500).json({ error: 'Could not load applications.' });
  }
});

app.get('/api/apps/:id', async (req, res) => {
  try {
    const apps = await getApps();
    const found = apps.find(item => item.id === req.params.id);
    if (!found) return res.status(404).json({ error: 'Application not found.' });
    res.json({ app: found });
  } catch (error) { res.status(500).json({ error: 'Could not load this application.' }); }
});

app.post('/api/apps', (_req, res) => res.status(410).json({ error: 'Public publishing is disabled. Sign in with a Developer account and use POST /api/v1/apps.', code: 'USE_AUTHENTICATED_PUBLISHING' }));

app.post('/api/ai/chat', limitAiRequests(20), async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 1000) return res.status(400).json({ error: 'Enter a message between 1 and 1,000 characters.' });
  try {
    const appsForContext = await getApps().catch(() => runtimeApps);
    let knowledgeDocuments = [];
    if (databaseReady) {
      try {
        const [documents] = await pool.query('SELECT id, source_ref, chunk_text, metadata FROM rag_documents ORDER BY indexed_at DESC LIMIT 100');
        knowledgeDocuments = documents.map((document) => {
          let metadata = {}; try { metadata = typeof document.metadata === 'string' ? JSON.parse(document.metadata) : (document.metadata || {}); } catch {}
          return { id: String(document.id), title: String(metadata.title || document.source_ref || 'AppVerse knowledge'), text: document.chunk_text };
        });
      } catch (error) { console.warn('[AppVerse RAG] MySQL knowledge retrieval unavailable:', error.message); }
    }
    const result = await askPythonService('/chat', { message, history: Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [], apps: appsForContext, documents: knowledgeDocuments });
    if (result?.reply) return res.json(result);
  } catch (error) { console.warn('[AppVerse] Python AI service unavailable; using local RAG:', error.message); }
  const apps = await getApps().catch(() => runtimeApps);
  return res.json(localChatReply(message, apps));
});

app.post('/api/ai/recommend', limitAiRequests(30), async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 1000) {
    return res.status(400).json({ error: 'Describe what you need in 1 to 1,000 characters.' });
  }
  const apps = await getApps().catch(() => runtimeApps);
  res.json({ recommendations: retrieveCatalog(message, apps, 5), strategy: 'catalog-retrieval-and-relevance-ranking' });
});

app.post('/api/ai/listing', limitAiRequests(12), async (req, res) => {
  const input = req.body || {};
  if (!String(input.name || '').trim() || String(input.idea || '').trim().length < 8) return res.status(400).json({ error: 'Provide an application name and a short product description.' });
  try {
    const result = await askPythonService('/listing', input);
    if (result?.description) return res.json(result);
  } catch (error) { console.warn('[AppVerse] Python listing service unavailable; using local copilot:', error.message); }
  res.json(localListingDraft(input));
});

app.post('/api/apps/:id/reviews', (_req, res) => res.status(410).json({ error: 'Sign in to review an app. Use POST /api/v1/apps/:appId/reviews.', code: 'AUTHENTICATION_REQUIRED' }));

app.use((error, _req, res, _next) => {
  console.error('[AppVerse API error]', error.message);
  res.status(500).json({ error: 'Unexpected API error.' });
});

if (require.main === module) {
  connectDatabase().finally(() => {
    app.listen(PORT, () => console.log(`[AppVerse] API running at http://localhost:${PORT}`));
  });
}

module.exports = { app, catalog, retrieveCatalog, localChatReply, localListingDraft, filterCatalog };

