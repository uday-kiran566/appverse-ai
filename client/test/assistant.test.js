import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalAssistantReply, buildLocalListingDraft } from '../src/aiFallbacks.js';

const demoApps = [
  { id: 'orbit', name: 'Orbit Notes', developer: 'Northstar', category: 'Productivity', description: 'Organize notes and ideas.', rating: 4.9, price: 'Free', tags: ['Notes'] },
  { id: 'code', name: 'Code Buddy', developer: 'Stackwise', category: 'Developer tools', description: 'Store code snippets and API examples.', rating: 4.8, price: 'Free', tags: ['Coding', 'API'] },
  { id: 'pixel', name: 'Pixelcraft', developer: 'Mono', category: 'Design', description: 'Create graphics and visual concepts.', rating: 4.7, price: 'Freemium', tags: ['Design'] },
  { id: 'game', name: 'Orbit Quest', developer: 'Nova Arcade', category: 'Games', description: 'Play puzzle adventure games.', rating: 4.8, price: 'Free', tags: ['Games', 'Puzzle', 'Arcade'] }
];

test('frontend AI fallback responds to greetings', () => {
  const result = buildLocalAssistantReply('hello', demoApps);
  assert.match(result.reply, /AppVerse AI/);
});

test('frontend AI fallback finds developer tools for a coding request', () => {
  const result = buildLocalAssistantReply('Find an app for coding and API examples', demoApps);
  assert.ok(result.sources.includes('Code Buddy'));
  assert.match(result.reply, /Code Buddy/);
});

test('frontend listing copilot generates a bounded description', () => {
  const result = buildLocalListingDraft({ name: 'CodeFlow', developer: 'Uday Studio', category: 'Productivity', idea: 'Help developers organize code snippets and API references.' });
  assert.equal(result.category, 'Developer tools');
  assert.ok(result.description.length <= 240);
  assert.equal(result.highlights.length, 3);
});

test('frontend AI fallback recommends games when the user asks for games', () => {
  const result = buildLocalAssistantReply('I am looking for games', demoApps);
  assert.ok(result.sources.includes('Orbit Quest'));
  assert.match(result.reply, /Orbit Quest/);
});
