'use strict';

const { hasAnyRole, normalizeRoles } = require('../authTokens');

function requireRoles(...allowedRoles) {
  const allowed = normalizeRoles(allowedRoles.flat());
  if (allowed.length === 0) throw new TypeError('requireRoles needs at least one valid role: user, developer, or admin.');

  return function roleGuard(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }
    if (!hasAnyRole(req.user, allowed)) {
      return res.status(403).json({
        error: 'You do not have permission to access this resource.',
        code: 'ROLE_FORBIDDEN',
        requiredRoles: allowed,
        currentRoles: normalizeRoles(req.user.roles)
      });
    }
    return next();
  };
}

module.exports = { requireRoles };
