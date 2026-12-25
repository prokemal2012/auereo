import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Alert, Avatar, Badge, Button, ButtonGroup, Card, Checkbox, Chip, CloseButton,
  Description, Form, Input, InputOTP, Kbd, Label, Link, Modal, ProgressBar,
  SearchField, Separator, Skeleton, Spinner, Switch, TextField, Toast, toast
} from '@heroui/react';
import {
  Circles4Square as Apps, ArrowRight, Camera, Check, CircleQuestion, Clock, Code, Copy, Database,
  Display as Devices, ArrowDownToLine as Download, Gear,
  ClockArrowRotateLeft as History, House, Key, Lock, Magnifier, Person, Shield,
  ArrowRightFromSquare as SignOut, TrashBin
} from '@gravity-ui/icons';
import {AuthenticatorType} from 'appwrite';
import {account, authorizedFetch, signOutAppwrite} from './appwrite-client.js';

const page = document.body.dataset.page || 'overview';
const pages = {
  overview: ['Overview', 'Your identity and account health at a glance.', '/account', House],
  apps: ['Connected apps', 'Review the products linked to your Auereo ID.', '/apps', Apps],
  activity: ['Activity', 'A chronological record of account events.', '/activity', History],
  security: ['Security', 'Strengthen your identity and credentials.', '/security', Shield],
  sessions: ['Sessions', 'Control where your Auereo ID is signed in.', '/sessions', Devices],
  profile: ['Profile', 'Manage the personal information on your Auereo ID.', '/profile', Person],
  preferences: ['Preferences', 'Choose notifications, updates, and session defaults.', '/preferences', Gear],
  privacy: ['Privacy & data', 'Understand and export the data Auereo keeps.', '/privacy', Lock]
};
async function api(url, options = {}) {
  return authorizedFetch(url, options);
}
const relative = date => {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  return new Date(date).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
};
const formatBytes = value => value < 1024 ? `${value} B` : value < 1048576 ? `${(value / 1024).toFixed(1)} KB` : `${(value / 1048576).toFixed(2)} MB`;

function useData(loader, dependencies = []) {
  const [state, setState] = useState({loading: true, data: null, error: ''});
  const reload = async () => {
    setState(current => ({...current, loading: true, error: ''}));
    try { setState({loading: false, data: await loader(), error: ''}); }
    catch (error) { setState({loading: false, data: null, error: error.message}); }
  };
  useEffect(() => { reload(); }, dependencies);
  return {...state, reload};
}
function Loading() { return <div className="hero-skeletons" aria-label="Loading"><Skeleton className="h-36 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>; }
function ErrorState({message, retry}) { return <Alert status="danger" className="page-alert"><Alert.Indicator /><Alert.Content><Alert.Title>We couldn’t load this page</Alert.Title><Alert.Description>{message}</Alert.Description></Alert.Content><Button size="sm" variant="secondary" onPress={retry}>Try again</Button></Alert>; }
function Panel({title, description, meta, children, footer, className = ''}) {
  return <Card className={`hero-panel ${className}`}>
    {(title || description || meta) && <Card.Header className="hero-panel-header"><div><Card.Title>{title}</Card.Title>{description && <Card.Description>{description}</Card.Description>}</div>{meta && <span>{meta}</span>}</Card.Header>}
    <Card.Content>{children}</Card.Content>{footer && <Card.Footer>{footer}</Card.Footer>}
  </Card>;
}
function AvatarView({user, className = ''}) {
  const valid = /^data:image\/(png|jpeg|webp);base64,/i.test(user.avatarImage || '');
  return <Avatar className={className} color="accent" variant="soft">{valid && <Avatar.Image src={user.avatarImage} alt="" />}<Avatar.Fallback>{user.avatar}</Avatar.Fallback></Avatar>;
}
function ActivityRow({item}) { return <div className="hero-row"><span className="hero-row-icon"><History /></span><div><strong>{item.title}</strong><small>{item.detail}</small></div><time>{relative(item.at)}</time></div>; }
function StatusChip({children, warning = false}) { return <Chip className="hero-status-chip" size="sm" color={warning ? 'warning' : 'success'} variant="soft">{children}</Chip>; }

function Overview({user}) {
  const state = useData(async () => {
    const [apps, activity, sessions, security] = await Promise.all([api('/api/account/apps'), api('/api/account/activity'), api('/api/account/sessions'), api('/api/account/security')]);
    return {apps: apps.apps, activity: activity.activity, sessions: sessions.sessions, security};
  }, []);
  if (state.loading) return <Loading />;
  if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const {apps, activity, sessions, security} = state.data;
  return <div className="hero-page-stack">
    <Card variant="tertiary" className="hero-welcome"><Card.Content><div><span className="hero-kicker">ACCOUNT HEALTH</span><h2>Welcome back, {user.name.split(' ')[0]}.</h2><p>Your verified Auereo ID protects {apps.length} connected {apps.length === 1 ? 'application' : 'applications'}.</p></div><div className="hero-score-summary"><Shield /><strong>{security.score}/100</strong><Link href="/security">Review</Link></div></Card.Content></Card>
    <div className="hero-actions-grid">
      {[['Security check', 'Review protection', '/security', Shield], ['Your devices', `${sessions.length} active sessions`, '/sessions', Devices], ['App access', `${apps.length} connections`, '/apps', Apps], ['Export your data', 'Portable JSON copy', '/api/account/export', Download]].map(([title, note, href, Icon]) => <Card key={title} className="hero-action-card"><Card.Content><Icon /><div><strong>{title}</strong><small>{note}</small></div><Link aria-label={title} href={href}><ArrowRight /></Link></Card.Content></Card>)}
    </div>
    <div className="hero-overview-grid">
      <Panel title="Security score" meta={`${security.score}/100`} className="hero-score-card"><div className="hero-metric">{security.score}<small>/100</small></div><ProgressBar aria-label="Security score" value={security.score}><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><div className="hero-check-list">{security.checks.map(check => <div key={check.name}><span>{check.name}</span><StatusChip warning={!check.complete}>{check.complete ? 'Complete' : 'Action needed'}</StatusChip></div>)}</div></Panel>
      <div className="hero-overview-side"><div className="hero-stat-grid"><Panel title="Connected apps" meta="LIVE"><div className="hero-metric">{apps.length}</div><p>{apps.filter(item => item.trusted).length} trusted connections</p></Panel><Panel title="Active sessions" meta="LIVE"><div className="hero-metric">{sessions.length}</div><p>Across {new Set(sessions.map(item => item.device)).size || 1} device types</p></Panel></div><Panel title="Recent activity" meta={<Link href="/activity">Full history</Link>}>{activity.slice(0, 4).map(item => <ActivityRow key={item.id || item.at} item={item} />)}{!activity.length && <p className="hero-empty">No activity yet.</p>}</Panel></div>
    </div>
  </div>;
}

function AppsPage() {
  const state = useData(() => api('/api/account/apps'), []);
  const [busy, setBusy] = useState('');
  if (state.loading) return <Loading />;
  if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const revoke = async id => { setBusy(id); try { await api(`/api/account/apps/${id}`, {method: 'DELETE'}); toast.success('App access revoked'); await state.reload(); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  return <Panel title="Authorized applications" meta={`${state.data.apps.length} total`}>{state.data.apps.map(app => <div className="hero-row" key={app.id}><Avatar color="accent" variant="soft"><Avatar.Fallback>{app.initial}</Avatar.Fallback></Avatar><div><strong>{app.name}</strong><small>{app.access} · Last used {app.lastUsedAt ? relative(app.lastUsedAt) : 'never'}</small></div><StatusChip warning={!app.trusted}>{app.trusted ? 'Trusted' : 'Standard'}</StatusChip><Button size="sm" variant="danger" isPending={busy === app.id} onPress={() => revoke(app.id)}><TrashBin /> Revoke</Button></div>)}{!state.data.apps.length && <p className="hero-empty">No applications are connected to this Auereo ID yet.</p>}</Panel>;
}

function ActivityPage() {
  const state = useData(() => api('/api/account/activity'), []);
  const [filter, setFilter] = useState('all');
  if (state.loading) return <Loading />;
  if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const rows = state.data.activity.filter(item => filter === 'all' || item.type === filter);
  return <div className="hero-page-stack"><ButtonGroup className="hero-detached-group hero-filter-group" aria-label="Filter activity">{['all', 'login', 'security', 'verify', 'app'].map(value => <Button key={value} size="sm" variant={filter === value ? 'primary' : 'secondary'} onPress={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</Button>)}</ButtonGroup><Panel title="Account events" meta="Newest first">{rows.map(item => <ActivityRow key={item.id || item.at} item={item} />)}{!rows.length && <p className="hero-empty">No events in this category.</p>}</Panel></div>;
}

function PasswordField({name, label, minLength}) { const [shown, setShown] = useState(false); return <TextField name={name} isRequired><Label>{label}</Label><div className="hero-password"><Input fullWidth type={shown ? 'text' : 'password'} minLength={minLength} maxLength={128} autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'} /><Button size="sm" variant="ghost" isIconOnly aria-label={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(!shown)}>{shown ? '−' : '+'}</Button></div></TextField>; }
function SecurityPage() {
  const state = useData(() => api('/api/account/security'), []);
  const [busy, setBusy] = useState('');
  const [codes, setCodes] = useState([]);
  const [setup, setSetup] = useState(null);
  const [otp, setOtp] = useState('');
  if (state.loading) return <Loading />;
  if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const data = state.data;
  const runSecurity = async (kind, action) => { setBusy(kind); try { await action(); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  const toggleMfa = () => runSecurity('mfa', async () => {
    if (data.mfaEnabled) { await account.updateMFA({mfa: false}); toast.success('Two-step verification disabled'); await state.reload(); }
    else setSetup(await account.createMFAAuthenticator({type: AuthenticatorType.Totp}));
  });
  const verifyMfa = event => { event.preventDefault(); runSecurity('verify', async () => {
    await account.updateMFAAuthenticator({type: AuthenticatorType.Totp, otp});
    await account.updateMFA({mfa: true});
    setCodes((await account.createMFARecoveryCodes()).recoveryCodes || []); setSetup(null); setOtp('');
    toast.success('Two-step verification enabled'); await state.reload();
  }); };
  const recovery = () => runSecurity('codes', async () => {
    let result; try { result = await account.updateMFARecoveryCodes(); } catch { result = await account.createMFARecoveryCodes(); }
    setCodes(result.recoveryCodes || []); toast.success('New recovery codes created');
  });
  const password = event => { event.preventDefault(); const form = event.currentTarget; runSecurity('password', async () => { await api('/api/account/password', {method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form)))}); form.reset(); toast.success('Password changed'); await state.reload(); }); };
  return <div className="hero-page-stack"><Panel title="Account protection" meta={<StatusChip>{data.score}/100</StatusChip>}><div className="hero-protection"><ProgressBar aria-label="Account protection" value={data.score}><ProgressBar.Output>{data.score}</ProgressBar.Output><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><div><h3>{data.score >= 85 ? 'Strong protection' : 'More protection available'}</h3><p>{data.checks.filter(item => item.complete).length} of {data.checks.length} protections complete.</p></div></div></Panel><div className="hero-two-column"><Panel title="Security checks">{data.checks.map(item => <div className="hero-row" key={item.name}><span className="hero-row-icon">{item.complete ? <Check /> : '!'}</span><div><strong>{item.name}</strong><small>{item.complete ? 'Protection enabled' : 'Recommended action'}</small></div><StatusChip warning={!item.complete}>{item.complete ? 'Complete' : 'Review'}</StatusChip></div>)}</Panel><div className="hero-page-stack"><Panel title="Authenticator verification" description="Protect sign-ins with a rotating six-digit code." meta={<StatusChip warning={!data.mfaEnabled}>{data.mfaEnabled ? 'Active' : 'Optional'}</StatusChip>}>{setup ? <Form className="hero-form" onSubmit={verifyMfa}><Alert status="accent"><Alert.Indicator /><Alert.Content><Alert.Title>Add to your authenticator app</Alert.Title><Alert.Description>Secret: <code>{setup.secret}</code></Alert.Description></Alert.Content></Alert><InputOTP maxLength={6} value={otp} onChange={setOtp}><InputOTP.Group>{[0,1,2,3,4,5].map(index => <InputOTP.Slot key={index} index={index} />)}</InputOTP.Group></InputOTP><Button type="submit" fullWidth isPending={busy === 'verify'} isDisabled={otp.length !== 6}>Verify and enable</Button></Form> : <Button fullWidth variant={data.mfaEnabled ? 'secondary' : 'primary'} isPending={busy === 'mfa'} onPress={toggleMfa}>{data.mfaEnabled ? 'Turn off two-step verification' : 'Set up authenticator'}</Button>}</Panel><Panel title="Recovery codes" description="Keep these one-time codes offline."><Button fullWidth variant="secondary" isPending={busy === 'codes'} isDisabled={!data.mfaEnabled} onPress={recovery}>Create new recovery codes</Button>{codes.length > 0 && <div className="hero-code-grid">{codes.map(code => <Kbd key={code}>{code}</Kbd>)}</div>}</Panel></div></div><Panel title="Change password" description="Appwrite invalidates other sessions after a password change."><Form className="hero-password-grid" onSubmit={password}><PasswordField name="currentPassword" label="Current password" /><PasswordField name="newPassword" label="New password" minLength={8} /><PasswordField name="confirmPassword" label="Confirm password" minLength={8} /><Button type="submit" isPending={busy === 'password'}>Change password</Button></Form></Panel></div>;
}

function SessionsPage() {
  const state = useData(() => api('/api/account/sessions'), []); const [busy, setBusy] = useState('');
  if (state.loading) return <Loading />; if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const act = async (url, id) => { setBusy(id); try { await api(url, {method: id === 'all' ? 'POST' : 'DELETE'}); toast.success('Sessions updated'); await state.reload(); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  return <Panel title="Signed-in devices" meta="Sessions expire automatically" footer={<Button variant="secondary" isPending={busy === 'all'} onPress={() => act('/api/account/sessions/revoke-all', 'all')}>Sign out other devices</Button>}>{state.data.sessions.map(session => <div className="hero-row" key={session.id}><span className="hero-row-icon"><Devices /></span><div><strong>{session.device}{session.current ? ' · This device' : ''}</strong><small>{session.ip} · Last active {relative(session.lastSeenAt)}</small></div><StatusChip>{session.current ? 'Current' : 'Active'}</StatusChip>{!session.current && <Button size="sm" variant="danger" isPending={busy === session.id} onPress={() => act(`/api/account/sessions/${session.id}`, session.id)}>Revoke</Button>}</div>)}</Panel>;
}

const resizeImage = file => new Promise((resolve, reject) => { if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) return reject(new Error('Choose a PNG, JPEG, or WebP image under 6 MB.')); const reader = new FileReader(); reader.onerror = () => reject(new Error('The image could not be read.')); reader.onload = () => { const image = new Image(); image.onerror = () => reject(new Error('The image could not be opened.')); image.onload = () => { const canvas = document.createElement('canvas'), size = 192, source = Math.min(image.naturalWidth, image.naturalHeight); canvas.width = size; canvas.height = size; canvas.getContext('2d').drawImage(image, (image.naturalWidth - source) / 2, (image.naturalHeight - source) / 2, source, source, 0, 0, size, size); const result = canvas.toDataURL('image/jpeg', .78); if (result.length > 66000) reject(new Error('This photo remains too large after resizing.')); else resolve(result); }; image.src = reader.result; }; reader.readAsDataURL(file); });
function ProfilePage({user, setUser}) {
  const [busy, setBusy] = useState(''); const fileRef = useRef(null);
  const upload = async event => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; setBusy('photo'); try { const image = await resizeImage(file); const result = await api('/api/account/avatar', {method: 'POST', body: JSON.stringify({image})}); setUser(result.user); toast.success('Profile photo updated'); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  const remove = async () => { setBusy('photo'); try { const result = await api('/api/account/avatar', {method: 'DELETE'}); setUser(result.user); toast.success('Profile photo removed'); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  const save = async event => { event.preventDefault(); setBusy('profile'); try { const result = await api('/api/account/me', {method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)))}); setUser(result.user); toast.success('Profile saved'); } catch (error) { toast.danger(error.message); } finally { setBusy(''); } };
  const hasPhoto = /^data:image\/(png|jpeg|webp);base64,/i.test(user.avatarImage || '');
  return <div className="hero-two-column hero-profile-grid"><Panel title="Verified Auereo ID"><div className="hero-profile"><AvatarView user={user} className="hero-profile-avatar" /><div><h2>{user.name}</h2><p>Member since {new Date(user.createdAt).toLocaleDateString(undefined, {month: 'long', year: 'numeric'})}</p></div><StatusChip><Check /> Email verified</StatusChip><div className="hero-photo-actions"><input ref={fileRef} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} /><Button variant="secondary" isPending={busy === 'photo'} onPress={() => fileRef.current?.click()}><Camera /> {hasPhoto ? 'Replace photo' : 'Upload photo'}</Button>{hasPhoto && <Button className="hero-photo-delete" variant="danger" isIconOnly aria-label="Remove photo" onPress={remove}><TrashBin /></Button>}</div><Alert status="success"><Alert.Indicator /><Alert.Content><Alert.Title>Stored securely</Alert.Title><Alert.Description>Private to your Auereo ID.</Alert.Description></Alert.Content></Alert><div className="hero-account-id"><span></span><div><small>ACCOUNT ID</small><code>{user.id}</code></div><Button variant="ghost" isIconOnly aria-label="Copy account ID" onPress={() => { navigator.clipboard.writeText(user.id); toast.success('Account ID copied'); }}><Copy /></Button></div></div></Panel><Panel title="Personal information" description="Your verified email is protected."><Form className="hero-form" onSubmit={save}><TextField name="name" defaultValue={user.name} isRequired><Label>Display name</Label><Input fullWidth maxLength={80} /></TextField><TextField><Label>Email address</Label><Input fullWidth value={user.email} readOnly /></TextField><Button type="submit" fullWidth isPending={busy === 'profile'}>Save profile</Button></Form></Panel></div>;
}

function PreferencesPage() {
  const state = useData(() => api('/api/account/preferences'), []); const [values, setValues] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (state.data) setValues(state.data.preferences); }, [state.data]);
  if (state.loading || !values) return <Loading />; if (state.error) return <ErrorState message={state.error} retry={state.reload} />;
  const save = async event => { event.preventDefault(); setBusy(true); try { await api('/api/account/preferences', {method: 'PATCH', body: JSON.stringify(values)}); toast.success('Preferences saved'); } catch (error) { toast.danger(error.message); } finally { setBusy(false); } };
  const togglePreference = async (key, isSelected) => {
    const previous = values;
    const next = {...values, [key]: Boolean(isSelected)};
    setValues(next);
    try { await api('/api/account/preferences', {method: 'PATCH', body: JSON.stringify(next)}); }
    catch (error) { setValues(previous); toast.danger(error.message); }
  };
  const theme = window.AuereoTheme?.current?.() || 'system';
  return <Form className="hero-page-stack" onSubmit={save}><Panel title="Appearance" description="Choose how Auereo looks on this device."><ButtonGroup className="hero-detached-group" aria-label="Theme">{['light', 'dark', 'system'].map(choice => <Button key={choice} variant={theme === choice ? 'primary' : 'secondary'} onPress={() => { window.AuereoTheme?.apply(choice); location.reload(); }}>{choice[0].toUpperCase() + choice.slice(1)}</Button>)}</ButtonGroup></Panel><Panel title="Notifications" description="Changes are saved immediately."><div className="hero-switches">{[['securityAlerts', 'Security alerts', 'Important sign-ins and account changes.'], ['weeklyDigest', 'Weekly security digest', 'A compact account-health summary.'], ['productUpdates', 'Product updates', 'Occasional meaningful Auereo updates.']].map(([key, title, note]) => <Switch key={key} name={key} aria-label={title} isSelected={Boolean(values[key])} onChange={isSelected => togglePreference(key, isSelected)}><Switch.Content><span><Label>{title}</Label><Description>{note}</Description></span><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content></Switch>)}</div></Panel><Panel title="Remembered sign-ins" description="Choose how long a trusted browser remains signed in."><ButtonGroup className="hero-detached-group" aria-label="Remembered session duration">{[7, 30, 90].map(days => <Button key={days} variant={values.rememberDays === days ? 'primary' : 'secondary'} onPress={() => setValues(current => ({...current, rememberDays: days}))}>{days} days</Button>)}</ButtonGroup></Panel><Button type="submit" isPending={busy}>Save preferences</Button></Form>;
}

function PrivacyPage() {
  const state = useData(() => api('/api/account/storage'), []); if (state.loading) return <Loading />; if (state.error) return <ErrorState message={state.error} retry={state.reload} />; const storage = state.data.storage;
  const details = [[Lock, 'What Auereo stores', 'Appwrite Auth owns credentials and sessions. Auereo stores your verified profile, resized photo, app permissions, preferences, and bounded security activity—never raw passwords or API secrets.'], [Database, 'Storage efficiency', `Strict record limits, expiring grants, and bounded logs target ${storage.serviceTargetUsers.toLocaleString()} users inside a ${(storage.serviceBudgetBytes / 1073741824).toFixed(0)} GB budget.`], [Download, 'Portable export', 'Download a JSON copy of your profile, connected applications, preferences, and activity at any time.'], [Shield, 'Production storage', 'Production records use a private Appwrite TablesDB table with server-only access. Passwords and security tokens are handled by Appwrite Auth or stored only as one-way hashes.']];
  return <div className="hero-page-stack"><div className="hero-stat-grid"><Panel title="Your storage"><div className="hero-metric">{formatBytes(storage.usedBytes)}</div><ProgressBar aria-label="Storage used" value={storage.usedPercent}><ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track></ProgressBar><p>{storage.usedPercent}% of your compact allowance</p></Panel><Panel title="Activity retention"><div className="hero-metric">{storage.activityEntries}</div><p>Latest {storage.activityLimit} security events retained</p></Panel></div><Panel title="Your data" meta="Transparent by design"><div className="hero-privacy-grid">{details.map(([Icon, title, note]) => <Card key={title} variant="transparent"><Card.Content><span className="hero-row-icon"><Icon /></span><div><h3>{title}</h3><p>{note}</p></div></Card.Content></Card>)}</div><Separator /><Button render={props => <a {...props} href="/api/account/export" download /> }><Download /> Export my data</Button></Panel></div>;
}

function SearchModal({open, setOpen, logout}) {
  const [query, setQuery] = useState(''); const commands = useMemo(() => [...Object.entries(pages).map(([key, [title, subtitle, href, Icon]]) => ({key, title, subtitle, href, Icon})), {key: 'developers', title: 'Developer portal', subtitle: 'Projects, users, keys, and OAuth tools.', href: '/developers', Icon: Code}, {key: 'docs', title: 'API documentation', subtitle: 'SSO guides and endpoint reference.', href: '/docs', Icon: Key}, {key: 'help', title: 'Help & Q&A', subtitle: 'Answers to common account and developer questions.', href: '/help', Icon: CircleQuestion}, {key: 'terms', title: 'Terms of Service', subtitle: 'Rules for using Auereo.', href: '/terms', Icon: Key}, {key: 'privacy-policy', title: 'Privacy Policy', subtitle: 'How Auereo handles personal data.', href: '/privacy-policy', Icon: Lock}], []); const visible = commands.filter(item => `${item.title} ${item.subtitle}`.toLowerCase().includes(query.toLowerCase()));
  return <Modal><Modal.Backdrop variant="blur" isOpen={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}><Modal.Container size="lg" placement="top"><Modal.Dialog className="hero-modal hero-search-modal"><Modal.CloseTrigger /><Modal.Header><Modal.Heading>Search Auereo</Modal.Heading></Modal.Header><Modal.Body><SearchField className="hero-search-field" value={query} onChange={setQuery} autoFocus><Label>Pages and actions</Label><SearchField.Group><SearchField.SearchIcon /><SearchField.Input placeholder="Search security, profile, sessions…" /><SearchField.ClearButton /></SearchField.Group></SearchField><div className="hero-command-list">{visible.map(item => <Button key={item.key} variant="ghost" fullWidth onPress={() => location.href = item.href}><item.Icon /><span><strong>{item.title}</strong><small>{item.subtitle}</small></span><ArrowRight /></Button>)}{!visible.length && <p className="hero-empty">No results found.</p>}</div></Modal.Body><Modal.Footer><Button variant="danger" onPress={logout}><SignOut /> Sign out</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>;
}
function NotificationsModal({open, setOpen}) { const state = useData(() => open ? api('/api/account/activity') : Promise.resolve({activity: []}), [open]); return <Modal><Modal.Backdrop className="hero-notifications-backdrop" variant="blur" isOpen={open} onOpenChange={setOpen}><Modal.Container className="hero-notifications-container" size="sm" placement="center" style={{position: 'fixed', inset: 0, display: 'block', padding: 0}}><Modal.Dialog className="hero-modal hero-notifications-modal" style={{position: 'fixed', top: 12, right: 12, bottom: 12, left: 'auto', width: 'min(340px, calc(100vw - 48px))', minWidth: 0, maxWidth: '340px', height: 'auto', maxHeight: 'none', margin: 0}}><Modal.CloseTrigger /><Modal.Header><div><Modal.Heading>Notifications</Modal.Heading><Description>Unread account and security events are marked on the bell.</Description></div></Modal.Header><Modal.Body>{state.loading ? <Spinner /> : state.error ? <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{state.error}</Alert.Description></Alert.Content></Alert> : state.data.activity.length ? state.data.activity.slice(0, 10).map(item => <ActivityRow key={item.id || item.at} item={item} />) : <p className="hero-empty">You’re all caught up.</p>}</Modal.Body><Modal.Footer><Link href="/activity">View all activity <ArrowRight /></Link></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop></Modal>; }

function AccountApp() {
  const [user, setUser] = useState(null); const [error, setError] = useState(''); const [searchOpen, setSearchOpen] = useState(false); const [notificationsOpen, setNotificationsOpenState] = useState(false); const [notificationCount, setNotificationCount] = useState(0);
  const setNotificationsOpen = next => { if (next) { localStorage.setItem('auereo:notifications-read-at', String(Date.now())); setNotificationCount(0); } setNotificationsOpenState(next); };
  useEffect(() => { api('/api/account/me').then(result => setUser(result.user)).catch(error => setError(error.message)); api('/api/account/activity').then(result => { const readAt = Number(localStorage.getItem('auereo:notifications-read-at') || 0); const unread = (result.activity || []).filter(item => new Date(item.at).getTime() > readAt).length; setNotificationCount(Math.min(unread, 99)); }).catch(() => {}); const shortcut = event => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(true); } }; addEventListener('keydown', shortcut); return () => removeEventListener('keydown', shortcut); }, []);
  const logout = async () => { try { await signOutAppwrite(); location.href = '/'; } catch (error) { toast.danger(error.message); } };
  if (error) return <main className="hero-fatal"><ErrorState message={error} retry={() => location.reload()} /></main>;
  if (!user) return <main className="hero-fatal"><Spinner size="lg" /></main>;
  const Current = {overview: Overview, apps: AppsPage, activity: ActivityPage, security: SecurityPage, sessions: SessionsPage, profile: ProfilePage, preferences: PreferencesPage, privacy: PrivacyPage}[page] || Overview;
  return <><div className="hero-app-shell"><aside className="hero-sidebar"><Link className="brand" href="/account"><span className="brand-mark"></span>Auereo</Link><nav aria-label="Account navigation">{Object.entries(pages).map(([key, [title, , href, Icon]], index) => <React.Fragment key={key}>{index === 0 && <span className="hero-nav-label">WORKSPACE</span>}{index === 3 && <span className="hero-nav-label">ACCOUNT</span>}<Link className={`hero-nav-link ${page === key ? 'active' : ''}`} href={href} aria-current={page === key ? 'page' : undefined}><Icon /><span>{title}</span></Link></React.Fragment>)}</nav><Separator /><div className="hero-sidebar-user"><AvatarView user={user} /><div><strong>{user.name}</strong><small>{user.email}</small></div><Button variant="ghost" isIconOnly aria-label="Sign out" onPress={logout}><SignOut /></Button></div></aside><main className="hero-workspace"><div className="hero-topbar"><Button className="hero-search-trigger" variant="secondary" onPress={() => setSearchOpen(true)}><Magnifier /><span>Search Auereo</span><Kbd>⌘ K</Kbd></Button><div><Badge.Anchor className="hero-notification-anchor"><Button variant="secondary" isIconOnly aria-label={`Notifications${notificationCount ? `, ${notificationCount} recent events` : ''}`} onPress={() => setNotificationsOpen(true)}><Clock /></Button>{notificationCount > 0 && <Badge color="danger" size="sm">{notificationCount > 9 ? '9+' : notificationCount}</Badge>}</Badge.Anchor><Link className="hero-profile-trigger" href="/profile" aria-label="Open profile"><AvatarView user={user} /></Link></div></div><header className="hero-page-header"><div><span className="hero-kicker">{page.toUpperCase()}</span><h1>{pages[page][0]}</h1><p>{pages[page][1]}</p></div></header><section className="hero-page-content"><Current user={user} setUser={setUser} /></section></main><nav className="hero-mobile-nav" aria-label="Mobile navigation">{['overview', 'apps', 'security', 'profile'].map(key => { const [title, , href, Icon] = pages[key]; return <Link key={key} className={page === key ? 'active' : ''} href={href}><Icon /><span>{title === 'Connected apps' ? 'Apps' : title}</span></Link>; })}</nav></div><SearchModal open={searchOpen} setOpen={setSearchOpen} logout={logout} /><NotificationsModal open={notificationsOpen} setOpen={setNotificationsOpen} /><Toast.Provider placement="bottom end" width={340} maxVisibleToasts={3} /></>;
}

createRoot(document.getElementById('app')).render(<AccountApp />);
