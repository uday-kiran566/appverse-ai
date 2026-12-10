'use strict';

const VALID_ROLES = Object.freeze(['user', 'developer', 'admin']);

function extractBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const match = headerValue.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : null;
}

function normalizeRoles(roles) {
  const source = Array.isArray(roles) ? roles : (typeof roles === 'string' ? roles.split(',') : []);
  return [...new Set(source.map((role) => String(role).trim().toLowerCase()).filter((role) => VALID_ROLES.includes(role)))];
}

function hasAnyRole(user, allowedRoles) {
  const current = normalizeRoles(user?.roles || (user?.role ? [user.role] : []));
  const allowed = normalizeRoles(allowedRoles);
  return allowed.some((role) => current.includes(role));
}

module.exports = { VALID_ROLES, extractBearerToken, normalizeRoles, hasAnyRole };
