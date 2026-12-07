const test = require('node:test');
const assert = require('node:assert/strict');
const { catalog, retrieveCatalog, localChatReply, localListingDraft, filterCatalog } = require('../src/catalog.js');

test('built-in catalog includes core application categories', () => {
  assert.ok(catalog.length >= 8);
  assert.ok(catalog.some(item => item.category === 'Developer tools'));
  assert.ok(catalog.some(item => item.category === 'Productivity'));
});

test('catalog retrieval returns developer tools for a coding query', () => {
  const results = retrieveCatalog('I need an app for coding and API development', catalog, 3);
  assert.ok(results.length > 0);
  assert.ok(results.some(item => item.category === 'Developer tools'));
});

test('local assistant always returns a useful answer', () => {
  const result = localChatReply('Find a free app to organize my notes', catalog);
  assert.equal(typeof result.reply, 'string');
  assert.ok(result.reply.length > 40);
  assert.ok(Array.isArray(result.sources));
});

test('listing copilot returns complete editable copy', () => {
  const result = localListingDraft({ name: 'CodeFlow', developer: 'Uday Studio', category: 'Productivity', idea: 'Help developers organize code snippets and API references.' });
  assert.equal(result.category, 'Developer tools');
  assert.ok(result.tagline.length > 5);
  assert.ok(result.description.length <= 240);
  assert.equal(result.highlights.length, 3);
});

test('catalog filters by category and search term', () => {
  const results = filterCatalog(catalog, 'coding', 'Developer tools');
  assert.ok(results.some(item => item.id === 'syntax-lab'));
  assert.ok(results.every(item => item.category === 'Developer tools'));
});

test('catalog retrieval returns game apps for a games request', () => {
  const results = retrieveCatalog('I am looking for games', catalog, 3);
  assert.ok(results.length > 0);
  assert.ok(results.every(item => item.category === 'Games'));
});

test('local server assistant names game listings for a games request', () => {
  const result = localChatReply('I am looking for games', catalog);
  assert.match(result.reply, /Orbit Quest|Pixel Rivals|Chess Garden/);
  assert.ok(result.sources.every(name => ['Orbit Quest', 'Pixel Rivals', 'Chess Garden'].includes(name)));
});
