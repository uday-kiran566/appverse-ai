import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, Bookmark, Bot, Check, CheckCircle2,
  ChevronDown, Code2, Compass, ExternalLink, Layers3, Menu, Search, Send,
  ShieldCheck, SlidersHorizontal, Sparkles, Star, Sparkles as SparklesIcon, X, Zap,
  LogOut, Mail, UserRound, LockKeyhole, Mic, MicOff, Eye, EyeOff, KeyRound, UserPlus, LogIn, AlertCircle, Download
} from 'lucide-react';
import { buildLocalAssistantReply, buildLocalListingDraft } from './aiFallbacks.js';
import { auth, firebaseConfigured, firebaseSignInGoogle, firebaseSignInEmail, firebaseCreateAccount, firebaseSendPasswordReset, firebaseSignOut, firebaseUserProfile, firebaseAuthListener, friendlyFirebaseError, firebaseConfigStatus, diagnoseFirebaseConfiguration } from './firebaseAuth.js';
import { apiFetch, getCurrentBackendProfile } from './apiClient.js';
import { DeveloperAccessView, DeveloperConsoleView, UpdatesCenterView, AdminConsoleView } from './AdvancedViews.jsx';
import { getFavoritesStorageKey, normalizeFavorites } from './favorites.js';
import { subscribeToCloudFavorites, setCloudFavorite, getFavoritesSyncError } from './firebaseFavorites.js';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const api = (path) => `${API_BASE}${path}`;
const STORAGE = {
  favorites: 'appverse-ai:v4:favorites',
  published: 'appverse-ai:v4:published',
  messages: 'appverse-ai:v4:assistant-messages',
  previewSession: 'appverse-ai:v4:preview-session'
};

const SEED_APPS = [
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

const CATEGORIES = ['All apps', 'Games', 'Productivity', 'Design', 'Developer tools', 'Education', 'Finance', 'Music', 'Travel'];

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (error) {
    console.warn('AppVerse could not persist this browser setting:', error);
  }
}

function normalizeApp(app) {
  return {
    ...app,
    id: String(app.id),
    rating: Number(app.rating || 0),
    tags: Array.isArray(app.tags) ? app.tags.filter(tag => String(tag).trim().toLowerCase() !== 'super') : [],
    downloads: app.downloads ?? 'New',
    price: app.price || 'Free',
    color: app.color || 'lavender',
    icon: app.icon || '✦'
  };
}

function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>;
}


function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
  });
  const [helpOpen, setHelpOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(userAgent) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(userAgent);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
      if (standalone) setInstalled(true);
    };
    const onBeforeInstallPrompt = (event) => {
      // Keep the browser's install prompt for the explicit AppVerse install button.
      event.preventDefault();
      setDeferredPrompt(event);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setHelpOpen(false);
      setOfferOpen(false);
      try { window.localStorage.setItem('appverse-ai:install-offer-dismissed-at', String(Date.now())); } catch {}
    };
    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    mediaQuery?.addEventListener?.('change', checkStandalone);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    checkStandalone();
    let dismissedAt = 0;
    try { dismissedAt = Number(window.localStorage.getItem('appverse-ai:install-offer-dismissed-at') || 0); } catch {}
    const offerCooldown = 7 * 24 * 60 * 60 * 1000;
    if (!installed && (!dismissedAt || Date.now() - dismissedAt > offerCooldown)) {
      const offerTimer = window.setTimeout(() => setOfferOpen(true), 1200);
      return () => {
        window.clearTimeout(offerTimer);
        mediaQuery?.removeEventListener?.('change', checkStandalone);
        window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.removeEventListener('appinstalled', onAppInstalled);
      };
    }
    return () => {
      mediaQuery?.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (installed) {
      setHelpOpen(true);
      return;
    }
    if (!deferredPrompt) {
      setHelpOpen(true);
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice?.outcome === 'dismissed') setHelpOpen(true);
      // The appinstalled event is the authoritative signal that installation completed.
    } catch (error) {
      console.info('AppVerse install prompt is not available in this browser session:', error);
      setHelpOpen(true);
    }
  };

  const dismissOffer = () => {
    try { window.localStorage.setItem('appverse-ai:install-offer-dismissed-at', String(Date.now())); } catch {}
    setOfferOpen(false);
  };
  const acceptOffer = async () => { setOfferOpen(false); await install(); };
  return { installed, canPrompt: Boolean(deferredPrompt), helpOpen, setHelpOpen, offerOpen, dismissOffer, acceptOffer, install, isIOS, isAndroid };
}

function InstallAppButton({ installState, compact = false }) {
  return <button
    type="button"
    className={`install-app-button ${compact ? 'install-app-button-compact' : ''} ${installState.installed ? 'install-app-installed' : ''}`}
    onClick={installState.install}
    aria-label={installState.installed ? 'AppVerse AI is installed. View install information' : 'Install AppVerse AI'}
    title={installState.installed ? 'AppVerse AI is installed' : installState.canPrompt ? 'Install AppVerse AI on this device' : 'View AppVerse AI installation instructions'}
  >
    {installState.installed ? <CheckCircle2 size={16} /> : <Download size={16} />}
    <span className="install-label">{installState.installed ? 'App installed' : 'Install App'}</span>
  </button>;
}

function InstallOfferDialog({ installState }) {
  if (!installState.offerOpen || installState.installed) return null;
  return <div className="install-offer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) installState.dismissOffer(); }}>
    <section className="install-offer-card" role="dialog" aria-modal="true" aria-labelledby="install-offer-title">
      <button className="install-offer-close" type="button" aria-label="Not now" onClick={installState.dismissOffer}><X size={18}/></button>
      <span className="install-offer-icon"><Download size={24}/></span>
      <span className="install-help-kicker">APPVERSE AI · QUICK INSTALL</span>
      <h2 id="install-offer-title">Install AppVerse AI?</h2>
      <p>Keep AppVerse AI close at hand. Add the app to your home screen or desktop for a focused, app-like experience.</p>
      <div className="install-offer-actions">
        <button type="button" className="button button-primary" onClick={installState.acceptOffer}>Install App <Download size={16}/></button>
        <button type="button" className="button button-secondary" onClick={installState.dismissOffer}>Not now</button>
      </div>
      <p className="install-offer-footnote">No APK download is required for this web installation. On some devices, your browser will show manual Add to Home Screen steps.</p>
    </section>
  </div>;
}

function InstallHelpDialog({ installState }) {
  if (!installState.helpOpen) return null;
  const close = () => installState.setHelpOpen(false);
  let title = 'Install AppVerse AI';
  let steps = [
    'Open this website in Google Chrome or Microsoft Edge.',
    'Use the Install icon in the address bar, or open the browser menu.',
    'Choose “Install AppVerse AI” or “Install app”.'
  ];
  if (installState.installed) {
    title = 'AppVerse AI is already installed';
    steps = ['Open AppVerse AI from your device home screen, app launcher or Start menu.'];
  } else if (installState.isIOS) {
    title = 'Add AppVerse AI to your Home Screen';
    steps = [
      'Open this website in Safari on your iPhone or iPad.',
      'Tap the Share button in Safari.',
      'Choose “Add to Home Screen”, then tap “Add”.'
    ];
  } else if (installState.isAndroid) {
    title = 'Install AppVerse AI on Android';
    steps = [
      'Open this website in Google Chrome.',
      'Tap the three-dot menu in the browser.',
      'Choose “Install app” or “Add to Home screen”.'
    ];
  }
  return <div className="install-help-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="install-help-dialog" role="dialog" aria-modal="true" aria-labelledby="install-help-title">
      <button className="install-help-close" type="button" onClick={close} aria-label="Close install instructions"><X size={19}/></button>
      <span className="install-help-icon"><Download size={23}/></span>
      <span className="install-help-kicker">APPVERSE AI · INSTALLATION</span>
      <h2 id="install-help-title">{title}</h2>
      <p className="install-help-copy">{installState.canPrompt ? 'Your browser can install AppVerse AI from this page.' : 'Your browser has not provided an automatic install prompt. Follow these device steps instead.'}</p>
      <ol>{steps.map((step) => <li key={step}>{step}</li>)}</ol>
      {!installState.installed && <p className="install-help-note">For browser installation, use the deployed HTTPS website or localhost in a supported browser. If the install option is not listed, check that the latest site version and service worker have finished loading.</p>}
      <button className="button button-primary install-help-done" type="button" onClick={close}>Got it</button>
    </section>
  </div>;
}

function AppIcon({ app, small = false }) {
  return <span className={`app-icon app-icon-${app.color || 'lavender'} ${small ? 'app-icon-small' : ''}`} aria-hidden="true"><span>{app.icon || '✦'}</span></span>;
}

function AppCard({ app, saved, onSave, onOpen, onCompare, compared }) {
  return (
    <article className="app-card">
      <div className="app-card-topline">
        <span className="app-category-label">{app.category}</span>
        <button className={`save-button ${saved ? 'is-saved' : ''}`} type="button" aria-label={saved ? `Remove ${app.name} from saved apps` : `Save ${app.name}`} aria-pressed={saved} onClick={() => onSave(app.id)}>
          <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <button className="app-card-main" type="button" onClick={() => onOpen(app)}>
        <div className="app-card-identity"><AppIcon app={app} /><div className="app-card-name"><h3>{app.name}</h3><p>{app.developer}</p></div></div>
        <p className="app-card-description">{app.description}</p>
        <div className="app-card-meta"><span><Star size={14} fill="currentColor" /> {app.rating ? app.rating.toFixed(1) : 'New'}</span><span className="meta-dot" /><span>{app.price}</span><span className="meta-dot" /><span>{app.downloads}</span></div>
      </button>
      <div className="app-card-bottom"><div className="tag-list">{(app.tags || []).slice(0, 2).map(tag => <span key={tag}>{tag}</span>)}</div><button className={`compare-button ${compared ? 'selected' : ''}`} type="button" onClick={() => onCompare(app)} aria-label={`${compared ? 'Remove' : 'Add'} ${app.name} ${compared ? 'from' : 'to'} comparison`}><Layers3 size={15} /></button></div>
    </article>
  );
}

function EmptyState({ icon: Icon = Bookmark, title, description, actionLabel, onAction }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={26} /></span><h3>{title}</h3><p>{description}</p>{actionLabel && <button className="button button-secondary" type="button" onClick={onAction}>{actionLabel}<ArrowRight size={16} /></button>}</div>;
}

function AppDetailsModal({ app, saved, onClose, onSave }) {
  const [reviews, setReviews] = useState([]);
  const [versions, setVersions] = useState([]);
  const [assets, setAssets] = useState([]);
  const [pendingInstall, setPendingInstall] = useState(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!app?.id) return undefined;
    let active = true;
    Promise.all([
      fetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/reviews`)).then(response => response.ok ? response.json() : null).catch(() => null),
      fetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/versions`)).then(response => response.ok ? response.json() : null).catch(() => null),
      fetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/assets`)).then(response => response.ok ? response.json() : null).catch(() => null)
    ]).then(([reviewData, versionData, assetData]) => {
      if (!active) return;
      setReviews(reviewData?.reviews || []);
      setVersions(versionData?.versions || []);
      setAssets(assetData?.assets || []);
    });
    return () => { active = false; };
  }, [app?.id]);

  if (!app) return null;

  const submitReview = async (event) => {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/reviews`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: Number(reviewRating), comment: reviewComment.trim() })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not submit your review.');
      setNotice(payload.message || 'Your review was submitted.');
      setReviewComment('');
      const refreshed = await fetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/reviews`));
      if (refreshed.ok) { const data = await refreshed.json(); setReviews(data.reviews || []); }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const downloadApp = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/download`), { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Download could not be prepared.');
      if (payload.packageUrl) {
        setPendingInstall({ packageUrl: payload.packageUrl, versionCode: payload.versionCode, version: payload.version });
        setNotice('The publisher package is ready. Open the package link, complete installation on your device, then confirm below to enable update tracking.');
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const confirmInstall = async () => {
    if (!pendingInstall) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch(api(`/api/v1/apps/${encodeURIComponent(app.id)}/confirm-install`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionCode: Number(pendingInstall.versionCode) }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not confirm installation.');
      setNotice(payload.message || 'Installation confirmed.');
      setPendingInstall(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="details-modal" role="dialog" aria-modal="true" aria-labelledby="details-title" onMouseDown={event => event.stopPropagation()}>
    <button className="modal-close" type="button" onClick={onClose} aria-label="Close details"><X size={19} /></button>
    <div className="details-heading"><AppIcon app={app} /><div><span className="eyebrow">APPVERSE LISTING</span><h2 id="details-title">{app.name}</h2><p>{app.developer} · {app.category}</p></div></div>
    <div className="details-stats"><div><strong>{app.rating ? `${app.rating.toFixed(1)} ★` : 'New'}</strong><span>Rating</span></div><div><strong>{app.downloads}</strong><span>Downloads</span></div><div><strong>{app.price}</strong><span>Pricing</span></div></div>
    <h3>About this application</h3><p className="details-description">{app.description}</p>
    {assets.filter(asset => asset.asset_type === 'screenshot' || asset.asset_type === 'banner').length > 0 && <div className="details-asset-gallery">{assets.filter(asset => asset.asset_type === 'screenshot' || asset.asset_type === 'banner').map(asset => <img key={asset.id} src={asset.asset_url} alt={asset.alt_text || `${app.name} screenshot`} loading="lazy" />)}</div>}
    <div className="details-tags">{(app.tags || []).map(tag => <span key={tag}>{tag}</span>)}</div>
    {(app.websiteUrl || app.supportUrl || app.privacyPolicyUrl) && <div className="details-links">{app.websiteUrl && <a href={app.websiteUrl} target="_blank" rel="noreferrer">Official website <ExternalLink size={13}/></a>}{app.supportUrl && <a href={app.supportUrl} target="_blank" rel="noreferrer">Support <ExternalLink size={13}/></a>}{app.privacyPolicyUrl && <a href={app.privacyPolicyUrl} target="_blank" rel="noreferrer">Privacy policy <ExternalLink size={13}/></a>}</div>}
    <div className="platform-note"><ShieldCheck size={17} /><span>Check publisher identity, permissions and package source before installing. Android updates must be signed by the same publisher key.</span></div>
    <div className="details-actions"><button className={`button ${saved ? 'button-saved' : 'button-secondary'}`} type="button" onClick={() => onSave(app.id)}><Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved to library' : 'Save app'}</button><button className="button button-primary" type="button" onClick={downloadApp} disabled={busy}><Download size={15}/>{busy ? 'Preparing…' : 'Download / Install'}</button></div>
    {pendingInstall && <div className="v4-install-confirm"><p>Package ready: <strong>{app.name} {pendingInstall.version}</strong></p><a className="button button-secondary" href={pendingInstall.packageUrl} target="_blank" rel="noreferrer">Open package download <ExternalLink size={14}/></a><button className="button button-primary" type="button" onClick={confirmInstall} disabled={busy}>I finished installing</button></div>}
    {error && <div className="inline-alert alert-error" role="alert">{error}</div>}{notice && <div className="inline-alert alert-success" role="status">{notice}</div>}
    <section className="details-subsection"><div className="details-subhead"><h3>Version history</h3><span>{versions.length} releases</span></div>{versions.length ? <div className="version-history">{versions.map(version => <article key={version.version_code}><strong>Version {version.version_name}</strong><small>Build {version.version_code} · {version.released_at ? new Date(version.released_at).toLocaleDateString() : 'Release date unavailable'}</small><p>{version.release_notes || 'Maintenance release.'}</p></article>)}</div> : <p className="details-empty-note">No approved release history is available for this listing yet.</p>}</section>
    <section className="details-subsection"><div className="details-subhead"><h3>Ratings & reviews</h3><span>{reviews.length} published reviews</span></div>{reviews.length ? <div className="details-reviews">{reviews.slice(0, 5).map(review => <article key={review.id}><div><strong>{review.reviewer_name || 'AppVerse user'}</strong><span>{'★'.repeat(Number(review.rating))}{'☆'.repeat(5 - Number(review.rating))}</span></div><p>{review.comment}</p><small>{new Date(review.created_at).toLocaleDateString()}</small></article>)}</div> : <p className="details-empty-note">No published reviews yet. Be the first to review this application.</p>}
      <form className="details-review-form" onSubmit={submitReview}><label>Write a review<select value={reviewRating} onChange={event => setReviewRating(event.target.value)}><option value="5">5 – Excellent</option><option value="4">4 – Good</option><option value="3">3 – Okay</option><option value="2">2 – Poor</option><option value="1">1 – Bad</option></select></label><label>Your feedback<textarea value={reviewComment} onChange={event => setReviewComment(event.target.value)} minLength={5} maxLength={3000} rows={3} placeholder="Share what worked well or what could improve…" required/></label><button className="button button-dark" type="submit" disabled={busy || reviewComment.trim().length < 5}>Submit review</button><small>Sign in with your AppVerse account. Reviews may be queued for moderation.</small></form>
    </section>
  </section></div>;
}

function CompareModal({ apps, onClose }) {
  if (!apps || apps.length !== 2) return null;
  const rows = [
    ['Category', apps[0].category, apps[1].category],
    ['Pricing', apps[0].price, apps[1].price],
    ['Rating', apps[0].rating ? `${apps[0].rating.toFixed(1)} / 5` : 'New', apps[1].rating ? `${apps[1].rating.toFixed(1)} / 5` : 'New'],
    ['Downloads', apps[0].downloads, apps[1].downloads],
    ['Platforms', apps[0].platform || 'Not listed', apps[1].platform || 'Not listed'],
    ['Description', apps[0].description, apps[1].description]
  ];
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-title" onMouseDown={event => event.stopPropagation()}>
    <button className="modal-close" type="button" onClick={onClose} aria-label="Close comparison"><X size={19} /></button><span className="eyebrow">SIDE-BY-SIDE REVIEW</span><h2 id="compare-title">Compare applications</h2><p className="muted-copy">Review the sample catalog information before choosing.</p>
    <div className="table-scroll"><table className="compare-table"><thead><tr><th>Attribute</th><th>{apps[0].name}</th><th>{apps[1].name}</th></tr></thead><tbody>{rows.map(([label, first, second]) => <tr key={label}><th>{label}</th><td>{first}</td><td>{second}</td></tr>)}</tbody></table></div>
    <button className="button button-primary modal-done" type="button" onClick={onClose}>Done</button>
  </section></div>;
}

function AssistantView({ messages, onSend, assistantBusy, serverMode, apps, onOpenApp }) {
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);
  useEffect(() => () => { try { recognitionRef.current?.abort(); } catch {} }, []);
  const submit = (event) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    setDraft('');
    setVoiceNotice('');
    onSend(value);
  };
  const toggleVoice = () => {
    if (listening) {
      try { recognitionRef.current?.stop(); } catch {}
      setListening(false);
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceNotice('Voice typing is not supported by this browser. Try the latest Google Chrome or Microsoft Edge.');
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      const startingText = draft.trim();
      recognitionRef.current = recognition;
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onstart = () => { setListening(true); setVoiceNotice('Listening… speak now.'); };
      recognition.onresult = (event) => {
        let transcript = '';
        for (let index = 0; index < event.results.length; index += 1) {
          transcript += event.results[index][0]?.transcript || '';
        }
        if (transcript.trim()) setDraft(`${startingText} ${transcript}`.trim().slice(0, 1000));
      };
      recognition.onerror = (event) => {
        const messages = {
          'not-allowed': 'Microphone permission is blocked. Allow microphone access in your browser settings and try again.',
          'service-not-allowed': 'The browser speech service is unavailable. Try again later or type your message.',
          'audio-capture': 'No microphone was detected. Connect or enable a microphone and try again.',
          'no-speech': 'No speech was detected. Tap the microphone and speak clearly.',
          network: 'Voice recognition needs a network connection in this browser.'
        };
        setVoiceNotice(messages[event.error] || `Voice input stopped (${event.error}). You can still type your question.`);
      };
      recognition.onend = () => {
        setListening(false);
        setVoiceNotice(current => current === 'Listening… speak now.' ? 'Voice input finished. Review the text and press Send.' : current);
      };
      recognition.start();
    } catch (error) {
      setListening(false);
      setVoiceNotice('Could not start the microphone. Check browser permission and try again.');
    }
  };
  const suggestions = ['Find free productivity apps', 'Show me tools for learning Python', 'Find casual games', 'I need a simple design app', 'Compare developer tools'];
  return <section className="assistant-layout">
    <div className="assistant-heading"><div className="assistant-eyebrow"><span className="live-indicator" /> APPVERSE INTELLIGENCE</div><h1>Find the right app.<br /><span>Ask better questions.</span></h1><p>Describe your task in everyday language or use your microphone. AppVerse AI searches the application catalog and explains why each result may fit.</p><div className="assistant-capabilities"><span><Zap size={14} /> Intent-aware search</span><span><Layers3 size={14} /> Catalog-grounded answers</span><span><ShieldCheck size={14} /> Clear source listings</span></div></div>
    <div className="assistant-card">
      <div className="assistant-card-top"><div className="assistant-agent"><span className="assistant-agent-icon"><Bot size={19} /></span><div><strong>AppVerse AI</strong><small>Application discovery assistant</small></div></div><span className={`assistant-mode ${serverMode === 'connected' ? 'mode-connected' : ''}`}><span />{serverMode === 'connected' ? 'API connected' : 'Local AI mode'}</span></div>
      <div className="chat-messages" aria-live="polite">
        {messages.map(message => <div className={`chat-row ${message.role === 'user' ? 'chat-user' : 'chat-assistant'}`} key={message.id}>
          {message.role === 'assistant' && <span className="chat-mini-avatar"><Sparkles size={14} /></span>}
          <div className="chat-message-bubble"><div className="message-content">{message.content}</div>
            {message.sources?.length > 0 && String(message.mode || '').includes('catalog') && <div className="chat-sources"><span>CATALOG MATCHES</span>{message.sources.map(name => { const app = apps.find(item => item.name === name); return <button type="button" key={name} onClick={() => app && onOpenApp(app)}>{name}<ArrowUpRight size={12} /></button>; })}</div>}
            {message.mode && message.role === 'assistant' && <div className="message-mode">{message.mode === 'agent-rag-llm' ? 'AI-generated · retrieved catalog context' : 'Catalog retrieval · local assistant'}</div>}
          </div>
        </div>)}
        <div ref={bottomRef} />
      </div>
      <div className="prompt-suggestions"><span>TRY ASKING</span><div>{suggestions.map(item => <button type="button" key={item} onClick={() => onSend(item)}>{item}<ArrowUpRight size={13} /></button>)}</div></div>
      <form className="chat-input-row" onSubmit={submit}>
        <button className={`mic-button ${listening ? 'mic-listening' : ''}`} type="button" onClick={toggleVoice} aria-label={listening ? 'Stop voice input' : 'Start voice input'} aria-pressed={listening} title={listening ? 'Stop listening' : 'Speak your question'}>{listening ? <MicOff size={19} /> : <Mic size={19} />}</button>
        <input aria-label="Ask AppVerse AI" value={draft} onChange={event => setDraft(event.target.value)} placeholder={listening ? 'Listening… speak now' : 'Type or tap the microphone to ask…'} maxLength={1000} />
        <button className="send-button" type="submit" disabled={!draft.trim()} aria-label="Send message"><Send size={18} /></button>
      </form>
      {voiceNotice && <div className={`voice-notice ${listening ? 'voice-active' : ''}`} role="status">{listening && <span className="voice-pulse" />}{voiceNotice}</div>}
      <div className="chat-footnote"><span><ShieldCheck size={13} /> Answers are based on the current catalog.</span><span>{assistantBusy ? 'Checking AI service…' : 'Enter to send'}</span></div>
    </div>
  </section>;
}

function SignInView({ onFirebaseSignIn, onDemoSignIn, installState }) {
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [diagnosticMessage, setDiagnosticMessage] = useState('');

  const handleFirebaseDiagnostic = async () => {
    setDiagnosticBusy(true);
    setDiagnosticMessage('Checking the Firebase API key loaded by this website…');
    try {
      const result = await diagnoseFirebaseConfiguration();
      setDiagnosticMessage(`${result.ok ? 'Connection check passed' : 'Connection check needs attention'}: ${result.message} (Code: ${result.code})`);
    } catch (diagnosticError) {
      setDiagnosticMessage(`Diagnostic failed: ${diagnosticError?.message || 'Unknown error'}`);
    } finally { setDiagnosticBusy(false); }
  };

  const handleGoogle = async () => {
    setError(''); setNotice('');
    if (!firebaseConfigured) {
      setNotice('Google sign-in is not connected yet. Follow the Firebase setup guide in README.md, then add the VITE_FIREBASE_* values to client/.env.');
      return;
    }
    setBusy(true);
    try {
      const user = await firebaseSignInGoogle();
      onFirebaseSignIn(firebaseUserProfile(user));
    } catch (authError) {
      setError(friendlyFirebaseError(authError));
    } finally { setBusy(false); }
  };

  const handleEmail = async (event) => {
    event.preventDefault(); setError(''); setNotice('');
    if (!firebaseConfigured) {
      setError('Account sign-in is not configured yet. Add your Firebase web configuration using the README setup steps.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) { setError('Enter a valid email address.'); return; }
    if (mode === 'signup' && name.trim().length < 2) { setError('Enter your name (at least 2 characters).'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (mode === 'signup' && password !== confirmPassword) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const user = mode === 'signup'
        ? await firebaseCreateAccount(cleanEmail, password, name.trim())
        : await firebaseSignInEmail(cleanEmail, password);
      onFirebaseSignIn(firebaseUserProfile(user));
    } catch (authError) {
      setError(friendlyFirebaseError(authError));
    } finally { setBusy(false); }
  };

  const handleReset = async () => {
    setError(''); setNotice('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) { setError('Enter your account email above, then choose Forgot password.'); return; }
    if (!firebaseConfigured) { setError('Password reset requires Firebase Authentication. Configure Firebase using README.md first.'); return; }
    setBusy(true);
    try { await firebaseSendPasswordReset(cleanEmail); setNotice('Password reset email requested. Check your inbox and spam folder.'); }
    catch (authError) { setError(friendlyFirebaseError(authError)); }
    finally { setBusy(false); }
  };

  const isForgot = mode === 'forgot';
  return <main className="auth-screen">
    <section className="auth-intro">
      <div className="auth-brand-row"><div className="auth-brand"><BrandMark /><span>appverse<span>.ai</span></span></div><InstallAppButton installState={installState} /></div>
      <div className="auth-intro-copy">
        <span className="auth-kicker"><Sparkles size={15} /> YOUR AI-POWERED APP MARKETPLACE</span>
        <h1>Discover better.<br /><span>Build what's next.</span></h1>
        <p>One workspace to explore useful applications, get intelligent recommendations and publish your own products.</p>
        <div className="auth-highlights"><span><Compass size={17} /> Curated app discovery</span><span><Bot size={17} /> AI-powered recommendations</span><span><Code2 size={17} /> Tools for developers</span></div>
      </div>
      <div className="auth-footnote">APPVERSE AI · DISCOVER · BUILD · EXPERIENCE</div>
    </section>
    <section className="auth-side">
      <div className="auth-card">
        <span className="auth-card-kicker">GOOGLE ACCOUNT · APPVERSE ACCOUNT</span>
        <h2>{isForgot ? 'Reset your password' : mode === 'signup' ? 'Create your account' : 'Sign in to AppVerse'}</h2>
        <p className="auth-card-copy">{isForgot ? 'Enter the email address for your AppVerse account. We will send a secure password-reset link.' : 'Continue with your Google Account, or use your AppVerse email and password. Your signed-in session is remembered on this device.'}</p>
        {error && <div className="auth-alert" role="alert"><AlertCircle size={15} />{error}</div>}
        {notice && <div className="auth-note" role="status"><CheckCircle2 size={15} />{notice}</div>}
        {error.includes('API key') || error.includes('api-key') ? <div className="firebase-diagnostic-panel"><div><strong>Firebase project:</strong> {firebaseConfigStatus.projectId || 'Not configured'} <span>· key ending {firebaseConfigStatus.apiKeySuffix ? `…${firebaseConfigStatus.apiKeySuffix}` : 'not loaded'}</span></div><button type="button" className="firebase-diagnostic-button" onClick={handleFirebaseDiagnostic} disabled={diagnosticBusy}>{diagnosticBusy ? 'Checking…' : 'Test Firebase connection'}</button>{diagnosticMessage && <p role="status">{diagnosticMessage}</p>}</div> : null}
        {!isForgot && <>
          <button type="button" className="google-signin-button" onClick={handleGoogle} disabled={busy} title={!firebaseConfigured ? 'Click to see the Firebase setup instructions' : 'Continue with your Google Account'}><span className="google-g">G</span>{busy ? 'Please wait…' : 'Continue with Google'}</button>
          {!firebaseConfigured && <div className="firebase-setup-note"><KeyRound size={15} /><span>Google and password sign-in become active after connecting your Firebase project. See <strong>README.md → Authentication setup</strong>.</span></div>}
          <div className="auth-divider"><span />OR USE EMAIL<span /></div>
        </>}
        <form className="auth-form" onSubmit={isForgot ? (event) => { event.preventDefault(); handleReset(); } : handleEmail}>
          {mode === 'signup' && <label>Your name<input value={name} onChange={event => setName(event.target.value)} placeholder="Your full name" autoComplete="name" /></label>}
          <label>Email address<input value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" type="email" autoComplete="email" required /></label>
          {!isForgot && <>
            <label>Password<span className="password-field"><input value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'signup' ? 'Create a password (8+ characters)' : 'Enter your password'} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8} /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
            {mode === 'signup' && <label>Confirm password<input value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} type="password" placeholder="Re-enter your password" autoComplete="new-password" required minLength={8} /></label>}
            {mode === 'signin' && <button className="forgot-password" type="button" onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}>Forgot password?</button>}
          </>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : isForgot ? 'Send reset link' : mode === 'signup' ? 'Create account' : 'Sign in'}{!busy && <ArrowRight size={17} />}</button>
        </form>
        {isForgot ? <button className="auth-mode-link" type="button" onClick={() => { setMode('signin'); setError(''); setNotice(''); }}>Back to sign in</button> : <button className="auth-mode-link" type="button" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setNotice(''); }}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New to AppVerse? Create an account'}</button>}
        <div className="auth-demo-divider"><span />PREVIEW THE WEBSITE<span /></div>
        <button className="demo-signin-button" type="button" onClick={onDemoSignIn} disabled={busy}>Explore with a demo profile <ArrowRight size={15} /></button>
        <p className="auth-legal"><LockKeyhole size={13} /> Real account credentials are handled by Firebase Authentication. Demo preview is local to this browser and is not a registered account.</p>
      </div>
      <div className="auth-copyright">© 2026 AppVerse AI · A full-stack portfolio product</div>
    </section>
  </main>;
}

function StudioView({ onPublish, onGenerate, generating, publishing }) {
  const [form, setForm] = useState({ name: '', developer: '', category: 'Productivity', idea: '', description: '', price: 'Free' });
  const [draft, setDraft] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const update = (key, value) => { setForm(current => ({ ...current, [key]: value })); setFeedback(''); };
  const generate = async () => {
    setError(''); setFeedback('');
    if (!form.name.trim() || form.idea.trim().length < 8) {
      setError('Enter an application name and at least a short sentence describing what it does.');
      return;
    }
    const result = await onGenerate(form);
    if (!result) { setError('The listing assistant could not create a draft. Please try again.'); return; }
    setDraft(result);
    setForm(current => ({ ...current, category: result.category || current.category, description: result.description || current.description }));
    setFeedback(`Listing draft created using ${result.mode === 'llm' ? 'the configured AI model' : 'the built-in AI copilot'}. Review the copy before publishing.`);
  };
  const publish = async (event) => {
    event.preventDefault(); setError(''); setFeedback('');
    if (form.description.trim().length < 20) { setError('Add a store description of at least 20 characters. Use the AI copilot to draft one.'); return; }
    await onPublish(form);
    setFeedback('Your demo listing is published in this browser. Open Discover to view it.');
    setForm({ name: '', developer: '', category: 'Productivity', idea: '', description: '', price: 'Free' }); setDraft(null);
  };
  return <section className="studio-layout">
    <div className="studio-heading"><div className="studio-heading-icon"><Code2 size={24} /></div><div><span className="eyebrow">FOR THE PEOPLE WHO BUILD</span><h1>Developer <span>Studio</span></h1><p>Publish a polished app listing, prepare your store copy and manage your product presence in the AppVerse demo marketplace.</p></div></div>
    <div className="studio-columns">
      <form className="studio-panel" onSubmit={publish}>
        <div className="panel-heading"><div><span className="eyebrow">01 / LISTING DETAILS</span><h2>Publish an application</h2><p>Start with the essentials. You can refine assets and release information later.</p></div><span className="draft-pill">DRAFT</span></div>
        {error && <div className="inline-alert alert-error" role="alert">{error}</div>}{feedback && <div className="inline-alert alert-success" role="status"><CheckCircle2 size={16} />{feedback}</div>}
        <div className="field-grid"><label>Application name<input required maxLength={60} value={form.name} onChange={event => update('name', event.target.value)} placeholder="e.g. AppVerse AI" /></label><label>Developer / studio<input required maxLength={60} value={form.developer} onChange={event => update('developer', event.target.value)} placeholder="Your name or studio" /></label></div>
        <label>What does your app do?<textarea required minLength={8} maxLength={500} rows={4} value={form.idea} onChange={event => update('idea', event.target.value)} placeholder="Describe the problem it solves, who it helps and the main capability…" /></label>
        <div className="copilot-box"><div><span className="copilot-icon"><SparklesIcon size={17} /></span><div><strong>AI Listing Copilot</strong><small>Generate a clear category, tagline and store description.</small></div></div><button type="button" className="button button-dark" onClick={generate} disabled={generating}>{generating ? 'Creating draft…' : 'Generate listing'}<Sparkles size={15} /></button></div>
        {draft && <div className="generated-draft"><div className="generated-label"><CheckCircle2 size={14} /> AI LISTING DRAFT <span>{draft.mode === 'llm' ? 'LLM' : 'LOCAL COPILOT'}</span></div><strong>{draft.tagline}</strong><p>{draft.description}</p><ul>{(draft.highlights || []).map(item => <li key={item}><Check size={14} />{item}</li>)}</ul><small>Review and edit generated text before publishing.</small></div>}
        <div className="field-grid"><label>Category<select value={form.category} onChange={event => update('category', event.target.value)}>{CATEGORIES.slice(1).map(item => <option key={item}>{item}</option>)}</select></label><label>Pricing model<select value={form.price} onChange={event => update('price', event.target.value)}><option>Free</option><option>Freemium</option><option>Paid</option><option>Subscription</option></select></label></div>
        <div className="pricing-explainer"><strong>Free</strong> · No charge <strong>Freemium</strong> · Basic features free, paid upgrades <strong>Paid</strong> · One-time purchase <strong>Subscription</strong> · Recurring payment</div>
        <label>Store description<textarea required minLength={20} maxLength={240} rows={4} value={form.description} onChange={event => update('description', event.target.value)} placeholder="Generate a draft above, then edit your public-facing description here…" /></label>
        <button className="button button-primary publish-button" type="submit" disabled={publishing}>{publishing ? 'Publishing…' : 'Publish demo listing'}<ArrowUpRight size={16} /></button>
        <p className="form-disclaimer"><ShieldCheck size={14} /> Demo publishing only. Production releases need verified developer ownership, screenshots, a privacy policy, support details and package validation.</p>
      </form>
      <aside className="studio-aside"><div className="studio-aside-card"><div className="aside-orbit"><Sparkles size={24} /></div><span className="eyebrow">BUILT FOR DEVELOPERS</span><h3>Your product deserves<br />a thoughtful showcase.</h3><p>AppVerse Studio helps developers prepare consistent listings and understand how their products appear in the marketplace.</p><div className="aside-divider"/><div className="aside-feature"><CheckCircle2 size={16} /> Clear product positioning</div><div className="aside-feature"><CheckCircle2 size={16} /> Consistent store descriptions</div><div className="aside-feature"><CheckCircle2 size={16} /> A review-ready checklist</div></div><div className="checklist-card"><h3>Before you publish</h3>{['A clear app name and purpose', 'A verified developer identity', 'An app icon and screenshots', 'Privacy policy and support link', 'A tested package or official store URL'].map(item => <div key={item}><Check size={15} />{item}</div>)}</div></aside>
    </div>
  </section>;
}

export default function App() {
  const installState = usePwaInstall();
  const [user, setUser] = useState(null);
  const [backendProfile, setBackendProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [apps, setApps] = useState(() => {
    const published = readStorage(STORAGE.published, []);
    const custom = Array.isArray(published) ? published.map(normalizeApp) : [];
    return [...custom, ...SEED_APPS.map(normalizeApp)];
  });
  const [favorites, setFavorites] = useState([]);
  const [favoritesScope, setFavoritesScope] = useState('');
  const [favoritesSyncStatus, setFavoritesSyncStatus] = useState('local');
  const [favoritesSyncMessage, setFavoritesSyncMessage] = useState('');
  const favoriteStorageKey = getFavoritesStorageKey(STORAGE.favorites, user);
  const [view, setView] = useState('discover');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All apps');
  const [sort, setSort] = useState('featured');
  const [selectedApp, setSelectedApp] = useState(null);
  const [compare, setCompare] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [apiState, setApiState] = useState('checking');
  const [assistantMode, setAssistantMode] = useState('local');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [messages, setMessages] = useState([{ id: 'welcome', role: 'assistant', content: 'Welcome to AppVerse AI. Tell me what you are trying to do and I’ll look through the marketplace catalog for useful options. You can ask for recommendations, search by category or compare apps.', sources: [], mode: 'local-catalog-agent' }]);
  const messagesStorageKey = getFavoritesStorageKey(STORAGE.messages, user);
  const [messagesScope, setMessagesScope] = useState('');

  const completeFirebaseSignIn = useCallback((profile) => { setUser(profile); setView('discover'); }, []);
  const completeDemoSignIn = useCallback(() => { const profile = { uid: 'preview-demo-user', name: 'AppVerse Demo User', email: 'demo@appverse.local', provider: 'preview' }; writeStorage(STORAGE.previewSession, profile); setUser(profile); setView('discover'); }, []);
  const signOut = useCallback(async () => { try { window.localStorage.removeItem(STORAGE.previewSession); } catch {} try { if (auth) await firebaseSignOut(); } catch (error) { console.warn('Firebase sign-out issue:', error); } setUser(null); setBackendProfile(null); setFavorites([]); setFavoritesScope(''); setView('discover'); setMobileMenu(false); }, []);

  useEffect(() => {
    if (!firebaseConfigured || !auth) { setUser(readStorage(STORAGE.previewSession, null)); setAuthLoading(false); return undefined; }
    const unsubscribe = firebaseAuthListener((firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUserProfile(firebaseUser));
        setBackendProfile(null);
        // Enable after MySQL schema + Firebase Admin credentials have been configured.
        if (import.meta.env.VITE_SYNC_BACKEND_IDENTITY === 'true') {
          getCurrentBackendProfile(API_BASE)
            .then((profile) => setBackendProfile(profile))
            .catch((error) => {
              setBackendProfile(null);
              console.warn('[AppVerse] Backend identity sync is not ready:', error.code || error.message);
            });
        }
      } else {
        setBackendProfile(null);
        setUser(readStorage(STORAGE.previewSession, null));
      }
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setFavorites([]);
      setFavoritesScope('');
      setFavoritesSyncStatus('local');
      setFavoritesSyncMessage('');
      return undefined;
    }

    // Load the local cache immediately so the Saved Apps screen remains responsive.
    const cachedIds = normalizeFavorites(readStorage(favoriteStorageKey, []));
    setFavorites(cachedIds);
    setFavoritesScope(favoriteStorageKey);

    // Demo accounts intentionally remain browser-local and are never written to Firestore.
    if (user.provider === 'preview') {
      setFavoritesSyncStatus('local');
      setFavoritesSyncMessage('Demo profile: saved apps are stored only in this browser.');
      return undefined;
    }

    setFavoritesSyncStatus('connecting');
    setFavoritesSyncMessage('Connecting your saved apps to your AppVerse account…');
    let firstSnapshot = true;
    const unsubscribe = subscribeToCloudFavorites(user.uid, (cloudIds) => {
      if (firstSnapshot) {
        firstSnapshot = false;
        // Migrate old browser-only bookmarks once, but never merge stale local data over
        // an existing cloud collection. Firestore becomes the source of truth afterwards.
        const localIds = normalizeFavorites(readStorage(favoriteStorageKey, []));
        const initialIds = cloudIds.length === 0 ? normalizeFavorites([...localIds, ...cloudIds]) : cloudIds;
        setFavorites(initialIds);
        writeStorage(favoriteStorageKey, initialIds);
        setFavoritesSyncStatus('cloud');
        setFavoritesSyncMessage('Saved apps sync with this account across your devices.');
        if (cloudIds.length === 0 && localIds.length > 0) {
          Promise.all(localIds.map((id) => setCloudFavorite(user.uid, id, true)))
            .catch((error) => {
              console.warn('AppVerse could not migrate local bookmarks to Firestore:', error);
              setFavoritesSyncStatus('local');
              setFavoritesSyncMessage(getFavoritesSyncError(error));
            });
        }
        return;
      }

      // Subsequent snapshots come from other devices and are authoritative.
      setFavorites(normalizeFavorites(cloudIds));
      setFavoritesSyncStatus('cloud');
      setFavoritesSyncMessage('Saved apps sync with this account across your devices.');
    }, (error) => {
      console.warn('AppVerse Firestore saved-app sync is unavailable:', error);
      setFavoritesSyncStatus('local');
      setFavoritesSyncMessage(getFavoritesSyncError(error));
    });

    return unsubscribe;
  }, [favoriteStorageKey, user]);

  useEffect(() => {
    if (user && favoritesScope === favoriteStorageKey) writeStorage(favoriteStorageKey, favorites);
  }, [favoriteStorageKey, favorites, favoritesScope, user]);
  useEffect(() => { writeStorage(STORAGE.published, apps.filter(app => String(app.id).startsWith('local-'))); }, [apps]);
  useEffect(() => {
    const stored = readStorage(messagesStorageKey, []);
    const welcome = { id: 'welcome', role: 'assistant', content: 'Welcome to AppVerse AI. Tell me what you are trying to do and I’ll look through the marketplace catalog for useful options. You can ask for recommendations, search by category or compare apps.', sources: [], mode: 'local-catalog-agent' };
    setMessages(Array.isArray(stored) && stored.length ? stored : [welcome]);
    setMessagesScope(messagesStorageKey);
  }, [messagesStorageKey]);
  useEffect(() => { if (user && messagesScope === messagesStorageKey) writeStorage(messagesStorageKey, messages.slice(-30)); }, [messages, messagesScope, messagesStorageKey, user]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, [view]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(api('/api/health'), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('API offline')))
      .then(data => { setApiState(data.database === 'mysql' ? 'mysql' : 'demo'); setAssistantMode(data.ai_service === 'connected' ? 'connected' : 'local'); })
      .catch(error => { if (error.name !== 'AbortError') { setApiState('local'); setAssistantMode('local'); } });
    fetch(api('/api/apps'), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Catalog unavailable')))
      .then(data => { if (Array.isArray(data.apps) && data.apps.length) setApps(current => { const merged = new Map(current.map(item => [String(item.id), item])); data.apps.map(normalizeApp).forEach(item => merged.set(String(item.id), { ...merged.get(String(item.id)), ...item })); return [...merged.values()]; }); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const visibleApps = useMemo(() => {
    const needle = search.trim().toLowerCase();
    let result = apps.filter(app => {
      const categoryMatch = category === 'All apps' || app.category === category;
      const savedMatch = view !== 'saved' || favorites.includes(app.id);
      const searchText = [app.name, app.developer, app.category, app.description, ...(app.tags || [])].join(' ').toLowerCase();
      return categoryMatch && savedMatch && (!needle || searchText.includes(needle));
    });
    if (sort === 'rating') result = [...result].sort((a, b) => b.rating - a.rating);
    if (sort === 'name') result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'newest') result = [...result].reverse();
    return result;
  }, [apps, category, search, sort, view, favorites]);

  const savedCount = favorites.filter(id => apps.some(app => app.id === id)).length;
  const toggleSave = (id) => {
    const shouldSave = !favorites.includes(id);
    setFavorites((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    if (user && user.provider !== 'preview' && favoritesSyncStatus !== 'local') {
      setCloudFavorite(user.uid, id, shouldSave).catch((error) => {
        console.warn('AppVerse could not sync this bookmark:', error);
        setFavoritesSyncStatus('local');
        setFavoritesSyncMessage(getFavoritesSyncError(error));
      });
    }
  };
  const toggleCompare = (app) => setCompare(current => current.some(item => item.id === app.id) ? current.filter(item => item.id !== app.id) : current.length < 2 ? [...current, app] : [current[1], app]);
  const navigate = (next) => { setView(next); setMobileMenu(false); setSearch(''); setCategory('All apps'); };

  const sendMessage = async (content) => {
    const message = String(content || '').trim();
    if (!message) return;
    const userId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const replyId = `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const local = buildLocalAssistantReply(message, apps);
    setMessages(current => [...current, { id: userId, role: 'user', content: message }, { id: replyId, role: 'assistant', content: local.reply, sources: local.sources, mode: local.mode }]);
    setAssistantBusy(true);
    try {
      const history = messages.slice(-12).filter(item => item.role === 'user' || item.role === 'assistant').map(item => ({ role: item.role, content: item.content }));
      const response = await fetch(api('/api/ai/chat'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history }), signal: AbortSignal.timeout(55000)
      });
      if (!response.ok) throw new Error(`AI API returned ${response.status}`);
      const data = await response.json();
      if (data.reply) {
        setMessages(current => current.map(item => item.id === replyId ? { ...item, content: data.reply, sources: data.sources || local.sources, mode: data.mode || 'api-catalog-agent' } : item));
        if (String(data.mode || '').startsWith('gemini-')) setAssistantMode('connected');
      }
    } catch (error) {
      // The local catalog answer is already visible. Offline use remains functional.
      console.info('AppVerse assistant is using local catalog retrieval:', error.message);
    } finally { setAssistantBusy(false); }
  };

  const generateListing = async (form) => {
    setGenerating(true);
    try {
      const response = await fetch(api('/api/ai/listing'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form), signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error(`Listing API returned ${response.status}`);
      return await response.json();
    } catch (error) {
      console.info('Using built-in listing copilot:', error.message);
      return buildLocalListingDraft(form);
    } finally { setGenerating(false); }
  };

  const publishApp = async (form) => {
    setPublishing(true);
    const app = normalizeApp({
      id: `local-${Date.now()}`, name: form.name.trim(), developer: form.developer.trim(), category: form.category,
      description: form.description.trim(), rating: 0, downloads: 'New', price: form.price,
      badge: 'New listing', icon: '✦', color: 'lavender', tags: [form.category, 'New release'], platform: 'Web'
    });
    try {
      const response = await fetch(api('/api/apps'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form), signal: AbortSignal.timeout(3500) });
      if (!response.ok) throw new Error(`Publish API returned ${response.status}`);
      const data = await response.json();
      setApps(current => [normalizeApp(data.app), ...current.filter(item => item.id !== data.app.id)]);
    } catch {
      setApps(current => [app, ...current.filter(item => item.id !== app.id)]);
    } finally { setPublishing(false); }
  };

  const activeRoles = backendProfile?.roles || ['user'];
  const hasDeveloperRole = activeRoles.includes('developer') || activeRoles.includes('admin');
  const hasAdminRole = activeRoles.includes('admin');
  const navItems = [
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'saved', label: 'Saved apps', icon: Bookmark, count: savedCount },
    { id: 'updates', label: 'Updates', icon: Download },
    { id: 'assistant', label: 'AI assistant', icon: Sparkles },
    { id: 'studio', label: 'AI listing copilot', icon: Code2 },
    { id: 'developer', label: hasDeveloperRole ? 'Developer console' : 'Become a developer', icon: Code2 },
    ...(hasAdminRole ? [{ id: 'admin', label: 'Admin console', icon: ShieldCheck }] : [])
  ];

  if (authLoading) return <main className="auth-loading"><BrandMark /><span>Checking your AppVerse account…</span></main>;
  if (!user) return <><SignInView onFirebaseSignIn={completeFirebaseSignIn} onDemoSignIn={completeDemoSignIn} installState={installState} /><InstallOfferDialog installState={installState}/><InstallHelpDialog installState={installState} /></>;

  const displayName = user.name || user.email || 'AppVerse User';
  const initials = displayName.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'U';

  return <>
  <div className="app-shell">
    <header className="topbar">
      <button className="brand" type="button" onClick={() => navigate('discover')} aria-label="AppVerse home"><BrandMark /><span>appverse<span className="brand-dot">.ai</span></span></button>
      <nav className="desktop-nav" aria-label="Main navigation">{navItems.map(item => <button type="button" key={item.id} className={view === item.id ? 'nav-active' : ''} aria-current={view === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>{item.label}{item.id === 'saved' && <span className="nav-count">{item.count}</span>}</button>)}</nav>
      <div className="topbar-actions"><InstallAppButton installState={installState} compact /><span className={`connection-pill ${apiState === 'local' ? 'connection-local' : ''}`}><i />{apiState === 'mysql' ? 'Database connected' : apiState === 'demo' ? 'Demo workspace' : apiState === 'local' ? 'Local preview' : 'Checking status'}</span><div className="user-session" title={displayName}><span className="profile-chip">{initials}</span><span className="user-session-name">{displayName.split(' ')[0]}</span><button className="sign-out-button" type="button" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={15}/><span>Sign out</span></button></div><button className="mobile-menu-trigger" type="button" aria-label="Toggle navigation" onClick={() => setMobileMenu(value => !value)}>{mobileMenu ? <X size={20} /> : <Menu size={20} />}</button></div>
    </header>
    {mobileMenu && <nav className="mobile-nav" aria-label="Mobile navigation">{navItems.map(item => <button key={item.id} type="button" onClick={() => navigate(item.id)}><item.icon size={17} />{item.label}{item.id === 'saved' && <span>{item.count}</span>}</button>)}</nav>}

    {view === 'discover' && <main className="content-wrap">
      <section className="hero-section"><div className="hero-content"><div className="eyebrow hero-eyebrow"><span /> THE APP DISCOVERY PLATFORM</div><h1>Good apps make<br />great things <span>possible.</span></h1><p>Explore useful tools, discover fresh ideas and find the apps that fit the way you work, learn and create.</p><div className="hero-actions"><button className="button button-primary" type="button" onClick={() => document.getElementById('marketplace')?.scrollIntoView({ behavior: 'smooth' })}>Explore marketplace<ArrowUpRight size={17} /></button><button className="button button-quiet" type="button" onClick={() => navigate('assistant')}><Sparkles size={17} />Ask AppVerse AI</button></div><div className="hero-trust"><span className="avatar-stack"><i>U</i><i>A</i><i>M</i><i>+</i></span><span><strong>Curated for curious minds.</strong><br />Built for people who love to explore.</span></div></div>
        <div className="hero-showcase"><div className="showcase-glow"/><div className="showcase-label"><span>APPVERSE / DISCOVER</span><span>01 — 04</span></div><div className="showcase-main"><div className="showcase-symbol"><BrandMark /></div><span className="showcase-overline">A BETTER WAY TO FIND SOFTWARE</span><strong>One place.<br /><em>More possibilities.</em></strong><div className="showcase-rule"/><div className="showcase-apps"><div><AppIcon app={SEED_APPS[0]} small/><span><b>Orbit Notes</b><small>Productivity</small></span><Star size={14} fill="currentColor"/></div><div><AppIcon app={SEED_APPS[7]} small/><span><b>Code Buddy</b><small>Developer tools</small></span><Star size={14} fill="currentColor"/></div></div></div><div className="showcase-bottom"><span><Activity size={15}/> DISCOVERY, REIMAGINED</span><span>SCROLL TO EXPLORE ↓</span></div></div>
      </section>
      <section className="value-strip"><div><span className="value-icon icon-blue"><Compass size={18}/></span><span><strong>Curated discovery</strong><small>Quality over noise</small></span></div><div><span className="value-icon icon-violet"><Sparkles size={18}/></span><span><strong>AI-powered search</strong><small>Find a relevant fit</small></span></div><div><span className="value-icon icon-green"><ShieldCheck size={18}/></span><span><strong>Builder friendly</strong><small>A home for developers</small></span></div></section>
      <MarketplaceSection apps={visibleApps} allCount={apps.length} savedIds={favorites} category={category} setCategory={setCategory} search={search} setSearch={setSearch} sort={sort} setSort={setSort} onSave={toggleSave} onOpen={setSelectedApp} onCompare={toggleCompare} compare={compare} />
      <section className="category-section"><div className="section-header"><div><span className="eyebrow">BROWSE BY INTEREST</span><h2>Find your next <span>favorite.</span></h2></div><p>Great tools start with a curious question. Explore by the work you want to do.</p></div><div className="category-tiles">{[{ name: 'Productivity', icon: '✳', note: 'Plan with purpose' }, { name: 'Design', icon: '◈', note: 'Make ideas visible' }, { name: 'Education', icon: '⌘', note: 'Keep learning' }, { name: 'Games', icon: '✦', note: 'Play and explore' }, { name: 'Developer tools', icon: '</>', note: 'Build better' }].map((item, index) => <button className={`category-tile category-tile-${index}`} key={item.name} type="button" onClick={() => { setCategory(item.name); document.getElementById('marketplace')?.scrollIntoView({ behavior: 'smooth' }); }}><span className="category-tile-icon">{item.icon}</span><span><strong>{item.name}</strong><small>{item.note}</small></span><ArrowUpRight size={17}/></button>)}</div></section>
      <Footer onNavigate={navigate}/>
    </main>}

    {view === 'saved' && <main className="content-wrap inner-content"><section className="saved-heading"><div><span className="eyebrow">YOUR PERSONAL COLLECTION</span><h1>Saved <span>apps.</span></h1><p>Keep useful tools close. Sign in with the same account on another device to see your saved applications there too.</p><div className={`saved-sync-status saved-sync-${favoritesSyncStatus}`} role="status"><span className="saved-sync-dot" />{favoritesSyncMessage || (favoritesSyncStatus === 'cloud' ? 'Synced across devices' : favoritesSyncStatus === 'connecting' ? 'Connecting to cloud…' : 'Saved on this device')}</div></div><div className="saved-count-card"><Bookmark size={20}/><strong>{savedCount}</strong><span>{savedCount === 1 ? 'saved application' : 'saved applications'}</span></div></section><MarketplaceSection apps={visibleApps} allCount={savedCount} savedIds={favorites} category={category} setCategory={setCategory} search={search} setSearch={setSearch} sort={sort} setSort={setSort} onSave={toggleSave} onOpen={setSelectedApp} onCompare={toggleCompare} compare={compare} savedView />{visibleApps.length === 0 && <EmptyState icon={Bookmark} title="Your saved list is empty" description="Save an application from Discover by selecting its bookmark icon. Your collection will appear here." actionLabel="Explore applications" onAction={() => navigate('discover')} />}<Footer onNavigate={navigate}/></main>}

    {view === 'assistant' && <main className="content-wrap inner-content"><AssistantView key="assistant-view" messages={messages} onSend={sendMessage} assistantBusy={assistantBusy} serverMode={assistantMode} apps={apps} onOpenApp={setSelectedApp}/><Footer onNavigate={navigate}/></main>}

    {view === 'studio' && <main className="content-wrap inner-content"><StudioView onPublish={publishApp} onGenerate={generateListing} generating={generating} publishing={publishing}/><Footer onNavigate={navigate}/></main>}
    {view === 'updates' && <UpdatesCenterView/>}
    {view === 'developer' && (hasDeveloperRole ? <DeveloperConsoleView/> : <DeveloperAccessView/>)}
    {view === 'admin' && (hasAdminRole ? <AdminConsoleView/> : <main className="content-wrap inner-content"><EmptyState icon={ShieldCheck} title="Administrator access required" description="This area is only available to approved AppVerse administrators." actionLabel="Return to Discover" onAction={() => navigate('discover')}/></main>)}

    {compare.length > 0 && <div className="compare-dock"><div><Layers3 size={17}/><span><strong>{compare.length} / 2 selected</strong><small>{compare.map(item => item.name).join(' vs ')}</small></span></div><button type="button" className="button button-dark" onClick={() => compare.length === 2 ? setCompareOpen(true) : window.alert('Choose one more application to compare.')}>Compare now<ArrowUpRight size={15}/></button><button className="dock-close" type="button" aria-label="Clear comparison" onClick={() => setCompare([])}><X size={16}/></button></div>}
    <AppDetailsModal app={selectedApp} saved={selectedApp ? favorites.includes(selectedApp.id) : false} onSave={toggleSave} onClose={() => setSelectedApp(null)}/>
    {compareOpen && <CompareModal apps={compare} onClose={() => setCompareOpen(false)}/>} 
  </div>
  <InstallHelpDialog installState={installState}/>
  </>;
}

function MarketplaceSection({ apps, allCount, savedIds, category, setCategory, search, setSearch, sort, setSort, onSave, onOpen, onCompare, compare, savedView = false }) {
  return <section className="marketplace-section" id="marketplace"><div className="section-header marketplace-heading"><div><span className="eyebrow">{savedView ? 'BOOKMARKED BY YOU' : 'THE APPVERSE COLLECTION'}</span><h2>{savedView ? 'Your library.' : 'Explore the universe.'}</h2><p>{savedView ? 'Your saved applications, ready when you need them.' : 'Useful products, thoughtfully presented.'}</p></div><span className="result-count">{apps.length} {apps.length === 1 ? 'application' : 'applications'} {savedView ? 'saved' : 'to explore'}</span></div>
    <div className="market-controls"><label className="search-field"><Search size={18}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder={savedView ? 'Search your saved apps…' : 'Search applications, tools and categories…'}/>{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={15}/></button>}</label><label className="sort-field"><SlidersHorizontal size={16}/><select value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort applications"><option value="featured">Featured</option><option value="rating">Highest rated</option><option value="name">Name A–Z</option><option value="newest">Recently added</option></select><ChevronDown size={14}/></label></div>
    {!savedView && <div className="category-filter" role="group" aria-label="Filter applications by category">{CATEGORIES.map(item => <button type="button" key={item} className={category === item ? 'filter-active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>}
    {apps.length > 0 ? <div className="app-grid">{apps.map(app => <AppCard key={app.id} app={app} saved={savedIds.includes(app.id)} onSave={onSave} onOpen={onOpen} onCompare={onCompare} compared={compare.some(item => item.id === app.id)}/>)}</div> : null}
    {apps.length === 0 && !savedView && <EmptyState icon={Search} title="No applications found" description="Try a different search phrase or choose another category." actionLabel="Reset search" onAction={() => { setSearch(''); setCategory('All apps'); }} />}
  </section>;
}

function Footer({ onNavigate }) {
  return <footer className="site-footer"><button className="footer-brand" type="button" onClick={() => onNavigate('discover')}><BrandMark/> appverse<span>.ai</span></button><p>Discover better. Build better. © 2026 AppVerse AI.</p><span className="footer-note">A full-stack portfolio product concept</span></footer>;
}

