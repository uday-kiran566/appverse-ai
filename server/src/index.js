require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const { catalog, filterCatalog, retrieveCatalog, localChatReply, localListingDraft } = require('./catalog');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(value => value.trim());
app.use(cors({ origin: (origin, callback) => !origin || allowedOrigins.includes(origin) ? callback(null, true) : callback(new Error('Origin is not allowed by AppVerse API CORS policy.')) }));
app.use(express.json({ limit: '1mb' }));



let pool = null;
let databaseReady = false;
let runtimeApps = [...catalog];
let runtimeReviews = [];

function mapDbApp(row) {
  return {
    id: String(row.public_id || row.id), name: row.name,
    developer: row.developer_name || 'Independent developer', category: row.category_name || 'Productivity',
    description: row.description, rating: Number(row.rating || 0), downloads: Number(row.download_count || 0).toLocaleString('en-US'),
    price: row.price_type || 'Free', badge: row.badge || '', icon: row.icon_text || '✦', color: row.icon_color || 'lavender',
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
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal
    });
    if (!response.ok) throw new Error(`Python AI service returned ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timeout); }
}


app.get('/api/health', async (_req, res) => {
  res.json({ status: 'ok', service: 'appverse-api', database: databaseReady ? 'mysql' : 'demo', ai_service: process.env.AI_SERVICE_URL ? 'configured' : 'local-fallback', timestamp: new Date().toISOString() });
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

app.post('/api/apps', async (req, res) => {
  const input = req.body || {};
  const name = String(input.name || '').trim();
  const developer = String(input.developer || '').trim();
  const category = String(input.category || '').trim();
  const description = String(input.description || '').trim();
  const price = String(input.price || 'Free');
  const allowedCategories = ['Productivity', 'Games', 'Design', 'Developer tools', 'Education', 'Finance', 'Music', 'Travel'];
  const allowedPrices = ['Free', 'Freemium', 'Paid', 'Subscription'];
  if (!name || !developer || !allowedCategories.includes(category) || description.length < 20 || !allowedPrices.includes(price)) {
    return res.status(400).json({ error: 'Provide a valid name, developer, category, pricing model and a description of at least 20 characters.' });
  }
  const appRecord = { id: `local-${crypto.randomUUID()}`, name: name.slice(0, 60), developer: developer.slice(0, 60), category, description: description.slice(0, 240), rating: 0, downloads: 'New', price, badge: 'New listing', icon: '✦', color: 'lavender', tags: [category, 'New release'], platform: 'Web' };
  try {
    if (databaseReady) {
      const [categoryRows] = await pool.query('SELECT id FROM categories WHERE name = ? LIMIT 1', [category]);
      let categoryId = categoryRows[0]?.id;
      if (!categoryId) {
        const [inserted] = await pool.query('INSERT INTO categories (name, slug) VALUES (?, ?)', [category, category.toLowerCase().replace(/[^a-z0-9]+/g, '-')]);
        categoryId = inserted.insertId;
      }
      const [developerRows] = await pool.query('SELECT id FROM developers WHERE display_name = ? LIMIT 1', [developer]);
      let developerId = developerRows[0]?.id;
      if (!developerId) {
        const [inserted] = await pool.query('INSERT INTO developers (display_name) VALUES (?)', [developer]);
        developerId = inserted.insertId;
      }
      const publicId = `app-${crypto.randomUUID()}`;
      const [inserted] = await pool.query(
        'INSERT INTO applications (public_id, name, description, category_id, developer_id, price_type, status, icon_text, icon_color, tags, platforms) VALUES (?, ?, ?, ?, ?, ?, \'published\', ?, ?, ?, ?)',
        [publicId, appRecord.name, appRecord.description, categoryId, developerId, price, appRecord.icon, appRecord.color, appRecord.tags.join(','), 'Web']
      );
      appRecord.id = publicId;
      appRecord.databaseId = inserted.insertId;
    }
    runtimeApps = [appRecord, ...runtimeApps.filter(item => item.id !== appRecord.id)];
    res.status(201).json({ app: appRecord });
  } catch (error) {
    console.error('[POST /api/apps]', error.message);
    res.status(500).json({ error: 'Could not publish this listing. Check the database schema and connection.' });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 1000) return res.status(400).json({ error: 'Enter a message between 1 and 1,000 characters.' });
  try {
    const result = await askPythonService('/chat', { message });
    if (result?.reply) return res.json(result);
  } catch (error) { console.warn('[AppVerse] Python AI service unavailable; using local RAG:', error.message); }
  const apps = await getApps().catch(() => runtimeApps);
  return res.json(localChatReply(message, apps));
});

app.post('/api/ai/recommend', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Describe what you need.' });
  const apps = await getApps().catch(() => runtimeApps);
  res.json({ recommendations: retrieveCatalog(message, apps, 5), strategy: 'catalog-retrieval-and-relevance-ranking' });
});

app.post('/api/ai/listing', async (req, res) => {
  const input = req.body || {};
  if (!String(input.name || '').trim() || String(input.idea || '').trim().length < 8) return res.status(400).json({ error: 'Provide an application name and a short product description.' });
  try {
    const result = await askPythonService('/listing', input);
    if (result?.description) return res.json(result);
  } catch (error) { console.warn('[AppVerse] Python listing service unavailable; using local copilot:', error.message); }
  res.json(localListingDraft(input));
});

app.post('/api/apps/:id/reviews', async (req, res) => {
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment || '').trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 5) return res.status(400).json({ error: 'Provide a rating from 1 to 5 and a comment of at least five characters.' });
  try {
    if (databaseReady) {
      const [rows] = await pool.query('SELECT id FROM applications WHERE public_id = ? LIMIT 1', [req.params.id]);
      if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });
      await pool.query('INSERT INTO reviews (application_id, reviewer_name, rating, comment, status) VALUES (?, ?, ?, ?, \'published\')', [rows[0].id, 'AppVerse demo reviewer', rating, comment]);
    } else runtimeReviews.push({ appId: req.params.id, rating, comment });
    res.status(201).json({ ok: true, review: { rating, comment } });
  } catch (error) { res.status(500).json({ error: 'Could not save this review.' }); }
});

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
