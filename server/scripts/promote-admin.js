'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();

async function main() {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Usage: npm run admin:promote -- user@example.com');
    process.exitCode = 1;
    return;
  }
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_DATABASE || !process.env.MYSQL_USER) {
    throw new Error('MySQL is not configured. Set MYSQL_HOST, MYSQL_DATABASE and MYSQL_USER in server/.env.');
  }
  const mysql = require('mysql2/promise');
  const pool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: 2,
    decimalNumbers: true
  });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute('SELECT id, email, full_name FROM users WHERE LOWER(email) = ? LIMIT 1 FOR UPDATE', [email]);
    if (!users[0]) throw new Error(`No AppVerse account exists for ${email}. Sign in to AppVerse once before promoting the account.`);
    const [roles] = await connection.execute('SELECT id FROM roles WHERE role_key = ? LIMIT 1', ['admin']);
    if (!roles[0]) throw new Error('The admin role is missing. Apply server/db/migrations/001_identity_rbac.sql first.');
    await connection.execute('INSERT IGNORE INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, NULL)', [users[0].id, roles[0].id]);
    await connection.execute("UPDATE users SET role = 'admin' WHERE id = ?", [users[0].id]);
    await connection.execute(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES (?, 'bootstrap.admin', 'user', ?, JSON_OBJECT('email', ?))`,
      [users[0].id, String(users[0].id), email]
    );
    await connection.commit();
    console.log(`[AppVerse] ${email} now has the admin role. Sign out and sign back in to refresh the app session.`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`[AppVerse admin bootstrap] ${error.message}`);
  process.exitCode = 1;
});
