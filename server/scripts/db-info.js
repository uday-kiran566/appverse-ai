'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();

const ready = Boolean(process.env.MYSQL_HOST && process.env.MYSQL_DATABASE && process.env.MYSQL_USER);
console.log(JSON.stringify({
  mysqlConfigured: ready,
  host: process.env.MYSQL_HOST || null,
  database: process.env.MYSQL_DATABASE || null,
  userConfigured: Boolean(process.env.MYSQL_USER),
  passwordConfigured: Boolean(process.env.MYSQL_PASSWORD),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || null,
  firebaseAdminCredentialsConfigured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS)
}, null, 2));
