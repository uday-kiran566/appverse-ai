'use strict';

const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { requireRoles } = require('../middleware/requireRoles');
const APP_STATUSES = ['draft', 'in_review', 'published', 'rejected', 'archived'];

const { CATEGORIES, PRICES, appDto, isHttpsUrl, validateApp, recalculateRating, forecastLinear } = require('../marketplaceUtils');

function createMarketplaceRouter({ requireFirebaseAuth, getPool, askAI }) {
  const router = express.Router();
  const requireDeveloper = requireRoles('developer', 'admin');
  const requireAdmin = requireRoles('admin');
  const requireUser = requireFirebaseAuth;
  const poolOf = () => {
    const pool = getPool();
    if (!pool) {
      const error = new Error('MySQL is not connected. Configure the database and apply the schema migrations.');
      error.code = 'DATABASE_NOT_CONFIGURED';
      throw error;
    }
    return pool;
  };
  const handleError = (res, error, fallback = 'The request could not be completed.') => {
    if (error.code === 'DATABASE_NOT_CONFIGURED') return res.status(503).json({ error: error.message, code: error.code });
    console.error('[AppVerse marketplace]', error.message || error);
    return res.status(500).json({ error: fallback, code: 'INTERNAL_ERROR' });
  };
  const findApp = async (pool, publicId) => {
    const [rows] = await pool.execute(
      `SELECT a.*, c.name AS category_name, d.display_name AS developer_name,
              COALESCE((SELECT AVG(r.rating) FROM reviews r WHERE r.application_id = a.id AND r.status = 'published'), a.rating, 0) AS average_rating,
              (SELECT COUNT(*) FROM reviews rc WHERE rc.application_id = a.id AND rc.status = 'published') AS review_count,
              (SELECT av.version_name FROM app_versions av WHERE av.application_id = a.id AND av.status = 'approved' ORDER BY av.version_code DESC LIMIT 1) AS latest_version,
              (SELECT av.package_url FROM app_versions av WHERE av.application_id = a.id AND av.status = 'approved' ORDER BY av.version_code DESC LIMIT 1) AS latest_package_url
       FROM applications a JOIN categories c ON c.id = a.category_id JOIN developers d ON d.id = a.developer_id
       WHERE a.public_id = ? LIMIT 1`, [publicId]
    );
    return rows[0] || null;
  };
  const findOwnedApp = async (pool, publicId, user) => {
    const [rows] = await pool.execute(
      `SELECT a.* FROM applications a JOIN developers d ON d.id = a.developer_id WHERE a.public_id = ? AND (d.user_id = ? OR ? = 1) LIMIT 1`,
      [publicId, user.id, user.roles.includes('admin') ? 1 : 0]
    );
    return rows[0] || null;
  };


// Secure APK upload: developer-owned apps only; public GitHub Release asset.
const packageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 }
});

router.post('/apps/:appId/package-upload', requireUser, requireDeveloper, packageUpload.single('file'), async (req, res) => {
  try {
    const token = process.env.GITHUB_TOKEN;
    const repository = process.env.GITHUB_REPOSITORY || 'uday-kiran566/appverse-ai';
    if (!token) return res.status(503).json({ error: 'GitHub package hosting is not configured.' });
    if (!req.file || !/\.apk$/i.test(req.file.originalname)) {
      return res.status(400).json({ error: 'Select a valid .apk file.' });
    }

    const versionName = String(req.body?.versionName || '').trim();
    const versionCode = Number(req.body?.versionCode);
    if (!/^\d+(\.\d+){0,3}$/.test(versionName) || !Number.isSafeInteger(versionCode) || versionCode < 1) {
      return res.status(400).json({ error: 'Provide a valid version name and positive version code.' });
    }

    const pool = poolOf();
    const app = await findOwnedApp(pool, req.params.appId, req.user);
    if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    const api = `https://api.github.com/repos/${repository}`;
    const tag = `appverse-${app.public_id}-v${versionCode}`;
    const releaseResponse = await fetch(`${api}/releases`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tag,
        name: `${app.name} ${versionName}`,
        body: `AppVerse package release for ${app.name}, version ${versionName} (code ${versionCode}).`
      })
    });
    const release = await releaseResponse.json().catch(() => ({}));
    if (!releaseResponse.ok) {
      return res.status(502).json({
        error: release.message || 'GitHub could not create the package release.',
        code: 'GITHUB_RELEASE_FAILED'
      });
    }

    const checksumSha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const fileName = `${String(app.public_id).replace(/[^a-zA-Z0-9_-]/g, '-')}-v${versionCode}.apk`;
    const uploadUrl = release.upload_url.split('{')[0] + `?name=${encodeURIComponent(fileName)}`;
    const assetResponse = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': String(req.file.size)
      },
      body: req.file.buffer
    });
    const asset = await assetResponse.json().catch(() => ({}));
    if (!assetResponse.ok) {
      return res.status(502).json({
        error: asset.message || 'GitHub could not upload the APK asset.',
        code: 'GITHUB_ASSET_UPLOAD_FAILED'
      });
    }

    return res.status(201).json({
      message: 'APK uploaded to GitHub Releases.',
      packageUrl: asset.browser_download_url,
      checksumSha256,
      fileSize: req.file.size,
      releaseUrl: release.html_url,
      versionName,
      versionCode
    });
  } catch (error) {
    console.error('[AppVerse package upload]', error.message || error);
    return res.status(500).json({ error: 'Could not upload the APK package.' });
  }
});
  // Public marketplace catalogue, details and versions.
  router.get('/apps', async (req, res) => {
    try {
      const pool = poolOf();
      const query = String(req.query.q || '').trim();
      const category = String(req.query.category || '').trim();
      const sort = String(req.query.sort || 'featured');
      const params = [];
      let where = "a.status = 'published'";
      if (query) { where += ' AND (a.name LIKE ? OR a.description LIKE ? OR a.tags LIKE ? OR d.display_name LIKE ?)'; params.push(`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`); }
      if (category && category !== 'All apps') { where += ' AND c.name = ?'; params.push(category); }
      const order = sort === 'rating' ? 'rating DESC, a.created_at DESC' : sort === 'downloads' ? 'a.download_count DESC' : sort === 'name' ? 'a.name ASC' : 'a.created_at DESC';
      const [rows] = await pool.execute(
        `SELECT a.*, c.name AS category_name, d.display_name AS developer_name,
                COALESCE((SELECT AVG(r.rating) FROM reviews r WHERE r.application_id=a.id AND r.status='published'), a.rating, 0) AS rating,
                (SELECT COUNT(*) FROM reviews r2 WHERE r2.application_id=a.id AND r2.status='published') AS review_count,
                (SELECT av.version_name FROM app_versions av WHERE av.application_id=a.id AND av.status='approved' ORDER BY av.version_code DESC LIMIT 1) AS latest_version,
                (SELECT av.package_url FROM app_versions av WHERE av.application_id=a.id AND av.status='approved' ORDER BY av.version_code DESC LIMIT 1) AS latest_package_url
         FROM applications a JOIN categories c ON c.id=a.category_id JOIN developers d ON d.id=a.developer_id
         WHERE ${where} ORDER BY ${order} LIMIT 100`, params
      );
      return res.json({ count: rows.length, apps: rows.map(appDto), source: 'mysql' });
    } catch (error) { return handleError(res, error, 'Could not load marketplace applications.'); }
  });

  router.get('/apps/:appId', async (req, res) => {
    try {
      const row = await findApp(poolOf(), req.params.appId);
      if (!row || row.status !== 'published') return res.status(404).json({ error: 'Application not found.' });
      return res.json({ app: appDto(row) });
    } catch (error) { return handleError(res, error, 'Could not load application details.'); }
  });

  router.get('/apps/:appId/versions', async (req, res) => {
    try {
      const pool = poolOf();
      const app = await findApp(pool, req.params.appId);
      if (!app || app.status !== 'published') return res.status(404).json({ error: 'Application not found.' });
      const [rows] = await pool.execute(`SELECT version_name, version_code, release_notes, checksum_sha256, status, released_at, created_at FROM app_versions WHERE application_id = ? AND status = 'approved' ORDER BY version_code DESC`, [app.id]);
      return res.json({ versions: rows });
    } catch (error) { return handleError(res, error, 'Could not load version history.'); }
  });

  router.get('/apps/:appId/reviews', async (req, res) => {
    try {
      const pool = poolOf();
      const app = await findApp(pool, req.params.appId);
      if (!app || app.status !== 'published') return res.status(404).json({ error: 'Application not found.' });
      const [rows] = await pool.execute(`SELECT id, reviewer_name, rating, comment, sentiment_label, sentiment_score, created_at FROM reviews WHERE application_id = ? AND status = 'published' ORDER BY created_at DESC LIMIT 100`, [app.id]);
      return res.json({ reviews: rows, averageRating: Number(app.rating || 0), reviewCount: rows.length });
    } catch (error) { return handleError(res, error, 'Could not load reviews.'); }
  });

  router.get('/apps/:appId/assets', async (req, res) => {
    try {
      const pool = poolOf();
      const app = await findApp(pool, req.params.appId);
      if (!app || app.status !== 'published') return res.status(404).json({ error: 'Application not found.' });
      const [assets] = await pool.execute(
        `SELECT id, asset_type, asset_url, alt_text, sort_order, created_at
         FROM app_assets WHERE application_id = ? AND asset_type IN ('icon','screenshot','banner')
         ORDER BY FIELD(asset_type, 'icon','banner','screenshot'), sort_order ASC, id ASC`, [app.id]
      );
      return res.json({ assets });
    } catch (error) { return handleError(res, error, 'Could not load application media.'); }
  });

  router.post('/apps/:appId/assets', requireUser, requireDeveloper, async (req, res) => {
    const type = String(req.body?.assetType || 'screenshot');
    const assetUrl = String(req.body?.assetUrl || '').trim();
    const altText = String(req.body?.altText || '').trim().slice(0, 255);
    const sortOrder = Number(req.body?.sortOrder || 0);
    if (!['icon','screenshot','banner'].includes(type) || !isHttpsUrl(assetUrl) || !Number.isSafeInteger(sortOrder) || sortOrder < 0) {
      return res.status(400).json({ error: 'Provide an icon, screenshot or banner with a valid HTTPS URL and non-negative sort order.' });
    }
    try {
      const pool = poolOf(); const app = await findOwnedApp(pool, req.params.appId, req.user);
      if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });
      const [result] = await pool.execute(
        'INSERT INTO app_assets (application_id, asset_type, asset_url, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)',
        [app.id, type, assetUrl, altText || null, sortOrder]
      );
      await pool.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, 'application.asset_added', 'application', app.public_id]);
      return res.status(201).json({ assetId: result.insertId, message: 'Application media URL added. It will be visible on the public listing after the app is published.' });
    } catch (error) { return handleError(res, error, 'Could not add application media.'); }
  });

  router.delete('/apps/:appId/assets/:assetId', requireUser, requireDeveloper, async (req, res) => {
    const assetId = Number.parseInt(req.params.assetId, 10);
    if (!Number.isSafeInteger(assetId) || assetId < 1) return res.status(400).json({ error: 'Invalid media ID.' });
    try {
      const pool = poolOf(); const app = await findOwnedApp(pool, req.params.appId, req.user);
      if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });
      const [result] = await pool.execute('DELETE FROM app_assets WHERE id = ? AND application_id = ?', [assetId, app.id]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Application media not found.' });
      return res.json({ message: 'Application media removed.' });
    } catch (error) { return handleError(res, error, 'Could not remove application media.'); }
  });

  router.post('/apps', requireUser, requireDeveloper, async (req, res) => {
    const validation = validateApp(req.body || {});
    if (!validation.valid) return res.status(400).json({ error: 'Application details need attention.', details: validation.errors });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [devRows] = await connection.execute('SELECT id FROM developers WHERE user_id = ? LIMIT 1', [req.user.id]);
      if (!devRows[0]) throw new Error('Developer profile not found. Request developer access and wait for admin approval.');
      const developerId = devRows[0].id;
      const [catRows] = await connection.execute('SELECT id FROM categories WHERE name = ? LIMIT 1', [validation.value.category]);
      if (!catRows[0]) throw new Error('Selected category is not seeded. Run the current schema.sql.');
      const publicId = `app-${crypto.randomUUID()}`;
      const [inserted] = await connection.execute(
        `INSERT INTO applications (public_id, developer_id, category_id, name, description, tagline, price_type, price_amount, currency, status, icon_text, icon_color, tags, platforms, website_url, privacy_policy_url, support_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_review', ?, ?, ?, ?, ?, ?, ?)`,
        [publicId, developerId, catRows[0].id, validation.value.name, validation.value.description, String(req.body.tagline || '').slice(0,180), validation.value.price, validation.value.priceAmount, String(req.body.currency || 'INR').slice(0,3), String(req.body.icon || 'âœ¦').slice(0,20), String(req.body.color || 'lavender').slice(0,30), Array.isArray(req.body.tags) ? req.body.tags.join(',').slice(0,500) : validation.value.category, String(req.body.platforms || 'Android').slice(0,180), req.body.websiteUrl || null, req.body.privacyPolicyUrl || null, req.body.supportUrl || null]
      );
      const versionName = String(req.body.versionName || '1.0.0').trim();
      const versionCode = Number(req.body.versionCode || 1);
      if (!/^\d+(\.\d+){0,3}$/.test(versionName) || !Number.isSafeInteger(versionCode) || versionCode < 1) throw new Error('Provide a valid initial version name and positive version code.');
      await connection.execute(
        `INSERT INTO app_versions (application_id, version_name, version_code, release_notes, package_url, checksum_sha256, status, release_channel, mandatory_update)
         VALUES (?, ?, ?, ?, ?, ?, 'in_review', ?, 0)`,
        [inserted.insertId, versionName, versionCode, String(req.body.releaseNotes || 'Initial release').slice(0,4000), req.body.packageUrl || null, req.body.checksumSha256 || null, String(req.body.releaseChannel || 'stable') === 'beta' ? 'beta' : 'stable']
      );
      await connection.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, 'application.submitted', 'application', publicId]);
      await connection.commit();
      return res.status(201).json({ message: 'Application submitted for admin review.', applicationId: publicId, status: 'in_review' });
    } catch (error) {
      if (connection) await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'This version code already exists for the application.' });
      return handleError(res, error, error.message || 'Could not submit application.');
    } finally { connection?.release(); }
  });

  router.patch('/apps/:appId', requireUser, requireDeveloper, async (req, res) => {
    const validation = validateApp(req.body || {});
    if (!validation.valid) return res.status(400).json({ error: 'Application details need attention.', details: validation.errors });
    try {
      const pool = poolOf(); const app = await findOwnedApp(pool, req.params.appId, req.user);
      if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });
      await pool.execute(
        `UPDATE applications SET name=?, description=?, tagline=?, price_type=?, price_amount=?, currency=?, website_url=?, privacy_policy_url=?, support_url=? WHERE id=?`,
        [validation.value.name, validation.value.description, String(req.body.tagline || '').slice(0,180), validation.value.price, validation.value.priceAmount, String(req.body.currency || 'INR').slice(0,3), req.body.websiteUrl || null, req.body.privacyPolicyUrl || null, req.body.supportUrl || null, app.id]
      );
      await pool.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, 'application.updated', 'application', app.public_id]);
      return res.json({ message: 'Application details updated.' });
    } catch (error) { return handleError(res, error, 'Could not update application.'); }
  });

  router.post('/apps/:appId/versions', requireUser, requireDeveloper, async (req, res) => {
    const versionName = String(req.body?.versionName || '').trim();
    const versionCode = Number(req.body?.versionCode);
    const notes = String(req.body?.releaseNotes || '').trim();
    const packageUrl = String(req.body?.packageUrl || '').trim();
    if (!/^\d+(\.\d+){0,3}$/.test(versionName) || !Number.isSafeInteger(versionCode) || versionCode < 1 || notes.length < 5) return res.status(400).json({ error: 'Provide a version such as 1.2.0, a positive version code and release notes.' });
    if (packageUrl && !isHttpsUrl(packageUrl)) return res.status(400).json({ error: 'Package URL must be HTTPS. Use a trusted object-storage URL.' });
    try {
      const pool = poolOf(); const app = await findOwnedApp(pool, req.params.appId, req.user);
      if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });
      const [latestRows] = await pool.execute('SELECT MAX(version_code) AS current_code FROM app_versions WHERE application_id=?', [app.id]);
      if (versionCode <= Number(latestRows[0]?.current_code || 0)) return res.status(409).json({ error: 'Version code must be greater than every previous version code.' });
      const [result] = await pool.execute(
        `INSERT INTO app_versions (application_id, version_name, version_code, release_notes, package_url, checksum_sha256, status, release_channel, mandatory_update)
         VALUES (?, ?, ?, ?, ?, ?, 'in_review', ?, ?)`,
        [app.id, versionName, versionCode, notes.slice(0,4000), packageUrl || null, req.body.checksumSha256 || null, req.body.releaseChannel === 'beta' ? 'beta' : 'stable', req.body.mandatoryUpdate ? 1 : 0]
      );
      await pool.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, 'version.submitted', 'app_version', String(result.insertId)]);
      return res.status(201).json({ versionId: result.insertId, status: 'in_review', message: 'Version submitted for review.' });
    } catch (error) { if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That version code already exists.' }); return handleError(res, error, 'Could not submit app version.'); }
  });

  router.get('/developer/apps', requireUser, requireDeveloper, async (req, res) => {
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(
        `SELECT a.public_id, a.name, a.status, a.price_type, a.download_count, a.rating, a.created_at,
                c.name AS category_name, (SELECT version_name FROM app_versions v WHERE v.application_id=a.id ORDER BY v.version_code DESC LIMIT 1) AS latest_version,
                (SELECT status FROM app_versions v WHERE v.application_id=a.id ORDER BY v.version_code DESC LIMIT 1) AS latest_version_status
         FROM applications a JOIN developers d ON d.id=a.developer_id JOIN categories c ON c.id=a.category_id
         WHERE d.user_id = ? ORDER BY a.created_at DESC`, [req.user.id]
      );
      return res.json({ apps: rows.map(row => ({ ...row, downloads: Number(row.download_count || 0), rating: Number(row.rating || 0) })) });
    } catch (error) { return handleError(res, error, 'Could not load developer applications.'); }
  });

  router.get('/developer/analytics', requireUser, requireDeveloper, async (req, res) => {
    try {
      const pool = poolOf();
      const [metricsRows] = await pool.execute(
        `SELECT COUNT(DISTINCT a.id) AS published_apps, COALESCE(SUM(a.download_count),0) AS total_downloads,
                COALESCE(SUM(CASE WHEN a.price_type IN ('Paid','Subscription') THEN COALESCE(a.price_amount,0) * a.download_count ELSE 0 END),0) AS estimated_gross_catalog_value,
                COALESCE(AVG(a.rating),0) AS average_rating, COALESCE(SUM(a.download_count)/NULLIF(COUNT(DISTINCT a.id),0),0) AS average_downloads_per_app
         FROM applications a JOIN developers d ON d.id=a.developer_id WHERE d.user_id=? AND a.status='published'`, [req.user.id]
      );
      const [series] = await pool.execute(
        `SELECT DATE_FORMAT(dl.created_at, '%Y-%m') AS month, COUNT(*) AS downloads
         FROM downloads dl JOIN applications a ON a.id=dl.application_id JOIN developers d ON d.id=a.developer_id
         WHERE d.user_id=? AND dl.created_at >= DATE_SUB(CURRENT_DATE, INTERVAL 6 MONTH)
         GROUP BY DATE_FORMAT(dl.created_at, '%Y-%m') ORDER BY month`, [req.user.id]
      );
      const [appRows] = await pool.execute(
        `SELECT a.public_id, a.name, a.download_count, a.rating, a.price_type, a.price_amount,
                COALESCE(SUM(CASE WHEN dl.id IS NULL THEN 0 ELSE 1 END),0) AS tracked_downloads
         FROM applications a JOIN developers d ON d.id=a.developer_id LEFT JOIN downloads dl ON dl.application_id=a.id
         WHERE d.user_id=? GROUP BY a.id ORDER BY a.download_count DESC LIMIT 10`, [req.user.id]
      );
      return res.json({ metrics: metricsRows[0], monthlyDownloads: series, apps: appRows });
    } catch (error) { return handleError(res, error, 'Could not load developer analytics.'); }
  });

  router.get('/developer/apps/:appId/forecast', requireUser, requireDeveloper, async (req, res) => {
    try {
      const pool = poolOf(); const app = await findOwnedApp(pool, req.params.appId, req.user);
      if (!app) return res.status(404).json({ error: 'Application not found or you do not own it.' });
      const [monthly] = await pool.execute(
        `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS downloads FROM downloads
         WHERE application_id=? AND created_at >= DATE_SUB(CURRENT_DATE, INTERVAL 6 MONTH)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month`, [app.id]
      );
      const forecast = forecastLinear(monthly, Number(app.download_count || 0));
      let insight = 'Forecast is a transparent linear-trend baseline calculated from recorded monthly downloads. More history improves reliability.';
      if (askAI) {
        try { const result = await askAI('/forecast', { app: { name: app.name, category_id: app.category_id, description: app.description, download_count: Number(app.download_count || 0) }, history: monthly, forecast }); if (result?.insight) insight = result.insight; } catch {}
      }
      return res.json({ app: app.public_id, historical: monthly, forecast, insight, method: 'linear-trend-baseline-with-ai-narrative' });
    } catch (error) { return handleError(res, error, 'Could not generate the forecast.'); }
  });

  router.post('/apps/:appId/reviews', requireUser, async (req, res) => {
    const rating = Number(req.body?.rating); const comment = String(req.body?.comment || '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 5 || comment.length > 3000) return res.status(400).json({ error: 'Provide a rating from 1â€“5 and a review between 5 and 3,000 characters.' });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [apps] = await connection.execute("SELECT id FROM applications WHERE public_id=? AND status='published' LIMIT 1", [req.params.appId]);
      if (!apps[0]) { await connection.rollback(); return res.status(404).json({ error: 'Application not found.' }); }
      let analysis = { sentiment: 'neutral', score: 0.5, flagged: false, reason: '' };
      if (askAI) { try { const result = await askAI('/review-analysis', { rating, comment }); if (result) analysis = { sentiment: result.sentiment || 'neutral', score: Number(result.score ?? 0.5), flagged: Boolean(result.flagged), reason: String(result.reason || '') }; } catch {} }
      const status = analysis.flagged ? 'pending' : 'published';
      await connection.execute(
        `INSERT INTO reviews (application_id, user_id, reviewer_name, rating, comment, status, sentiment_label, sentiment_score, is_flagged, moderation_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE rating=VALUES(rating), comment=VALUES(comment), status=VALUES(status), sentiment_label=VALUES(sentiment_label), sentiment_score=VALUES(sentiment_score), is_flagged=VALUES(is_flagged), moderation_reason=VALUES(moderation_reason), created_at=CURRENT_TIMESTAMP`,
        [apps[0].id, req.user.id, req.user.name || 'AppVerse user', rating, comment, status, analysis.sentiment, analysis.score, analysis.flagged ? 1 : 0, analysis.reason || null]
      );
      await recalculateRating(connection, apps[0].id);
      await connection.commit();
      return res.status(201).json({ message: status === 'published' ? 'Review published and rating recalculated.' : 'Review received and queued for moderation.', status, sentiment: analysis.sentiment });
    } catch (error) { if (connection) await connection.rollback(); if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You have already reviewed this application.' }); return handleError(res, error, 'Could not save review.'); }
    finally { connection?.release(); }
  });

  router.delete('/reviews/:reviewId', requireUser, async (req, res) => {
    const reviewId = Number.parseInt(req.params.reviewId, 10);
    if (!Number.isSafeInteger(reviewId) || reviewId < 1) return res.status(400).json({ error: 'Invalid review ID.' });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT id, application_id, user_id FROM reviews WHERE id=? FOR UPDATE', [reviewId]);
      const review = rows[0];
      if (!review) { await connection.rollback(); return res.status(404).json({ error: 'Review not found.' }); }
      if (Number(review.user_id) !== Number(req.user.id) && !req.user.roles.includes('admin')) { await connection.rollback(); return res.status(403).json({ error: 'You can delete only your own review.' }); }
      await connection.execute('DELETE FROM reviews WHERE id=?', [reviewId]);
      await recalculateRating(connection, review.application_id);
      await connection.commit(); return res.json({ message: 'Review deleted and rating recalculated.' });
    } catch (error) { if (connection) await connection.rollback(); return handleError(res, error, 'Could not delete review.'); }
    finally { connection?.release(); }
  });

  router.post('/apps/:appId/download', requireUser, async (req, res) => {
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT a.id, a.public_id, a.name, a.price_type, a.status,
                av.id AS version_id, COALESCE(av.package_url, a.package_url) AS package_url,
                av.version_name, av.version_code, av.checksum_sha256
         FROM applications a
         LEFT JOIN app_versions av ON av.application_id=a.id AND av.status='approved'
         WHERE a.public_id=? AND a.status='published'
         ORDER BY av.version_code DESC LIMIT 1 FOR UPDATE`, [req.params.appId]
      );
      const app = rows[0];
      if (!app) { await connection.rollback(); return res.status(404).json({ error: 'Published application not found.' }); }
      if (['Paid', 'Subscription'].includes(app.price_type)) { await connection.rollback(); return res.status(402).json({ error: 'This application requires a payment provider. Paid checkout is not enabled in this release.', code: 'PAYMENT_PROVIDER_REQUIRED' }); }
      if (!app.package_url || !isHttpsUrl(app.package_url) || !app.version_id) {
        await connection.rollback();
        return res.status(409).json({ error: 'The publisher has not attached an approved HTTPS package for this version yet.', code: 'PACKAGE_UNAVAILABLE' });
      }
      await connection.execute('INSERT INTO downloads (user_id, application_id, version_id, source) VALUES (?, ?, ?, ?)', [req.user.id, app.id, app.version_id, 'marketplace']);
      await connection.execute('UPDATE applications SET download_count=download_count+1 WHERE id=?', [app.id]);
      await connection.commit();
      return res.json({ message: 'Publisher package is ready. Complete the download, then confirm installation to receive update notices.', app: app.public_id, version: app.version_name, versionCode: Number(app.version_code), packageUrl: app.package_url, checksumSha256: app.checksum_sha256 || null });
    } catch (error) { if (connection) await connection.rollback(); return handleError(res, error, 'Could not prepare application download.'); }
    finally { connection?.release(); }
  });

  router.post('/apps/:appId/confirm-install', requireUser, async (req, res) => {
  const versionCode = Number(req.body?.versionCode);

  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    return res.status(400).json({ error: 'Provide the version code you just downloaded.' });
  }

  try {
    const pool = poolOf();
    const [rows] = await pool.execute(
      `SELECT a.id AS application_id, av.id AS version_id,
              av.version_name, av.package_url,
              installed.version_code AS installed_version_code
       FROM applications a
       JOIN app_versions av ON av.application_id = a.id
       LEFT JOIN user_installed_apps ui
         ON ui.application_id = a.id AND ui.user_id = ?
       LEFT JOIN app_versions installed
         ON installed.id = ui.installed_version_id
       WHERE a.public_id = ? AND a.status = 'published'
         AND av.version_code = ? AND av.status = 'approved'
         AND EXISTS (
           SELECT 1 FROM downloads dl
           WHERE dl.user_id = ? AND dl.application_id = a.id
             AND dl.version_id = av.id AND dl.source = 'marketplace'
         )
       LIMIT 1`,
      [req.user.id, req.params.appId, versionCode, req.user.id]
    );

    const release = rows[0];

    if (!release || !release.package_url || !isHttpsUrl(release.package_url)) {
      return res.status(409).json({ error: 'No matching approved marketplace download was found.' });
    }

    if (release.installed_version_code != null &&
        Number(release.installed_version_code) >= versionCode) {
      return res.status(409).json({ error: 'This version is already installed or a newer version is installed.' });
    }

    await pool.execute(
      `INSERT INTO user_installed_apps
        (user_id, application_id, installed_version_id)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         installed_version_id = VALUES(installed_version_id),
         updated_at = CURRENT_TIMESTAMP`,
      [req.user.id, release.application_id, release.version_id]
    );

    return res.status(201).json({
      message: `${release.version_name} marked as installed. Update Center will track future releases.`
    });
  } catch (error) {
    return handleError(res, error, 'Could not confirm installation.');
  }
});

  router.get('/updates', requireUser, async (req, res) => {
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(
        `SELECT a.public_id, a.name, a.icon_text, a.icon_color, a.price_type,
                installed.version_name AS installed_version, latest.version_name AS latest_version,
                latest.version_code, latest.release_notes, latest.package_url, latest.mandatory_update
         FROM user_installed_apps ui JOIN applications a ON a.id=ui.application_id
         JOIN app_versions installed ON installed.id=ui.installed_version_id
         JOIN app_versions latest ON latest.application_id=a.id AND latest.status='approved'
         WHERE ui.user_id=? AND a.status='published' AND latest.version_code>installed.version_code
         ORDER BY latest.mandatory_update DESC, a.name ASC`, [req.user.id]
      );
      return res.json({ updates: rows });
    } catch (error) { return handleError(res, error, 'Could not load updates.'); }
  });

  // Prepare an update download. The installed version is changed only after the user confirms installation.
  router.post('/apps/:appId/update', requireUser, async (req, res) => {
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(
        `SELECT a.id AS application_id, a.public_id, a.name,
                installed.version_code AS installed_code,
                latest.id AS latest_version_id, latest.version_code AS latest_code,
                latest.version_name, latest.package_url, latest.checksum_sha256
         FROM user_installed_apps ui
         JOIN applications a ON a.id = ui.application_id
         JOIN app_versions installed ON installed.id = ui.installed_version_id
         JOIN app_versions latest ON latest.application_id = a.id AND latest.status = 'approved'
         WHERE ui.user_id = ? AND a.public_id = ? AND a.status = 'published'
         ORDER BY latest.version_code DESC LIMIT 1`,
        [req.user.id, req.params.appId]
      );
      const row = rows[0];
      if (!row) return res.status(404).json({ error: 'This application is not in your installed-app list.' });
      if (Number(row.latest_code) <= Number(row.installed_code)) return res.status(409).json({ error: 'The installed application is already up to date.' });
      if (!row.package_url || !isHttpsUrl(row.package_url)) return res.status(409).json({ error: 'The publisher has not supplied a valid HTTPS update package yet.', code: 'UPDATE_PACKAGE_UNAVAILABLE' });
      await pool.execute('INSERT INTO downloads (user_id, application_id, version_id, source) VALUES (?, ?, ?, ?)', [req.user.id, row.application_id, row.latest_version_id, 'update']);
      return res.json({ message: 'Update package is ready. Install it on your device, then confirm below.', app: row.public_id, version: row.version_name, versionCode: Number(row.latest_code), packageUrl: row.package_url, checksumSha256: row.checksum_sha256 || null, installationRequiresUserApproval: true });
    } catch (error) { return handleError(res, error, 'Could not prepare this application update.'); }
  });

  router.post('/apps/:appId/update/complete', requireUser, async (req, res) => {
  const versionCode = Number(req.body?.versionCode);

  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    return res.status(400).json({ error: 'Provide the installed version code.' });
  }

  let connection;

  try {
    const pool = poolOf();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT a.id AS application_id, av.id AS version_id,
              av.version_name, av.package_url
       FROM user_installed_apps ui
       JOIN applications a ON a.id = ui.application_id
       JOIN app_versions installed ON installed.id = ui.installed_version_id
       JOIN app_versions av
         ON av.application_id = a.id
        AND av.version_code = ? AND av.status = 'approved'
       WHERE ui.user_id = ? AND a.public_id = ?
         AND a.status = 'published'
         AND av.version_code > installed.version_code
         AND EXISTS (
           SELECT 1 FROM downloads dl
           WHERE dl.user_id = ? AND dl.application_id = a.id
             AND dl.version_id = av.id AND dl.source = 'update'
         )
       FOR UPDATE`,
      [versionCode, req.user.id, req.params.appId, req.user.id]
    );

    const release = rows[0];

    if (!release || !release.package_url || !isHttpsUrl(release.package_url)) {
      await connection.rollback();
      return res.status(409).json({ error: 'No matching approved update download was found.' });
    }

    await connection.execute(
      `UPDATE user_installed_apps
       SET installed_version_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND application_id = ?`,
      [release.version_id, req.user.id, release.application_id]
    );

    await connection.commit();

    return res.json({
      message: `AppVerse marked ${release.version_name} as installed.`
    });
  } catch (error) {
    if (connection) await connection.rollback();
    return handleError(res, error, 'Could not confirm the installed update.');
  } finally {
    connection?.release();
  }
});

  router.get('/admin/versions', requireUser, requireAdmin, async (req, res) => {
    const status = ['draft','in_review','approved','rejected'].includes(String(req.query.status || 'in_review')) ? String(req.query.status || 'in_review') : 'in_review';
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(
        `SELECT av.id, av.version_name, av.version_code, av.release_notes, av.package_url, av.checksum_sha256,
                av.release_channel, av.mandatory_update, av.status, av.created_at, a.public_id AS app_id,
                a.name AS app_name, a.status AS app_status, d.display_name AS developer_name
         FROM app_versions av JOIN applications a ON a.id=av.application_id JOIN developers d ON d.id=a.developer_id
         WHERE av.status=? AND a.status='published' ORDER BY av.created_at ASC LIMIT 100`, [status]
      );
      return res.json({ versions: rows });
    } catch (error) { return handleError(res, error, 'Could not load release moderation queue.'); }
  });

  router.patch('/admin/versions/:versionId/moderation', requireUser, requireAdmin, async (req, res) => {
    const versionId = Number.parseInt(req.params.versionId, 10);
    const decision = String(req.body?.decision || '').toLowerCase();
    if (!Number.isSafeInteger(versionId) || versionId < 1 || !['approve','reject'].includes(decision)) return res.status(400).json({ error: 'Provide a valid version ID and approve or reject decision.' });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT av.id, av.application_id, av.status, av.version_name, a.public_id, a.name, d.user_id AS developer_user_id
         FROM app_versions av JOIN applications a ON a.id=av.application_id JOIN developers d ON d.id=a.developer_id
         WHERE av.id=? FOR UPDATE`, [versionId]
      );
      const version = rows[0];
      if (!version) { await connection.rollback(); return res.status(404).json({ error: 'Release not found.' }); }
      if (version.status !== 'in_review') { await connection.rollback(); return res.status(409).json({ error: 'This release has already been reviewed.' }); }
      if (version.status === 'in_review' && decision === 'approve' && !version.developer_user_id) { await connection.rollback(); return res.status(409).json({ error: 'The application has no linked developer account.' }); }
      const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
      await connection.execute('UPDATE app_versions SET status=?, released_at=? WHERE id=?', [nextStatus, decision === 'approve' ? new Date() : null, versionId]);
      if (version.developer_user_id) {
        await connection.execute('INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)', [version.developer_user_id, `Release ${nextStatus}`, `${version.name} ${version.version_name} was ${nextStatus} by AppVerse moderation.`]);
      }
      await connection.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, `version.${nextStatus}`, 'app_version', String(versionId)]);
      await connection.commit();
      return res.json({ message: `Release ${version.version_name} ${nextStatus}.`, status: nextStatus });
    } catch (error) { if (connection) await connection.rollback(); return handleError(res, error, 'Could not moderate app release.'); }
    finally { connection?.release(); }
  });

  router.get('/admin/rag-documents', requireUser, requireAdmin, async (_req, res) => {
    try {
      const pool = poolOf();
      const [rows] = await pool.query(
        `SELECT id, application_id, source_type, source_ref, LEFT(chunk_text, 240) AS excerpt, metadata, indexed_at
         FROM rag_documents ORDER BY indexed_at DESC LIMIT 100`
      );
      const documents = rows.map((row) => {
        let metadata = {};
        try { metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {}); } catch {}
        return { ...row, title: metadata.title || row.source_ref || `Knowledge #${row.id}`, chunk_index: metadata.chunkIndex || 1, total_chunks: metadata.totalChunks || 1 };
      });
      return res.json({ documents });
    } catch (error) { return handleError(res, error, 'Could not load the RAG knowledge base.'); }
  });

  router.post('/admin/rag-documents', requireUser, requireAdmin, async (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 180);
    const content = String(req.body?.content || '').trim();
    const sourceRef = String(req.body?.sourceRef || '').trim().slice(0, 255);
    if (title.length < 3 || content.length < 40 || content.length > 60000) return res.status(400).json({ error: 'Provide a title and document content between 40 and 60,000 characters.' });
    const appPublicId = String(req.body?.applicationId || '').trim();
    try {
      const pool = poolOf(); let applicationId = null;
      if (appPublicId) {
        const [apps] = await pool.execute('SELECT id FROM applications WHERE public_id=? LIMIT 1', [appPublicId]);
        if (!apps[0]) return res.status(404).json({ error: 'Linked application was not found.' });
        applicationId = apps[0].id;
      }
      const chunks = [];
      const paragraphs = content.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
      let current = '';
      for (const paragraph of paragraphs) {
        if (current && (current.length + paragraph.length + 2 > 4500)) { chunks.push(current); current = ''; }
        if (paragraph.length > 4500) {
          if (current) { chunks.push(current); current = ''; }
          for (let offset = 0; offset < paragraph.length; offset += 4500) chunks.push(paragraph.slice(offset, offset + 4500));
        } else current = current ? `${current}\n\n${paragraph}` : paragraph;
      }
      if (current) chunks.push(current);
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const ids = [];
        for (let index = 0; index < chunks.length; index += 1) {
          const [result] = await connection.execute(
            'INSERT INTO rag_documents (application_id, source_type, source_ref, chunk_text, metadata) VALUES (?, ?, ?, ?, ?)',
            [applicationId, 'admin_knowledge', sourceRef || null, chunks[index], JSON.stringify({ title, chunkIndex: index + 1, totalChunks: chunks.length })]
          );
          ids.push(result.insertId);
        }
        await connection.execute(`INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata) VALUES (?, ?, ?, ?, JSON_OBJECT('chunks', ?))`, [req.user.id, 'rag.documents_ingested', 'rag_knowledge', sourceRef || title, chunks.length]);
        await connection.commit();
        return res.status(201).json({ message: 'Knowledge document ingested and split into retrieval chunks.', documentIds: ids, chunks: ids.length });
      } catch (error) { await connection.rollback(); throw error; }
      finally { connection.release(); }
    } catch (error) { return handleError(res, error, 'Could not ingest the knowledge document.'); }
  });

  router.delete('/admin/rag-documents/:documentId', requireUser, requireAdmin, async (req, res) => {
    const id = Number.parseInt(req.params.documentId, 10);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid knowledge document ID.' });
    try {
      const pool = poolOf(); const [result] = await pool.execute('DELETE FROM rag_documents WHERE id=?', [id]);
      if (!result.affectedRows) return res.status(404).json({ error: 'Knowledge document not found.' });
      return res.json({ message: 'Knowledge chunk removed.' });
    } catch (error) { return handleError(res, error, 'Could not remove the knowledge chunk.'); }
  });

  router.get('/admin/overview', requireUser, requireAdmin, async (_req, res) => {
    try {
      const pool = poolOf();
      const [counts] = await pool.query(`SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM applications WHERE status='published') AS published_apps,
        (SELECT COUNT(*) FROM applications WHERE status='in_review') AS apps_pending_review,
        (SELECT COUNT(*) FROM reviews WHERE status='pending') AS reviews_pending,
        (SELECT COALESCE(SUM(download_count),0) FROM applications) AS downloads,
        (SELECT COUNT(*) FROM developers) AS developers`);
      const [sentiment] = await pool.query("SELECT sentiment_label, COUNT(*) AS total, AVG(sentiment_score) AS average_score FROM reviews WHERE status='published' GROUP BY sentiment_label");
      return res.json({ metrics: counts[0], sentiment });
    } catch (error) { return handleError(res, error, 'Could not load admin overview.'); }
  });

  router.get('/admin/apps', requireUser, requireAdmin, async (req, res) => {
    const status = APP_STATUSES.includes(String(req.query.status || 'in_review')) ? String(req.query.status || 'in_review') : 'in_review';
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(`SELECT a.public_id, a.name, a.description, a.status, a.created_at, c.name AS category_name, d.display_name AS developer_name FROM applications a JOIN categories c ON c.id=a.category_id JOIN developers d ON d.id=a.developer_id WHERE a.status=? ORDER BY a.created_at ASC LIMIT 100`, [status]);
      return res.json({ apps: rows });
    } catch (error) { return handleError(res, error, 'Could not load application moderation queue.'); }
  });

  router.patch('/admin/apps/:appId/moderation', requireUser, requireAdmin, async (req, res) => {
    const decision = String(req.body?.decision || '').toLowerCase();
    if (!['approve', 'reject', 'archive'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve, reject or archive.' });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT id, status FROM applications WHERE public_id=? FOR UPDATE', [req.params.appId]);
      if (!rows[0]) { await connection.rollback(); return res.status(404).json({ error: 'Application not found.' }); }
      const appId = rows[0].id;
      const status = decision === 'approve' ? 'published' : decision === 'reject' ? 'rejected' : 'archived';
      await connection.execute('UPDATE applications SET status=? WHERE id=?', [status, appId]);
      if (decision === 'approve') {
        await connection.execute("UPDATE app_versions SET status='approved', released_at=COALESCE(released_at,CURRENT_TIMESTAMP) WHERE application_id=? AND status='in_review'", [appId]);
      } else if (decision === 'reject') {
        await connection.execute("UPDATE app_versions SET status='rejected' WHERE application_id=? AND status='in_review'", [appId]);
      }
      await connection.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, `application.${decision}d`, 'application', req.params.appId]);
      await connection.commit(); return res.json({ message: `Application ${status}.`, status });
    } catch (error) { if (connection) await connection.rollback(); return handleError(res, error, 'Could not moderate application.'); }
    finally { connection?.release(); }
  });

  router.get('/admin/reviews', requireUser, requireAdmin, async (req, res) => {
    const status = ['pending', 'published', 'hidden'].includes(String(req.query.status || 'pending')) ? String(req.query.status || 'pending') : 'pending';
    try {
      const pool = poolOf();
      const [rows] = await pool.execute(`SELECT r.id, r.rating, r.comment, r.sentiment_label, r.sentiment_score, r.is_flagged, r.moderation_reason, r.created_at, a.public_id AS app_id, a.name AS app_name, u.email, u.full_name FROM reviews r JOIN applications a ON a.id=r.application_id LEFT JOIN users u ON u.id=r.user_id WHERE r.status=? ORDER BY r.created_at DESC LIMIT 100`, [status]);
      return res.json({ reviews: rows });
    } catch (error) { return handleError(res, error, 'Could not load review moderation queue.'); }
  });

  router.patch('/admin/reviews/:reviewId/moderation', requireUser, requireAdmin, async (req, res) => {
    const status = String(req.body?.status || '');
    if (!['published', 'hidden'].includes(status)) return res.status(400).json({ error: 'Review status must be published or hidden.' });
    let connection;
    try {
      const pool = poolOf(); connection = await pool.getConnection(); await connection.beginTransaction();
      const [rows] = await connection.execute('SELECT id, application_id FROM reviews WHERE id=? FOR UPDATE', [req.params.reviewId]);
      if (!rows[0]) { await connection.rollback(); return res.status(404).json({ error: 'Review not found.' }); }
      await connection.execute('UPDATE reviews SET status=? WHERE id=?', [status, req.params.reviewId]);
      await recalculateRating(connection, rows[0].application_id);
      await connection.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, `review.${status}`, 'review', String(req.params.reviewId)]);
      await connection.commit(); return res.json({ message: `Review ${status}. Rating recalculated.` });
    } catch (error) { if (connection) await connection.rollback(); return handleError(res, error, 'Could not moderate review.'); }
    finally { connection?.release(); }
  });

  router.get('/admin/sentiment', requireUser, requireAdmin, async (_req, res) => {
    try {
      const pool = poolOf(); const [rows] = await pool.query("SELECT sentiment_label, COUNT(*) AS total, AVG(sentiment_score) AS average_score FROM reviews WHERE status='published' GROUP BY sentiment_label");
      return res.json({ analysis: rows });
    } catch (error) { return handleError(res, error, 'Could not load sentiment analytics.'); }
  });

  return router;
}

module.exports = { createMarketplaceRouter, validateApp, forecastLinear, appDto, CATEGORIES, PRICES };


