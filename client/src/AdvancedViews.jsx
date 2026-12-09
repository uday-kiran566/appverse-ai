import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from './apiClient.js';
import {
  Activity, AlertTriangle, BarChart3, CheckCircle2, Clock3, Code2, Download,
  FileUp, LineChart, LoaderCircle, MessageSquare, Package, RefreshCw, Shield,
  ShieldCheck, Sparkles, Star, Users, XCircle, BookOpen, Trash2, ImagePlus,
  ClipboardCheck, ExternalLink
} from 'lucide-react';

const API_BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const endpoint = (path) => `${API_BASE}${path}`;

async function requestJson(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await apiFetch(endpoint(path), { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || payload.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = payload.code;
    error.details = payload.details;
    throw error;
  }
  return payload;
}

function Panel({ children, className = '' }) {
  return <section className={`v4-panel ${className}`}>{children}</section>;
}
function Metric({ icon: Icon, label, value, note }) {
  return <Panel className="v4-metric"><span className="v4-metric-icon"><Icon size={18}/></span><span className="v4-metric-label">{label}</span><strong>{value ?? 'â€”'}</strong><small>{note}</small></Panel>;
}
function Status({ value }) {
  const key = String(value || 'unknown').toLowerCase();
  return <span className={`v4-status status-${key.replace(/[^a-z0-9-]/g, '-')}`}>{String(value || 'Unknown').replaceAll('_', ' ')}</span>;
}
function Message({ message, type = 'info' }) {
  if (!message) return null;
  return <div className={`v4-message v4-message-${type}`} role={type === 'error' ? 'alert' : 'status'}>{type === 'error' ? <AlertTriangle size={16}/> : <CheckCircle2 size={16}/>}<span>{message}</span></div>;
}
function PageHeader({ eyebrow, title, description, icon: Icon = Activity, action }) {
  return <div className="v4-page-header"><div className="v4-page-icon"><Icon size={24}/></div><div className="v4-page-copy"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}
function MiniBars({ rows = [] }) {
  const max = Math.max(1, ...rows.map(row => Number(row.downloads || 0)));
  if (!rows.length) return <div className="v4-chart-empty">Download history will appear here after tracked downloads.</div>;
  return <div className="v4-bars" aria-label="Monthly download chart">{rows.map(row => <div className="v4-bar-item" key={row.month}><div className="v4-bar-track"><span style={{ height: `${Math.max(5, Number(row.downloads || 0) / max * 100)}%` }}/></div><small>{String(row.month).slice(5)}</small><b>{Number(row.downloads || 0).toLocaleString()}</b></div>)}</div>;
}

export function DeveloperAccessView() {
  const [reason, setReason] = useState('I want to publish and maintain applications on AppVerse, provide release updates, and support users with accurate product information.');
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try { const data = await requestJson('/api/v1/auth/developer-requests/me'); setRequests(data.requests || []); }
    catch (e) { if (e.status !== 404) setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const data = await requestJson('/api/v1/auth/developer-requests', { method: 'POST', body: JSON.stringify({ reason }) }); setNotice(data.message || 'Developer access request submitted.'); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <main className="content-wrap inner-content v4-page"><PageHeader eyebrow="BUILD ON APPVERSE" title="Become a developer" description="Request developer access to publish applications, manage releases and view product analytics." icon={Code2}/><div className="v4-two-column"><Panel><h2>Request developer access</h2><p className="v4-muted">Your request is reviewed by an AppVerse administrator. You will receive the Developer role after approval.</p><form className="v4-form" onSubmit={submit}><label>Why do you want to become a developer?<textarea minLength={20} maxLength={1200} rows={5} value={reason} onChange={e => setReason(e.target.value)} required/></label><button className="button button-primary" disabled={busy || reason.trim().length < 20}>{busy ? 'Submittingâ€¦' : 'Submit developer request'}</button></form><Message message={error} type="error"/><Message message={notice}/></Panel><Panel><h2>Request history</h2>{requests.length ? <div className="v4-list">{requests.map(item => <div className="v4-list-row" key={item.id}><div><strong>Developer access request</strong><small>{new Date(item.requested_at).toLocaleString()}</small>{item.review_note && <p>{item.review_note}</p>}</div><Status value={item.status}/></div>)}</div> : <div className="v4-empty"><Clock3 size={24}/><strong>No requests yet</strong><span>Your submitted request history will appear here.</span></div>}</Panel></div></main>;
}

export function DeveloperConsoleView() {
  const [metrics, setMetrics] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [forecast, setForecast] = useState(null);
  const [form, setForm] = useState({ name: '', category: 'Productivity', description: '', price: 'Free', priceAmount: '', currency: 'INR', platforms: 'Android', versionName: '1.0.0', versionCode: '1', releaseNotes: 'Initial release', packageUrl: '', websiteUrl: '', privacyPolicyUrl: '', supportUrl: '' });
  const [releaseForm, setReleaseForm] = useState({ appId: '', versionName: '', versionCode: '', releaseNotes: '', packageUrl: '', checksumSha256: '', releaseChannel: 'stable', mandatoryUpdate: false });
  const [releaseFile, setReleaseFile] = useState(null);
  const [assetForm, setAssetForm] = useState({ appId: '', assetType: 'screenshot', assetUrl: '', altText: '', sortOrder: '0' });
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [analyticsData, appData] = await Promise.all([requestJson('/api/v1/developer/analytics'), requestJson('/api/v1/developer/apps')]);
      setMetrics(analyticsData.metrics || {}); setMonthly(analyticsData.monthlyDownloads || []); setApps(appData.apps || []);
      if (!releaseForm.appId && appData.apps?.length) setReleaseForm(current => ({ ...current, appId: appData.apps[0].public_id }));
      if (!assetForm.appId && appData.apps?.length) setAssetForm(current => ({ ...current, appId: appData.apps[0].public_id }));
    } catch (e) { setError(e.message || 'Could not load developer data. Confirm your Developer role, Firebase Admin setup and MySQL migrations.'); }
    finally { setLoading(false); }
  }, [releaseForm.appId, assetForm.appId]);
  useEffect(() => { refresh(); }, [refresh]);
  const updateForm = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const updateRelease = (key, value) => setReleaseForm(current => ({ ...current, [key]: value }));
  const updateAsset = (key, value) => setAssetForm(current => ({ ...current, [key]: value }));
  const createApp = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const payload = { ...form, priceAmount: form.priceAmount ? Number(form.priceAmount) : null, versionCode: Number(form.versionCode) };
      const result = await requestJson('/api/v1/apps', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(`${result.message} Application ID: ${result.applicationId}`);
      setForm({ name: '', category: 'Productivity', description: '', price: 'Free', priceAmount: '', currency: 'INR', platforms: 'Android', versionName: '1.0.0', versionCode: '1', releaseNotes: 'Initial release', packageUrl: '', websiteUrl: '', privacyPolicyUrl: '', supportUrl: '' });
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };
  const submitRelease = async (event) => {
    event.preventDefault(); if (!releaseForm.appId) return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (!releaseFile) throw new Error('Choose an APK file before submitting this release.');
      const upload = new FormData();
      upload.append('file', releaseFile);
      upload.append('versionName', releaseForm.versionName);
      upload.append('versionCode', releaseForm.versionCode);
      const uploaded = await requestJson(`/api/v1/apps/${encodeURIComponent(releaseForm.appId)}/package-upload`, { method: 'POST', body: upload });
      const result = await requestJson(`/api/v1/apps/${encodeURIComponent(releaseForm.appId)}/versions`, {
        method: 'POST',
        body: JSON.stringify({
          ...releaseForm,
          versionCode: Number(releaseForm.versionCode),
          packageUrl: uploaded.packageUrl,
          checksumSha256: uploaded.checksumSha256
        })
      });
      setNotice(`${result.message} APK uploaded successfully. SHA-256: ${uploaded.checksumSha256}`);
      setReleaseFile(null);
      setReleaseForm(current => ({ ...current, versionName: '', versionCode: '', releaseNotes: '', packageUrl: '', checksumSha256: '' }));
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };
  const submitAsset = async (event) => {
    event.preventDefault();
    if (!assetForm.appId) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await requestJson(`/api/v1/apps/${encodeURIComponent(assetForm.appId)}/assets`, {
        method: 'POST', body: JSON.stringify({ ...assetForm, sortOrder: Number(assetForm.sortOrder || 0) })
      });
      setNotice(result.message || 'Application media added.');
      setAssetForm(current => ({ ...current, assetUrl: '', altText: '', sortOrder: '0' }));
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };
  const loadForecast = async (appId) => {
    setError(''); setForecast(null);
    try { setForecast(await requestJson(`/api/v1/developer/apps/${encodeURIComponent(appId)}/forecast`)); }
    catch (e) { setError(e.message); }
  };
  return <main className="content-wrap inner-content v4-page"><PageHeader eyebrow="DEVELOPER WORKSPACE" title="Developer console" description="Publish applications, submit releases, monitor downloads and inspect six-month performance projections." icon={Code2} action={<button className="button button-secondary" onClick={refresh} disabled={loading}><RefreshCw size={15}/> Refresh</button>}/><Message message={error} type="error"/><Message message={notice}/>
    <div className="v4-metrics-grid"><Metric icon={Package} label="Published apps" value={metrics?.published_apps ?? 'â€”'} note="Approved marketplace listings"/><Metric icon={Download} label="Tracked downloads" value={Number(metrics?.total_downloads || 0).toLocaleString()} note="Recorded download events"/><Metric icon={Activity} label="Average rating" value={Number(metrics?.average_rating || 0).toFixed(2)} note="Across published applications"/><Metric icon={BarChart3} label="Estimated catalog value" value={`${Number(metrics?.estimated_gross_catalog_value || 0).toLocaleString()} ${'INR'}`} note="Not payment-settled revenue"/></div>
    <div className="v4-two-column"><Panel><div className="v4-panel-heading"><div><h2>Download activity</h2><p>Tracked downloads over the last six months.</p></div><LineChart size={20}/></div><MiniBars rows={monthly}/></Panel><Panel><h2>My applications</h2>{loading ? <div className="v4-loading"><LoaderCircle className="spin"/> Loading applicationsâ€¦</div> : apps.length ? <div className="v4-list">{apps.map(item => <div className="v4-list-row" key={item.public_id}><div><strong>{item.name}</strong><small>{item.category_name} Â· {item.latest_version || 'No version'} Â· {Number(item.download_count || 0).toLocaleString()} downloads</small></div><Status value={item.status}/><button className="v4-icon-action" title="Forecast" onClick={() => loadForecast(item.public_id)}><LineChart size={16}/></button></div>)}</div> : <div className="v4-empty"><Package size={24}/><strong>No developer apps yet</strong><span>Submit your first listing below.</span></div>}</Panel></div>
    {forecast && <Panel className="v4-forecast"><div className="v4-panel-heading"><div><span className="eyebrow">SIX-MONTH OUTLOOK</span><h2>Download forecast</h2></div><button className="v4-icon-action" onClick={() => setForecast(null)}><XCircle size={18}/></button></div><p>{forecast.insight}</p><div className="v4-forecast-grid">{(forecast.forecast || []).map(row => <div key={row.month}><small>{row.month}</small><strong>{Number(row.predictedDownloads).toLocaleString()}</strong><span>projected downloads</span></div>)}</div><small className="v4-muted">Statistical linear-trend baseline; not a guaranteed outcome.</small></Panel>}
    <div className="v4-two-column v4-forms-row"><Panel><h2>Publish a new application</h2><p className="v4-muted">New listings enter admin review before appearing publicly.</p><form className="v4-form" onSubmit={createApp}><div className="v4-form-grid"><label>Application name<input value={form.name} onChange={e => updateForm('name', e.target.value)} required minLength={2} maxLength={120}/></label><label>Category<select value={form.category} onChange={e => updateForm('category', e.target.value)}>{['Productivity','Games','Design','Music','Finance','Travel','Education','Developer tools','Health & Fitness','Utilities','Social'].map(v => <option key={v}>{v}</option>)}</select></label></div><label>Description<textarea rows={3} value={form.description} onChange={e => updateForm('description', e.target.value)} required minLength={30} maxLength={500}/></label><div className="v4-form-grid"><label>Pricing model<select value={form.price} onChange={e => updateForm('price', e.target.value)}>{['Free','Freemium','Paid','Subscription'].map(v => <option key={v}>{v}</option>)}</select></label><label>Price amount<input type="number" min="0" step="0.01" value={form.priceAmount} onChange={e => updateForm('priceAmount', e.target.value)} placeholder="0.00"/></label></div><div className="v4-form-grid"><label>Platforms<input value={form.platforms} onChange={e => updateForm('platforms', e.target.value)} placeholder="Android, Web"/></label><label>Initial version<input value={form.versionName} onChange={e => updateForm('versionName', e.target.value)} required pattern="[0-9]+(\.[0-9]+){0,3}"/></label></div><div className="v4-form-grid"><label>Version code<input type="number" min="1" value={form.versionCode} onChange={e => updateForm('versionCode', e.target.value)} required/></label><label>Release package URL (HTTPS)<input type="url" value={form.packageUrl} onChange={e => updateForm('packageUrl', e.target.value)} placeholder="https://storage.example.com/app.apk"/></label></div><label>Release notes<textarea rows={2} value={form.releaseNotes} onChange={e => updateForm('releaseNotes', e.target.value)}/></label><div className="v4-form-grid"><label>Website URL<input type="url" value={form.websiteUrl} onChange={e => updateForm('websiteUrl', e.target.value)}/></label><label>Privacy policy URL<input type="url" value={form.privacyPolicyUrl} onChange={e => updateForm('privacyPolicyUrl', e.target.value)}/></label></div><label>Support URL<input type="url" value={form.supportUrl} onChange={e => updateForm('supportUrl', e.target.value)}/></label><button className="button button-primary" disabled={saving}>{saving ? 'Submittingâ€¦' : 'Submit for admin review'} <FileUp size={16}/></button></form></Panel>
      <Panel><h2>Publish an application update</h2><p className="v4-muted">Version codes must increase. Approved releases appear in users' Update Center.</p><form className="v4-form" onSubmit={submitRelease}><label>Application<select value={releaseForm.appId} onChange={e => updateRelease('appId', e.target.value)} required><option value="">Select an app</option>{apps.map(item => <option key={item.public_id} value={item.public_id}>{item.name}</option>)}</select></label><div className="v4-form-grid"><label>Version name<input value={releaseForm.versionName} onChange={e => updateRelease('versionName', e.target.value)} placeholder="1.1.0" pattern="[0-9]+(\.[0-9]+){0,3}" required/></label><label>Version code<input type="number" min="1" value={releaseForm.versionCode} onChange={e => updateRelease('versionCode', e.target.value)} required/></label></div><label>Release notes<textarea rows={4} minLength={5} value={releaseForm.releaseNotes} onChange={e => updateRelease('releaseNotes', e.target.value)} required/></label><label>Android APK file<input type="file" accept=".apk,application/vnd.android.package-archive" onChange={e => setReleaseFile(e.target.files?.[0] || null)} required/><small>{releaseFile ? `${releaseFile.name} (${(releaseFile.size / 1048576).toFixed(1)} MB)` : "Choose an APK file, maximum 100 MB."}</small></label><label>SHA-256 checksum<input value={releaseForm.checksumSha256} onChange={e => updateRelease('checksumSha256', e.target.value)} maxLength={64} pattern="[a-fA-F0-9]{64}" placeholder="Optional 64-character checksum"/></label><label>Release channel<select value={releaseForm.releaseChannel} onChange={e => updateRelease('releaseChannel', e.target.value)}><option value="stable">Stable</option><option value="beta">Beta</option></select></label><label className="v4-checkbox"><input type="checkbox" checked={releaseForm.mandatoryUpdate} onChange={e => updateRelease('mandatoryUpdate', e.target.checked)}/> Mark as mandatory update</label><button className="button button-dark" disabled={saving || !releaseForm.appId}>{saving ? 'Submittingâ€¦' : 'Submit version update'} <Package size={16}/></button></form></Panel></div>
    <Panel className="v4-asset-panel"><div className="v4-panel-heading"><div><h2>Application media</h2><p>Add public HTTPS URLs for app icons, banners and screenshots. Binary hosting is configured separately.</p></div><ImagePlus size={20}/></div><form className="v4-form" onSubmit={submitAsset}><div className="v4-form-grid"><label>Application<select value={assetForm.appId} onChange={e => updateAsset('appId', e.target.value)} required><option value="">Select an app</option>{apps.map(item => <option key={item.public_id} value={item.public_id}>{item.name}</option>)}</select></label><label>Media type<select value={assetForm.assetType} onChange={e => updateAsset('assetType', e.target.value)}><option value="icon">App icon</option><option value="banner">Banner</option><option value="screenshot">Screenshot</option></select></label></div><label>Public HTTPS image URL<input type="url" value={assetForm.assetUrl} onChange={e => updateAsset('assetUrl', e.target.value)} placeholder="https://cdn.example.com/app-screenshot.png" required/></label><div className="v4-form-grid"><label>Alt text<input value={assetForm.altText} onChange={e => updateAsset('altText', e.target.value)} maxLength={255} placeholder="Describe the image"/></label><label>Display order<input type="number" min="0" value={assetForm.sortOrder} onChange={e => updateAsset('sortOrder', e.target.value)}/></label></div><button className="button button-secondary" disabled={saving || !assetForm.appId}>{saving ? 'Savingâ€¦' : 'Add app media'} <ImagePlus size={15}/></button></form></Panel>
  </main>;
}

export function UpdatesCenterView() {
  const [updates, setUpdates] = useState([]);
  const [pendingUpdate, setPendingUpdate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => { setLoading(true); setError(''); try { const data = await requestJson('/api/v1/updates'); setUpdates(data.updates || []); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const updateApp = async (item) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await requestJson(`/api/v1/apps/${encodeURIComponent(item.public_id)}/update`, { method: 'POST', body: JSON.stringify({ versionCode: Number(item.version_code) }) });
      setPendingUpdate(result);
      setNotice('The update package is ready. Open it on your device, complete the installation, then confirm to update your AppVerse installation record.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const confirmUpdate = async () => {
    if (!pendingUpdate?.app || !pendingUpdate?.versionCode) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await requestJson(`/api/v1/apps/${encodeURIComponent(pendingUpdate.app)}/update/complete`, { method: 'POST', body: JSON.stringify({ versionCode: Number(pendingUpdate.versionCode) }) });
      setNotice(result.message || 'Installed version updated.'); setPendingUpdate(null); await refresh();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <main className="content-wrap inner-content v4-page"><PageHeader eyebrow="YOUR APPLICATION LIBRARY" title="Update center" description="See new versions for applications you have installed and review each release note." icon={RefreshCw} action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={15}/> Refresh</button>}/><Message message={error} type="error"/><Message message={notice}/>{pendingUpdate && <Panel className="v4-pending-update"><h2>Update ready to install</h2><p>{pendingUpdate.version} is ready. Download the package and complete the installation on your device.</p><div className="v4-actions"><a className="button button-secondary" href={pendingUpdate.packageUrl} target="_blank" rel="noreferrer">Open update package <ExternalLink size={14}/></a><button className="button button-primary" onClick={confirmUpdate} disabled={busy}>I finished installing <CheckCircle2 size={15}/></button></div><small className="v4-muted">AppVerse cannot silently install Android packages. Only confirm after the device installation succeeds.</small></Panel>}{loading ? <div className="v4-loading"><LoaderCircle className="spin"/> Checking for updatesâ€¦</div> : updates.length ? <div className="v4-update-grid">{updates.map(item => <Panel key={item.public_id} className="v4-update-card"><div className="v4-app-heading"><span className="v4-app-glyph">{item.icon_text || 'âœ¦'}</span><div><h3>{item.name}</h3><small>{item.installed_version} â†’ {item.latest_version}</small></div><Status value={item.mandatory_update ? 'mandatory' : 'available'}/></div><p>{item.release_notes || 'New version available.'}</p><button className="button button-primary" onClick={() => updateApp(item)} disabled={!item.package_url || busy}><Download size={15}/>{item.package_url ? 'Prepare update' : 'Package URL unavailable'}</button></Panel>)}</div> : <Panel className="v4-empty"><CheckCircle2 size={30}/><strong>You're up to date</strong><span>Installed applications with newer approved releases will appear here.</span></Panel>}</main>;
}

export function AdminConsoleView() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [apps, setApps] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [versions, setVersions] = useState([]);
  const [users, setUsers] = useState([]);
  const [sentiment, setSentiment] = useState([]);
  const [developerRequests, setDeveloperRequests] = useState([]);
  const [ragDocuments, setRagDocuments] = useState([]);
  const [ragForm, setRagForm] = useState({ title: '', sourceRef: '', applicationId: '', content: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [o, a, r, u, s, d, v, kb] = await Promise.all([
        requestJson('/api/v1/admin/overview'), requestJson('/api/v1/admin/apps?status=in_review'),
        requestJson('/api/v1/admin/reviews?status=pending'), requestJson('/api/v1/admin/users?limit=50'),
        requestJson('/api/v1/admin/sentiment'), requestJson('/api/v1/admin/developer-requests?status=pending'),
        requestJson('/api/v1/admin/versions?status=in_review'), requestJson('/api/v1/admin/rag-documents')
      ]);
      setOverview(o.metrics || {}); setApps(a.apps || []); setReviews(r.reviews || []); setUsers(u.users || []); setSentiment(s.analysis || []); setDeveloperRequests(d.requests || []); setVersions(v.versions || []); setRagDocuments(kb.documents || []);
    } catch (e) { setError(e.message || 'Admin endpoints require an active Admin role, Firebase Admin credentials and MySQL migrations.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const decideApp = async (id, decision) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/apps/${encodeURIComponent(id)}/moderation`, { method: 'PATCH', body: JSON.stringify({ decision }) }); setNotice(`Application ${decision}d.`); await refresh(); } catch (e) { setError(e.message); } };
  const decideReview = async (id, status) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/reviews/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`Review ${status}.`); await refresh(); } catch (e) { setError(e.message); } };
  const setRole = async (user, role) => { setError(''); setNotice(''); try { const roles = new Set(user.roles || ['user']); roles.add('user'); if (role === 'developer' || role === 'admin') roles.add(role); await requestJson(`/api/v1/admin/users/${user.id}/roles`, { method: 'PATCH', body: JSON.stringify({ roles: [...roles] }) }); setNotice(`Updated roles for ${user.email}.`); await refresh(); } catch (e) { setError(e.message); } };
  const decideDeveloperRequest = async (requestId, decision) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/developer-requests/${requestId}`, { method: 'PATCH', body: JSON.stringify({ decision }) }); setNotice(`Developer request ${decision}.`); await refresh(); } catch (e) { setError(e.message); } };
  const setAccountStatus = async (user, status) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`Account ${status}.`); await refresh(); } catch (e) { setError(e.message); } };
  const decideVersion = async (versionId, decision) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/versions/${versionId}/moderation`, { method: 'PATCH', body: JSON.stringify({ decision }) }); setNotice(`Release ${decision}d.`); await refresh(); } catch (e) { setError(e.message); } };
  const ingestKnowledge = async (event) => { event.preventDefault(); setSaving(true); setError(''); setNotice(''); try { const result = await requestJson('/api/v1/admin/rag-documents', { method: 'POST', body: JSON.stringify(ragForm) }); setNotice(`Knowledge document indexed into ${result.chunks} retrieval chunks.`); setRagForm({ title: '', sourceRef: '', applicationId: '', content: '' }); await refresh(); } catch (e) { setError(e.message); } finally { setSaving(false); } };
  const deleteKnowledge = async (id) => { setError(''); setNotice(''); try { await requestJson(`/api/v1/admin/rag-documents/${id}`, { method: 'DELETE' }); setNotice('Knowledge chunk deleted.'); await refresh(); } catch (e) { setError(e.message); } };
  const metrics = overview || {};
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'developer-requests', label: `Developer requests (${developerRequests.length})` },
    { id: 'apps', label: `Apps (${apps.length})` },
    { id: 'versions', label: `Releases (${versions.length})` },
    { id: 'reviews', label: `Reviews (${reviews.length})` },
    { id: 'users', label: 'Users & roles' },
    { id: 'knowledge', label: `AI knowledge (${ragDocuments.length})` }
  ];
  return <main className="content-wrap inner-content v4-page"><PageHeader eyebrow="PLATFORM OPERATIONS" title="Admin console" description="Moderate app listings and versions, manage accounts, review sentiment and curate the AI knowledge base." icon={Shield} action={<button className="button button-secondary" onClick={refresh} disabled={loading}><RefreshCw size={15}/> Refresh</button>}/><Message message={error} type="error"/><Message message={notice}/>
    <div className="v4-tabs">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}</div>
    {loading ? <div className="v4-loading"><LoaderCircle className="spin"/> Loading admin workspaceâ€¦</div> : <>
      {tab === 'overview' && <><div className="v4-metrics-grid"><Metric icon={Users} label="Registered users" value={metrics.users ?? 0} note="Firebase identities synced to MySQL"/><Metric icon={Package} label="Published apps" value={metrics.published_apps ?? 0} note={`${metrics.apps_pending_review || 0} pending review`}/><Metric icon={Download} label="Tracked downloads" value={Number(metrics.downloads || 0).toLocaleString()} note="Marketplace download events"/><Metric icon={MessageSquare} label="Reviews pending" value={metrics.reviews_pending ?? 0} note={`${metrics.developers || 0} developer accounts`}/></div><Panel><h2>Published review sentiment</h2><div className="v4-sentiment-grid">{sentiment.length ? sentiment.map(item => <div key={item.sentiment_label}><span className={`sentiment-dot sentiment-${item.sentiment_label}`}/><strong>{item.sentiment_label}</strong><b>{item.total}</b><small>Average model score {Number(item.average_score || 0).toFixed(2)}</small></div>) : <p className="v4-muted">No published review analysis yet.</p>}</div></Panel></>}
      {tab === 'developer-requests' && <Panel><h2>Developer access requests</h2>{developerRequests.length ? <div className="v4-list">{developerRequests.map(item => <article className="v4-moderation-item" key={item.id}><div><strong>{item.full_name} Â· {item.email}</strong><small>Requested {new Date(item.requested_at).toLocaleString()}</small><p>{item.reason}</p></div><div className="v4-actions"><button className="button button-primary" onClick={() => decideDeveloperRequest(item.id, 'approved')}><CheckCircle2 size={15}/> Approve</button><button className="button button-danger" onClick={() => decideDeveloperRequest(item.id, 'rejected')}><XCircle size={15}/> Reject</button></div></article>)}</div> : <div className="v4-empty"><CheckCircle2 size={24}/><strong>No pending developer requests</strong></div>}</Panel>}
      {tab === 'apps' && <Panel><h2>Application moderation queue</h2>{apps.length ? <div className="v4-list">{apps.map(item => <article className="v4-moderation-item" key={item.public_id}><div><strong>{item.name}</strong><small>{item.category_name} Â· {item.developer_name}</small><p>{item.description}</p><Status value={item.status}/></div><div className="v4-actions"><button className="button button-primary" onClick={() => decideApp(item.public_id, 'approve')}><CheckCircle2 size={15}/> Approve</button><button className="button button-danger" onClick={() => decideApp(item.public_id, 'reject')}><XCircle size={15}/> Reject</button></div></article>)}</div> : <div className="v4-empty"><CheckCircle2 size={24}/><strong>No pending application reviews</strong></div>}</Panel>}
      {tab === 'versions' && <Panel><h2>Version release moderation</h2><p className="v4-muted">Approve or reject new releases submitted by developers. Approved versions appear in application history and the Update Center.</p>{versions.length ? <div className="v4-list">{versions.map(item => <article className="v4-moderation-item" key={item.id}><div><strong>{item.app_name} Â· {item.version_name} (code {item.version_code})</strong><small>{item.developer_name} Â· {item.release_channel} Â· {item.mandatory_update ? 'Mandatory update' : 'Optional update'}</small><p>{item.release_notes}</p>{item.package_url && <a href={item.package_url} target="_blank" rel="noreferrer">Review package <ExternalLink size={13}/></a>}<Status value={item.status}/></div><div className="v4-actions"><button className="button button-primary" onClick={() => decideVersion(item.id, 'approve')}><CheckCircle2 size={15}/> Approve</button><button className="button button-danger" onClick={() => decideVersion(item.id, 'reject')}><XCircle size={15}/> Reject</button></div></article>)}</div> : <div className="v4-empty"><CheckCircle2 size={24}/><strong>No releases awaiting review</strong></div>}</Panel>}
      {tab === 'reviews' && <Panel><h2>User review moderation</h2>{reviews.length ? <div className="v4-list">{reviews.map(item => <article className="v4-moderation-item" key={item.id}><div><strong>{item.app_name} Â· {item.rating}/5 <span className="sentiment-inline">{item.sentiment_label}</span></strong><small>{item.full_name || item.email || 'AppVerse user'} Â· {new Date(item.created_at).toLocaleString()}</small><p>{item.comment}</p>{item.moderation_reason && <small>{item.moderation_reason}</small>}</div><div className="v4-actions"><button className="button button-primary" onClick={() => decideReview(item.id, 'published')}><CheckCircle2 size={15}/> Publish</button><button className="button button-danger" onClick={() => decideReview(item.id, 'hidden')}><XCircle size={15}/> Hide</button></div></article>)}</div> : <div className="v4-empty"><CheckCircle2 size={24}/><strong>No pending reviews</strong></div>}</Panel>}
      {tab === 'users' && <Panel><h2>Account and role management</h2>{users.length ? <div className="v4-list">{users.map(user => <div className="v4-list-row v4-user-row" key={user.id}><div><strong>{user.full_name}</strong><small>{user.email} Â· {user.account_status}</small><div className="v4-role-list">{(user.roles || []).map(role => <Status key={role} value={role}/>)}</div></div><div className="v4-actions"><button className="button button-secondary" disabled={(user.roles || []).includes('developer')} onClick={() => setRole(user, 'developer')}>Grant Developer</button><button className="button button-dark" disabled={(user.roles || []).includes('admin')} onClick={() => setRole(user, 'admin')}>Grant Admin</button><button className="button button-danger" disabled={user.account_status === 'suspended'} onClick={() => setAccountStatus(user, 'suspended')}>Suspend</button><button className="button button-secondary" disabled={user.account_status === 'active'} onClick={() => setAccountStatus(user, 'active')}>Restore</button></div></div>)}</div> : <div className="v4-empty"><Users size={24}/><strong>No users found</strong></div>}</Panel>}
      {tab === 'knowledge' && <div className="v4-two-column"><Panel><h2>Ingest AI knowledge</h2><p className="v4-muted">Add app documentation, product guides, FAQs and release information. The RAG service chunks and retrieves this content for the assistant.</p><form className="v4-form" onSubmit={ingestKnowledge}><label>Document title<input value={ragForm.title} onChange={e => setRagForm(current => ({ ...current, title: e.target.value }))} minLength={3} maxLength={180} required/></label><label>Source reference (optional)<input value={ragForm.sourceRef} onChange={e => setRagForm(current => ({ ...current, sourceRef: e.target.value }))} maxLength={255} placeholder="https://docs.example.com/guide"/></label><label>Linked application ID (optional)<input value={ragForm.applicationId} onChange={e => setRagForm(current => ({ ...current, applicationId: e.target.value }))} placeholder="app-public-id"/></label><label>Document content<textarea rows={8} value={ragForm.content} onChange={e => setRagForm(current => ({ ...current, content: e.target.value }))} minLength={40} maxLength={60000} required/></label><button className="button button-primary" disabled={saving}>{saving ? 'Indexingâ€¦' : 'Add to AI knowledge base'} <BookOpen size={15}/></button></form></Panel><Panel><h2>Indexed knowledge chunks</h2>{ragDocuments.length ? <div className="v4-list">{ragDocuments.map(doc => <article className="v4-moderation-item" key={doc.id}><div><strong>{doc.title || doc.source_ref || `Knowledge #${doc.id}`}</strong><small>Chunk {doc.chunk_index || 1} Â· {doc.source_type} Â· {new Date(doc.indexed_at).toLocaleString()}</small><p>{doc.excerpt}</p></div><button className="button button-danger" onClick={() => deleteKnowledge(doc.id)} aria-label="Delete knowledge chunk"><Trash2 size={15}/> Delete</button></article>)}</div> : <div className="v4-empty"><BookOpen size={24}/><strong>No knowledge documents yet</strong><span>Ingest documentation to ground AppVerse AI answers.</span></div>}</Panel></div>}
    </>}
  </main>;
}


