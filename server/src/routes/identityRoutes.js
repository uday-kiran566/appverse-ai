'use strict';

const express = require('express');
const { requireRoles } = require('../middleware/requireRoles');
const { normalizeRoles } = require('../authTokens');
const { replaceUserRoles, reviewDeveloperRequest } = require('../services/identityService');

function createIdentityRouter({ requireFirebaseAuth, getPool }) {
  const router = express.Router();
  const requireDeveloper = requireRoles('developer', 'admin');
  const requireAdmin = requireRoles('admin');

  router.get('/auth/me', requireFirebaseAuth, (req, res) => {
    res.json({ user: req.user });
  });

  router.post('/auth/developer-requests', requireFirebaseAuth, async (req, res) => {
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 20 || reason.length > 1200) {
      return res.status(400).json({ error: 'Explain why you want a developer account in 20 to 1,200 characters.', code: 'INVALID_REQUEST_REASON' });
    }
    if (req.user.roles.includes('developer') || req.user.roles.includes('admin')) {
      return res.status(409).json({ error: 'Your account already has developer permissions.', code: 'DEVELOPER_ROLE_EXISTS' });
    }

    try {
      const pool = getPool();
      const [pending] = await pool.execute(
        "SELECT id, status, requested_at FROM developer_access_requests WHERE user_id = ? AND status = 'pending' ORDER BY requested_at DESC LIMIT 1",
        [req.user.id]
      );
      if (pending[0]) return res.status(409).json({ error: 'You already have a pending developer access request.', request: pending[0] });
      const [result] = await pool.execute(
        'INSERT INTO developer_access_requests (user_id, reason) VALUES (?, ?)',
        [req.user.id, reason]
      );
      return res.status(201).json({ requestId: result.insertId, status: 'pending' });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You already have a pending developer access request.' });
      console.error('[developer request]', error.message);
      return res.status(500).json({ error: 'Could not submit the developer access request.' });
    }
  });

  router.get('/auth/developer-requests/me', requireFirebaseAuth, async (req, res) => {
    try {
      const [rows] = await getPool().execute(
        `SELECT id, reason, status, requested_at, reviewed_at, review_note
         FROM developer_access_requests WHERE user_id = ? ORDER BY requested_at DESC LIMIT 10`,
        [req.user.id]
      );
      return res.json({ requests: rows });
    } catch (error) {
      console.error('[my developer requests]', error.message);
      return res.status(500).json({ error: 'Could not load your developer access requests.' });
    }
  });

  router.get('/admin/developer-requests', requireFirebaseAuth, requireAdmin, async (req, res) => {
    const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status || 'pending'))
      ? String(req.query.status || 'pending') : 'pending';
    try {
      const [rows] = await getPool().execute(
        `SELECT dar.id, dar.reason, dar.status, dar.requested_at, dar.reviewed_at, dar.review_note,
                u.id AS user_id, u.full_name, u.email
         FROM developer_access_requests dar JOIN users u ON u.id = dar.user_id
         WHERE dar.status = ? ORDER BY dar.requested_at ASC LIMIT 100`,
        [status]
      );
      return res.json({ requests: rows });
    } catch (error) {
      console.error('[admin developer requests]', error.message);
      return res.status(500).json({ error: 'Could not load developer access requests.' });
    }
  });

  router.patch('/admin/developer-requests/:requestId', requireFirebaseAuth, requireAdmin, async (req, res) => {
    const requestId = Number.parseInt(req.params.requestId, 10);
    const decision = String(req.body?.decision || '').toLowerCase();
    const note = String(req.body?.note || '').trim();
    if (!Number.isSafeInteger(requestId) || requestId < 1 || !['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Provide a valid request ID and an approved or rejected decision.' });
    }
    try {
      const result = await reviewDeveloperRequest(getPool(), requestId, req.user.id, decision, note);
      return res.json({ message: `Developer request ${decision}.`, ...result });
    } catch (error) {
      if (error.code === 'REQUEST_NOT_FOUND') return res.status(404).json({ error: error.message });
      if (error.code === 'REQUEST_ALREADY_REVIEWED') return res.status(409).json({ error: error.message });
      console.error('[review developer request]', error.message);
      return res.status(500).json({ error: 'Could not review the developer request.' });
    }
  });

  router.get('/developer/dashboard', requireFirebaseAuth, requireDeveloper, async (req, res) => {
    try {
      const pool = getPool();
      const [rows] = await pool.execute(
        `SELECT COUNT(DISTINCT a.id) AS published_apps,
                COALESCE(SUM(a.download_count), 0) AS total_downloads,
                COALESCE(SUM(CASE WHEN a.price_type IN ('Paid','Subscription') THEN COALESCE(a.price_amount, 0) * a.download_count ELSE 0 END), 0) AS gross_revenue,
                COALESCE(SUM(a.download_count) / NULLIF(COUNT(DISTINCT a.id), 0), 0) AS average_engagement_downloads_per_app,
                COALESCE(AVG(a.rating), 0) AS average_rating
         FROM developers d
         LEFT JOIN applications a ON a.developer_id = d.id AND a.status = 'published'
         WHERE d.user_id = ?`,
        [req.user.id]
      );
      return res.json({ metrics: rows[0] || { published_apps: 0, total_downloads: 0, gross_revenue: 0, average_engagement_downloads_per_app: 0, average_rating: 0 } });
    } catch (error) {
      console.error('[developer dashboard]', error.message);
      return res.status(500).json({ error: 'Could not load developer metrics.' });
    }
  });

  router.get('/admin/users', requireFirebaseAuth, requireAdmin, async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;
    try {
      const pool = getPool();
      const [rows] = await pool.execute(
        `SELECT u.id, u.public_id, u.full_name, u.email, u.avatar_url, u.role AS primary_role,
                u.account_status, u.created_at,
                GROUP_CONCAT(DISTINCT r.role_key ORDER BY r.role_key SEPARATOR ',') AS role_keys
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         GROUP BY u.id, u.public_id, u.full_name, u.email, u.avatar_url, u.role, u.account_status, u.created_at
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
        [limit, offset]
      );
      const [countRows] = await pool.query('SELECT COUNT(*) AS total FROM users');
      return res.json({ users: rows.map((row) => ({ ...row, roles: normalizeRoles(row.role_keys || [row.primary_role]) })), page, limit, total: Number(countRows[0]?.total || 0) });
    } catch (error) {
      console.error('[admin users]', error.message);
      return res.status(500).json({ error: 'Could not load users.' });
    }
  });

  router.patch('/admin/users/:userId/status', requireFirebaseAuth, requireAdmin, async (req, res) => {
    const userId = Number.parseInt(req.params.userId, 10);
    const status = String(req.body?.status || '').toLowerCase();
    if (!Number.isSafeInteger(userId) || userId < 1 || !['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Provide a valid user ID and status (active or suspended).' });
    }
    try {
      const pool = getPool();
      const [target] = await pool.execute('SELECT id, role FROM users WHERE id = ? LIMIT 1', [userId]);
      if (!target[0]) return res.status(404).json({ error: 'User not found.' });
      if (status === 'suspended' && target[0].role === 'admin') {
        const [admins] = await pool.query("SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND account_status = 'active'");
        if (Number(admins[0]?.total || 0) <= 1) return res.status(409).json({ error: 'The last active administrator cannot be suspended.' });
      }
      await pool.execute('UPDATE users SET account_status = ? WHERE id = ?', [status, userId]);
      await pool.execute('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', [req.user.id, `user.${status}`, 'user', String(userId)]);
      return res.json({ message: `User account ${status}.`, userId, status });
    } catch (error) {
      console.error('[admin user status]', error.message);
      return res.status(500).json({ error: 'Could not update user account status.' });
    }
  });

  router.patch('/admin/users/:userId/roles', requireFirebaseAuth, requireAdmin, async (req, res) => {
    const userId = Number.parseInt(req.params.userId, 10);
    const roles = req.body?.roles;
    if (!Number.isSafeInteger(userId) || userId < 1 || !Array.isArray(roles) || roles.length < 1 || roles.length > 3) {
      return res.status(400).json({ error: 'Provide a valid user ID and a roles array.', code: 'INVALID_ROLE_UPDATE' });
    }
    try {
      const result = await replaceUserRoles(getPool(), userId, roles, req.user.id);
      return res.json({ message: 'User roles updated.', ...result });
    } catch (error) {
      if (error.code === 'USER_NOT_FOUND') return res.status(404).json({ error: error.message });
      if (error.code === 'INVALID_ROLES') return res.status(400).json({ error: error.message });
      if (error.code === 'LAST_ADMIN_REQUIRED') return res.status(409).json({ error: error.message, code: error.code });
      console.error('[admin role update]', error.message);
      return res.status(500).json({ error: 'Could not update user roles.' });
    }
  });

  return router;
}

module.exports = { createIdentityRouter };
