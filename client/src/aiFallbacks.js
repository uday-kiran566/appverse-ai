export function inferAppCategory(text, preferred = 'Productivity') {
  const value = String(text || '').toLowerCase();
  const rules = [
    ['Games', ['game', 'games', 'gaming', 'play', 'puzzle', 'arcade', 'multiplayer', 'strategy']],
    ['Design', ['design', 'graphic', 'photo', 'image', 'draw', 'canvas', 'visual', 'logo', 'edit']],
    ['Music', ['music', 'audio', 'song', 'sound', 'podcast']],
    ['Finance', ['finance', 'budget', 'expense', 'money', 'invoice', 'payment']],
    ['Travel', ['travel', 'trip', 'map', 'route', 'hotel', 'journey']],
    ['Education', ['learn', 'learning', 'study', 'course', 'education', 'teach', 'student', 'python']],
    ['Developer tools', ['developer', 'code', 'coding', 'api', 'debug', 'program', 'git', 'software']]
  ];
  for (const [category, words] of rules) if (words.some(word => value.includes(word))) return category;
  return ['Productivity', 'Games', 'Design', 'Music', 'Finance', 'Travel', 'Education', 'Developer tools'].includes(preferred) ? preferred : 'Productivity';
}

export function buildLocalListingDraft(form) {
  const name = String(form.name || 'Your app').trim();
  const developer = String(form.developer || 'Independent developer').trim();
  const idea = (form.idea || 'help people complete everyday tasks more easily').trim().replace(/[.!?]+$/, '');
  const category = inferAppCategory(`${idea} ${form.category}`, form.category);
  const copy = {
    Games: ['Find your next favorite way to play.', ['Explore casual and strategy games', 'Discover puzzle and adventure experiences', 'Compare game styles and pricing']],
    Productivity: ['Make room for your best work.', ['Organize everyday workflows', 'Plan tasks with more clarity', 'Keep important work in one place']],
    Design: ['Turn your ideas into something memorable.', ['A focused creative workspace', 'Tools for faster visual iteration', 'A flexible workflow for creative work']],
    Music: ['Find a better rhythm for every day.', ['Discover and organize audio', 'Build a listening routine', 'Keep your favorites close']],
    Finance: ['Make every money decision clearer.', ['Understand everyday spending', 'Keep budgets organized', 'See useful financial summaries']],
    Travel: ['Make every journey easier to plan.', ['Organize trip details', 'Keep useful travel information together', 'Plan with a clearer itinerary']],
    Education: ['Make learning move with you.', ['Build consistent learning habits', 'Organize lessons and resources', 'Track learning progress']],
    'Developer tools': ['Build with more focus and less friction.', ['Support everyday developer workflows', 'Keep technical references organized', 'Make common tasks easier to manage']]
  };
  return {
    category,
    tagline: copy[category][0],
    description: `${name}: ${idea}. Created by ${developer} to make this workflow clearer and easier to manage.`.slice(0, 240),
    highlights: copy[category][1],
    tags: [category, 'AppVerse', 'New release'],
    mode: 'local-copilot'
  };
}

export function buildLocalAssistantReply(question, catalog) {
  const raw = String(question || '').trim();
  const text = raw.toLowerCase();
  if (/^(hi|hello|hey|good morning|good afternoon)[!. ]*$/i.test(raw)) {
    return {
      reply: 'Hello! I’m AppVerse AI. Tell me what you want to do—plan projects, learn a skill, design something, manage money or explore developer tools. I’ll search the AppVerse catalog and explain a few useful matches.',
      sources: [], mode: 'local-catalog-agent'
    };
  }
  const ignored = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'you', 'your', 'are', 'can', 'app', 'apps', 'want', 'need', 'find', 'recommend', 'please', 'what', 'which', 'how', 'best', 'some', 'good', 'give', 'show', 'me', 'use', 'using', 'like', 'free']);
  const terms = (text.match(/[a-z0-9+#]+/g) || []).filter(word => word.length > 2 && !ignored.has(word));
  const desired = inferAppCategory(text, '');
  const scored = catalog.map(app => {
    const haystack = [app.name, app.developer, app.category, app.description, ...(app.tags || [])].join(' ').toLowerCase();
    const matchScore = terms.reduce((total, term) => total + (haystack.includes(term) ? (app.name.toLowerCase().includes(term) ? 4 : 1) : 0), 0);
    const categoryScore = desired === app.category ? 5 : (text.includes(app.category.toLowerCase()) ? 3 : 0);
    const priceScore = /\bfree\b/.test(text) && app.price === 'Free' ? 2 : 0;
    return { app, score: matchScore + categoryScore + priceScore };
  }).sort((a, b) => b.score - a.score || Number(b.app.rating || 0) - Number(a.app.rating || 0));
  let matches = scored.filter(item => item.score > 0).slice(0, 3);
  if (!matches.length) matches = [...scored].sort((a, b) => Number(b.app.rating || 0) - Number(a.app.rating || 0)).slice(0, 3);
  const sources = matches.map(({ app }) => app.name);
  const compareIntent = /compare|versus|\bvs\b|difference/i.test(text);
  const details = matches.map(({ app }, index) => `${index + 1}. ${app.name} — ${app.category} · ${app.price} · ${app.rating ? `${Number(app.rating).toFixed(1)} / 5` : 'New listing'}\n${app.description}`).join('\n\n');
  return {
    reply: `${compareIntent ? 'Here are relevant options to compare from the current AppVerse catalog:' : 'I searched the AppVerse catalog and found these useful starting points:'}\n\n${details}\n\n${compareIntent ? 'Compare their features, pricing and supported platforms before choosing.' : `I would start with ${sources[0]}${sources[1] ? `, then look at ${sources[1]}` : ''}.`} These are sample catalog listings, not verified endorsements.`,
    sources, mode: 'local-catalog-agent'
  };
}
