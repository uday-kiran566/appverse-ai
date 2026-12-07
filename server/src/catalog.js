// Pure catalog and retrieval logic, separated from Express/MySQL so it can be tested without services.
const catalog = [
  { id: 'orbit-notes', name: 'Orbit Notes', developer: 'Northstar Labs', category: 'Productivity', description: 'A beautifully structured workspace for notes, ideas, meeting takeaways and everything you want to remember.', rating: 4.9, downloads: '128K', price: 'Free', badge: 'Editor’s pick', icon: '◉', color: 'lavender', tags: ['Notes', 'Workspace', 'Sync'], platform: 'Web · iOS · Android' },
  { id: 'focus-flow', name: 'FocusFlow', developer: 'Daylight Studio', category: 'Productivity', description: 'Build a better rhythm with focus sessions, thoughtful planning and clear progress insights.', rating: 4.8, downloads: '86K', price: 'Free', badge: 'Trending', icon: '◒', color: 'mint', tags: ['Focus', 'Planner', 'Habits'], platform: 'Web · Android' },
  { id: 'pixelcraft', name: 'Pixelcraft', developer: 'Mono Creative', category: 'Design', description: 'A flexible creative canvas for social graphics, moodboards and visual experiments.', rating: 4.7, downloads: '64K', price: 'Freemium', badge: 'Popular', icon: '✳', color: 'peach', tags: ['Design', 'Canvas', 'Creative'], platform: 'Web · iOS' },
  { id: 'soundscape', name: 'Soundscape', developer: 'Sonic Works', category: 'Music', description: 'Find a better rhythm with ambient mixes, playlists and adaptive listening sessions.', rating: 4.8, downloads: '211K', price: 'Freemium', badge: 'Top rated', icon: '♫', color: 'blue', tags: ['Audio', 'Ambient', 'Music'], platform: 'iOS · Android' },
  { id: 'pocket-budget', name: 'Pocket Budget', developer: 'Goodledger', category: 'Finance', description: 'Understand your spending with a clear daily budget and practical money insights.', rating: 4.6, downloads: '42K', price: 'Free', badge: '', icon: '₹', color: 'lime', tags: ['Budget', 'Money', 'Insights'], platform: 'Web · Android' },
  { id: 'trail-maps', name: 'Trail Maps', developer: 'Open Path', category: 'Travel', description: 'Plan your next outdoor escape with saved routes, trip notes and useful maps.', rating: 4.9, downloads: '95K', price: 'Free', badge: 'Community favorite', icon: '⌁', color: 'coral', tags: ['Maps', 'Outdoors', 'Travel'], platform: 'iOS · Android' },
  { id: 'learnloop', name: 'Learnloop', developer: 'Brightside Learning', category: 'Education', description: 'Turn short pockets of time into real learning with focused lessons and visible progress.', rating: 4.7, downloads: '174K', price: 'Freemium', badge: '', icon: '⌘', color: 'pink', tags: ['Learning', 'Courses', 'Skills'], platform: 'Web · iOS · Android' },
  { id: 'code-buddy', name: 'Code Buddy', developer: 'Stackwise', category: 'Developer tools', description: 'Keep code snippets, API examples and technical notes close to your development workflow.', rating: 4.8, downloads: '58K', price: 'Free', badge: 'For builders', icon: '</>', color: 'ink', tags: ['Code', 'Developer', 'Tools'], platform: 'Web · Desktop' },
  { id: 'flowboard', name: 'Flowboard', developer: 'Common Thread', category: 'Productivity', description: 'Bring tasks, team rituals and project timelines into one simple visual workspace.', rating: 4.7, downloads: '73K', price: 'Freemium', badge: '', icon: '▦', color: 'sky', tags: ['Projects', 'Teams', 'Planning'], platform: 'Web · iOS' },
  { id: 'studio-light', name: 'Studio Light', developer: 'Frame Foundry', category: 'Design', description: 'A clean photo toolkit for fast edits, color correction and reusable creative presets.', rating: 4.6, downloads: '51K', price: 'Paid', badge: 'New', icon: '✧', color: 'rose', tags: ['Photo', 'Editing', 'Creative'], platform: 'iOS · Android' },
  { id: 'syntax-lab', name: 'Syntax Lab', developer: 'Stackwise', category: 'Developer tools', description: 'Practice programming concepts with interactive examples and small coding challenges.', rating: 4.9, downloads: '39K', price: 'Freemium', badge: 'Made for learning', icon: '{ }', color: 'aqua', tags: ['Coding', 'Practice', 'Learning'], platform: 'Web · Android' },
  { id: 'tripwise', name: 'Tripwise', developer: 'Open Path', category: 'Travel', description: 'Organize itineraries, reservations and shared travel plans in one easy-to-use place.', rating: 4.5, downloads: '28K', price: 'Free', badge: '', icon: '↗', color: 'gold', tags: ['Trips', 'Itinerary', 'Planning'], platform: 'Web · iOS · Android' },
  { id: 'orbit-quest', name: 'Orbit Quest', developer: 'Nova Arcade', category: 'Games', description: 'Explore colorful worlds, solve clever puzzles and complete short space adventures at your own pace.', rating: 4.8, downloads: '92K', price: 'Free', badge: 'Featured game', icon: '✦', color: 'aqua', tags: ['Adventure', 'Puzzle', 'Offline'], platform: 'Android · iOS' },
  { id: 'pixel-rivals', name: 'Pixel Rivals', developer: 'Playforge Studio', category: 'Games', description: 'Play quick competitive arcade rounds, unlock characters and challenge friends in casual matches.', rating: 4.7, downloads: '76K', price: 'Freemium', badge: 'Popular', icon: '◈', color: 'peach', tags: ['Arcade', 'Multiplayer', 'Casual'], platform: 'Android · iOS' },
  { id: 'chess-garden', name: 'Chess Garden', developer: 'Quiet Knight', category: 'Games', description: 'Practice chess tactics, solve daily puzzles and improve your strategy with guided challenges.', rating: 4.9, downloads: '44K', price: 'Free', badge: 'Top rated', icon: '♞', color: 'mint', tags: ['Strategy', 'Puzzle', 'Brain training'], platform: 'Web · Android · iOS' }
];

function filterCatalog(items, query, category) {
  const needle = String(query || '').trim().toLowerCase();
  return items.filter(item => {
    const categoryMatch = !category || category === 'All apps' || item.category.toLowerCase() === String(category).toLowerCase();
    const text = [item.name, item.developer, item.category, item.description, ...(item.tags || [])].join(' ').toLowerCase();
    return categoryMatch && (!needle || text.includes(needle));
  });
}

function inferCategory(text, preferred = 'Productivity') {
  const value = String(text || '').toLowerCase();
  const patterns = [
    ['Games', ['game', 'games', 'gaming', 'play', 'puzzle', 'arcade', 'multiplayer', 'strategy']],
    ['Design', ['design', 'photo', 'image', 'graphic', 'visual', 'logo', 'draw', 'edit']],
    ['Music', ['music', 'audio', 'song', 'sound', 'podcast']],
    ['Finance', ['finance', 'budget', 'money', 'expense', 'invoice']],
    ['Travel', ['travel', 'trip', 'map', 'route', 'journey']],
    ['Education', ['learn', 'study', 'course', 'student', 'education', 'python']],
    ['Developer tools', ['developer', 'code', 'coding', 'api', 'debug', 'program', 'git']]
  ];
  for (const [category, words] of patterns) if (words.some(word => value.includes(word))) return category;
  return ['Productivity', 'Games', 'Design', 'Music', 'Finance', 'Travel', 'Education', 'Developer tools'].includes(preferred) ? preferred : 'Productivity';
}

function retrieveCatalog(question, items, limit = 3) {
  const text = String(question || '').toLowerCase();
  const ignore = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'you', 'your', 'are', 'can', 'app', 'apps', 'want', 'need', 'find', 'recommend', 'please', 'what', 'which', 'how', 'best', 'some', 'good', 'give', 'show', 'me', 'use', 'using', 'like', 'free']);
  const tokens = text.match(/[a-z0-9+#]+/g) || [];
  const terms = tokens.filter(term => term.length > 2 && !ignore.has(term));
  const preferred = inferCategory(text, '');
  return items.map(item => {
    const haystack = [item.name, item.developer, item.category, item.description, ...(item.tags || [])].join(' ').toLowerCase();
    const overlap = terms.reduce((sum, term) => sum + (haystack.includes(term) ? (item.name.toLowerCase().includes(term) ? 4 : 1) : 0), 0);
    const categoryBoost = preferred === item.category ? 5 : (text.includes(item.category.toLowerCase()) ? 3 : 0);
    const priceBoost = /\bfree\b/.test(text) && item.price === 'Free' ? 2 : 0;
    return { item, score: overlap + categoryBoost + priceBoost };
  }).sort((a, b) => b.score - a.score || Number(b.item.rating || 0) - Number(a.item.rating || 0)).slice(0, limit).map(row => row.item);
}

function agentPlan(question) {
  const text = String(question || '').toLowerCase();
  if (/compare|versus|\bvs\b|difference/.test(text)) return { intent: 'compare_catalog_options', tools: ['catalog_retrieval', 'comparison_summary'] };
  if (/recommend|suggest|find|looking for|need an app|best app/.test(text)) return { intent: 'recommend_catalog_options', tools: ['catalog_retrieval', 'relevance_ranking'] };
  return { intent: 'answer_catalog_question', tools: ['catalog_retrieval', 'grounded_response'] };
}

function localChatReply(question, items) {
  const matches = retrieveCatalog(question, items, 3);
  if (!matches.length) return { reply: 'I could not find a close match in the current catalog. Try describing the task, category or feature you need.', sources: [], mode: 'local-catalog-rag' };
  const details = matches.map((item, index) => `${index + 1}. ${item.name} — ${item.category} · ${item.price} · ${item.rating ? `${Number(item.rating).toFixed(1)} / 5` : 'New'}\n${item.description}`).join('\n\n');
  const compareIntent = /compare|versus|\bvs\b|difference/.test(String(question).toLowerCase());
  return {
    reply: `${compareIntent ? 'Here are relevant catalog options to compare:' : 'I searched the AppVerse catalog and found these useful starting points:'}\n\n${details}\n\n${compareIntent ? 'Review the feature descriptions, supported platforms and pricing before deciding.' : `I would start with ${matches[0].name}${matches[1] ? `, then explore ${matches[1].name}` : ''}.`} These are sample listings, not independent endorsements.`,
    sources: matches.map(item => item.name), mode: 'local-catalog-rag', agent_plan: agentPlan(question)
  };
}

function localListingDraft(input) {
  const name = String(input.name || 'Your app').trim();
  const developer = String(input.developer || 'Independent developer').trim();
  const idea = String(input.idea || 'help people complete everyday tasks more easily').trim().replace(/[.!?]+$/, '');
  const category = inferCategory(`${idea} ${input.category || ''}`, input.category);
  const copies = {
    Games: ['Find your next favorite way to play.', ['Explore casual and strategy games', 'Discover puzzle and adventure experiences', 'Compare game styles and pricing']],
    Productivity: ['Make room for your best work.', ['Organize everyday workflows', 'Plan tasks with more clarity', 'Keep important work in one place']],
    Design: ['Turn your ideas into something memorable.', ['A focused creative workspace', 'Tools for faster visual iteration', 'A flexible workflow for creative work']],
    Music: ['Find a better rhythm for every day.', ['Discover and organize audio', 'Build a listening routine', 'Keep your favorites close']],
    Finance: ['Make every money decision clearer.', ['Understand everyday spending', 'Keep budgets organized', 'See useful financial summaries']],
    Travel: ['Make every journey easier to plan.', ['Organize trip details', 'Keep useful travel information together', 'Plan with a clearer itinerary']],
    Education: ['Make learning move with you.', ['Build consistent learning habits', 'Organize lessons and resources', 'Track learning progress']],
    'Developer tools': ['Build with more focus and less friction.', ['Support developer workflows', 'Keep technical references organized', 'Make common tasks easier to manage']]
  };
  return {
    category, tagline: copies[category][0],
    description: `${name}: ${idea}. Created by ${developer} to make this workflow clearer and easier to manage.`.slice(0, 240),
    highlights: copies[category][1], tags: [category, 'AppVerse', 'New release'], mode: 'local-copilot'
  };
}


module.exports = { catalog, filterCatalog, inferCategory, retrieveCatalog, agentPlan, localChatReply, localListingDraft };
