'use strict';

const crypto = require('node:crypto');
const { normalizeRoles, VALID_ROLES } = require('../authTokens');

function providerFromFirebaseToken(decodedToken) {
  const provider = String(decodedToken?.firebase?.sign_in_provider || '').toLowerCase();
  if (provider === 'google.com') return 'google';
  if (provider === 'password') return 'password';
  if (provider === 'custom') return 'custom';
  return 'other';
}

async function syncFirebaseIdentity(pool, decodedToken) {
  const firebaseUid = String(decodedToken?.uid || '').trim();
  const email = String(decodedToken?.email || '').trim().toLowerCase();
  if (!firebaseUid || !email) {
    const error = new Error('Firebase ID token must contain uid and email.');
    error.code = 'IDENTITY_CLAIMS_INCOMPLETE';
    throw error;
  }

  const fullName = String(decodedToken.name || email.split('@')[0] || 'AppVerse User').slice(0, 120);
  const avatarUrl = decodedToken.picture ? String(decodedToken.picture).slice(0, 500) : null;
  const authProvider = providerFromFirebaseToken(decodedToken);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [byUid] = await connection.execute(
      'SELECT id, firebase_uid, email, account_status FROM users WHERE firebase_uid = ? LIMIT 1 FOR UPDATE',
      [firebaseUid]
    );
    let existing = byUid[0] || null;

    if (!existing) {
      const [byEmail] = await connection.execute(
        'SELECT id, firebase_uid, email, account_status FROM users WHERE LOWER(email) = ? LIMIT 1 FOR UPDATE',
        [email]
      );
      existing = byEmail[0] || null;
    }

    let userId;
    if (existing) {
      if (existing.firebase_uid && existing.firebase_uid !== firebaseUid) {
        const conflict = new Error('The email is already linked to a different Firebase identity.');
        conflict.code = 'IDENTITY_EMAIL_CONFLICT';
        throw conflict;
      }
      userId = existing.id;
      await connection.execute(
        `UPDATE users
         SET firebase_uid = ?, full_name = ?, email = ?, avatar_url = ?, auth_provider = ?
         WHERE id = ?`,
        [firebaseUid, fullName, email, avatarUrl, authProvider, userId]
      );
    } else {
      const publicId = crypto.randomUUID();
      const [inserted] = await connection.execute(
        `INSERT INTO users (public_id, firebase_uid, full_name, email, avatar_url, auth_provider, role)
         VALUES (?, ?, ?, ?, ?, ?, 'user')`,
        [publicId, firebaseUid, fullName, email, avatarUrl, authProvider]
      );
      userId = inserted.insertId;
    }

    const [userRole] = await connection.execute('SELECT id FROM roles WHERE role_key = ? LIMIT 1', ['user']);
    if (!userRole[0]) throw new Error('RBAC roles are missing. Apply the identity/RBAC migration.');
    await connection.execute(
      'INSERT IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, NULL)',
      [userId, userRole[0].id]
    );

    const [rows] = await connection.execute(
      `SELECT u.id, u.public_id, u.firebase_uid, u.full_name, u.email, u.avatar_url,
              u.role AS primary_role, u.account_status,
              GROUP_CONCAT(DISTINCT r.role_key ORDER BY r.role_key SEPARATOR ',') AS role_keys
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.id = ?
       GROUP BY u.id, u.public_id, u.firebase_uid, u.full_name, u.email, u.avatar_url, u.role, u.account_status`,
      [userId]
    );

    await connection.commit();
    const row = rows[0];
    if (!row) throw new Error('Could not load the synchronized AppVerse user.');
    return {
      id: Number(row.id),
      publicId: row.public_id,
      firebaseUid: row.firebase_uid,
      name: row.full_name,
      email: row.email,
      picture: row.avatar_url,
      primaryRole: row.primary_role,
      roles: normalizeRoles(row.role_keys || [row.primary_role]),
      accountStatus: row.account_status
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function replaceUserRoles(pool, targetUserId, requestedRoles, actorUserId) {
  const roles = normalizeRoles(requestedRoles);
  if (!roles.length || roles.length !== new Set(requestedRoles.map((role) => String(role).toLowerCase())).size) {
    const error = new Error('Provide one or more valid roles: user, developer, admin.');
    error.code = 'INVALID_ROLES';
    throw error;
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [targetRows] = await connection.execute('SELECT id, full_name, email FROM users WHERE id = ? FOR UPDATE', [targetUserId]);
    if (!targetRows[0]) {
      const error = new Error('User not found.');
      error.code = 'USER_NOT_FOUND';
      throw error;
    }
    const [roleRows] = await connection.execute('SELECT id, role_key FROM roles WHERE role_key IN (?)', [roles]);
    if (roleRows.length !== roles.length) throw new Error('One or more requested roles are not seeded in the roles table.');

    const [currentAdminRows] = await connection.execute(
      `SELECT COUNT(DISTINCT ur.user_id) AS admin_count
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE r.role_key = 'admin'`
    );
    const [currentTargetAdminRows] = await connection.execute(
      `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ? AND r.role_key = 'admin' LIMIT 1`,
      [targetUserId]
    );
    if (currentTargetAdminRows.length && !roles.includes('admin') && Number(currentAdminRows[0]?.admin_count || 0) <= 1) {
      const error = new Error('The last administrator cannot be demoted. Assign another administrator first.');
      error.code = 'LAST_ADMIN_REQUIRED';
      throw error;
    }

    await connection.execute('DELETE FROM user_roles WHERE user_id = ?', [targetUserId]);
    for (const role of roleRows) {
      await connection.execute('INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)', [targetUserId, role.id, actorUserId]);
    }

    const primaryRole = roles.includes('admin') ? 'admin' : roles.includes('developer') ? 'developer' : 'user';
    await connection.execute('UPDATE users SET role = ? WHERE id = ?', [primaryRole, targetUserId]);

    if (roles.includes('developer')) {
      const displayName = targetRows[0].full_name || targetRows[0].email.split('@')[0];
      await connection.execute(
        `INSERT INTO developers (user_id, display_name, support_email)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), support_email = VALUES(support_email)`,
        [targetUserId, displayName, targetRows[0].email]
      );
    }

    await connection.execute(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES (?, 'roles.updated', 'user', ?, JSON_OBJECT('roles', ?))`,
      [actorUserId, String(targetUserId), JSON.stringify(roles)]
    );
    await connection.commit();
    return { userId: Number(targetUserId), roles };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function reviewDeveloperRequest(pool, requestId, reviewerUserId, decision, note = '') {
  if (!['approved', 'rejected'].includes(decision)) {
    const error = new Error('Decision must be approved or rejected.');
    error.code = 'INVALID_DECISION';
    throw error;
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute(
      `SELECT dar.id, dar.user_id, dar.status, u.full_name, u.email
       FROM developer_access_requests dar
       JOIN users u ON u.id = dar.user_id
       WHERE dar.id = ? FOR UPDATE`,
      [requestId]
    );
    const request = requests[0];
    if (!request) {
      const error = new Error('Developer access request not found.');
      error.code = 'REQUEST_NOT_FOUND';
      throw error;
    }
    if (request.status !== 'pending') {
      const error = new Error('This developer access request has already been reviewed.');
      error.code = 'REQUEST_ALREADY_REVIEWED';
      throw error;
    }

    await connection.execute(
      `UPDATE developer_access_requests
       SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, review_note = ?
       WHERE id = ?`,
      [decision, reviewerUserId, String(note).slice(0, 600) || null, requestId]
    );

    if (decision === 'approved') {
      const [developerRole] = await connection.execute('SELECT id FROM roles WHERE role_key = ? LIMIT 1', ['developer']);
      if (!developerRole[0]) throw new Error('The developer role is missing from the roles table.');
      await connection.execute(
        'INSERT IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)',
        [request.user_id, developerRole[0].id, reviewerUserId]
      );
      await connection.execute(
        "UPDATE users SET role = CASE WHEN role = 'admin' THEN role ELSE 'developer' END WHERE id = ?",
        [request.user_id]
      );
      await connection.execute(
        `INSERT INTO developers (user_id, display_name, support_email)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), support_email = VALUES(support_email)`,
        [request.user_id, request.full_name || request.email.split('@')[0], request.email]
      );
    }

    await connection.execute(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES (?, ?, 'developer_access_request', ?, JSON_OBJECT('decision', ?, 'note', ?))`,
      [reviewerUserId, `developer_request.${decision}`, String(requestId), decision, String(note).slice(0, 600)]
    );
    await connection.commit();
    return { requestId: Number(requestId), userId: Number(request.user_id), status: decision };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function isValidRole(role) {
  return VALID_ROLES.includes(String(role || '').toLowerCase());
}

module.exports = { providerFromFirebaseToken, syncFirebaseIdentity, replaceUserRoles, reviewDeveloperRequest, isValidRole };
