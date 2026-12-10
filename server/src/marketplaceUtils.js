'use strict';

const CATEGORIES = ['Productivity', 'Games', 'Design', 'Music', 'Finance', 'Travel', 'Education', 'Developer tools', 'Health & Fitness', 'Utilities', 'Social'];
const PRICES = ['Free', 'Freemium', 'Paid', 'Subscription'];

function appDto(row) {
  return {
    id: String(row.public_id), name: row.name, developer: row.developer_name || 'Independent developer',
    developerId: Number(row.developer_id), category: row.category_name || 'Productivity',
    description: row.description, tagline: row.tagline || '', rating: Number(row.average_rating ?? row.rating ?? 0),
    reviewCount: Number(row.review_count || 0), downloads: Number(row.download_count || 0),
    price: row.price_type || 'Free', priceAmount: row.price_amount == null ? null : Number(row.price_amount),
    currency: row.currency || 'USD', status: row.status, badge: row.badge || '',
    icon: row.icon_text || '✦', color: row.icon_color || 'lavender',
    tags: String(row.tags || '').split(',').map((item) => item.trim()).filter(Boolean),
    platform: row.platforms || 'Android', websiteUrl: row.website_url || '',
    privacyPolicyUrl: row.privacy_policy_url || '', supportUrl: row.support_url || '',
    latestVersion: row.latest_version || '', packageUrl: row.latest_package_url || row.package_url || '',
    createdAt: row.created_at
  };
}

function isHttpsUrl(value) {
  try { return new URL(String(value)).protocol === 'https:'; } catch { return false; }
}

function validateApp(input = {}) {
  const name = String(input.name || '').trim();
  const description = String(input.description || '').trim();
  const category = String(input.category || '').trim();
  const price = String(input.price || input.priceType || 'Free');
  const errors = [];
  if (name.length < 2 || name.length > 120) errors.push('Application name must be between 2 and 120 characters.');
  if (description.length < 30 || description.length > 500) errors.push('Description must be between 30 and 500 characters.');
  if (!CATEGORIES.includes(category)) errors.push('Select a supported category.');
  if (!PRICES.includes(price)) errors.push('Select a supported pricing model.');
  if (input.websiteUrl && !isHttpsUrl(input.websiteUrl)) errors.push('Website URL must use HTTPS.');
  if (input.privacyPolicyUrl && !isHttpsUrl(input.privacyPolicyUrl)) errors.push('Privacy policy URL must use HTTPS.');
  if (input.supportUrl && !isHttpsUrl(input.supportUrl)) errors.push('Support URL must use HTTPS.');
  const priceAmount = input.priceAmount == null || input.priceAmount === '' ? null : Number(input.priceAmount);
  if (priceAmount !== null && (!Number.isFinite(priceAmount) || priceAmount < 0)) errors.push('Price amount must be a non-negative number.');
  if (['Paid', 'Subscription'].includes(price) && !(priceAmount > 0)) errors.push('Paid and subscription listings need a price greater than zero.');
  if (input.packageUrl && !isHttpsUrl(input.packageUrl)) errors.push('Package URL must use HTTPS.');
  if (input.checksumSha256 && !/^[a-f0-9]{64}$/i.test(String(input.checksumSha256))) errors.push('SHA-256 checksum must contain exactly 64 hexadecimal characters.');
  return { valid: errors.length === 0, errors, value: { name, description, category, price, priceAmount } };
}

function recalculateRating(connection, applicationId) {
  return connection.execute(
    `UPDATE applications a SET a.rating = COALESCE((SELECT ROUND(AVG(r.rating), 2) FROM reviews r WHERE r.application_id = a.id AND r.status = 'published'), 0) WHERE a.id = ?`,
    [applicationId]
  );
}

function forecastLinear(monthlyRows) {
  const points = Array.isArray(monthlyRows) ? monthlyRows.map((row, index) => ({ x: index, y: Math.max(0, Number(row.downloads || 0)) })) : [];
  if (!points.length) return [];
  const n = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  const denominator = points.reduce((sum, point) => sum + ((point.x - meanX) ** 2), 0);
  const slope = denominator ? points.reduce((sum, point) => sum + ((point.x - meanX) * (point.y - meanY)), 0) / denominator : 0;
  const intercept = meanY - slope * meanX;
  const last = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(last.getFullYear(), last.getMonth() + index + 1, 1);
    const prediction = Math.max(0, Math.round(intercept + slope * (n + index)));
    return { month: date.toISOString().slice(0, 7), predictedDownloads: prediction, method: 'linear-trend-baseline' };
  });
}

module.exports = { CATEGORIES, PRICES, appDto, isHttpsUrl, validateApp, recalculateRating, forecastLinear };
