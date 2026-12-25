import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { randomBytes, randomInt, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import {Account as AppwriteAccount, Client as AppwriteClient, Query as AppwriteQuery, TablesDB as AppwriteTablesDB} from 'node-appwrite';

function loadLocalEnvironment() {
  for (const filename of ['.env.local', '.env']) {
    try {
      const source = readFileSync(resolve(process.cwd(), filename), 'utf8');
      for (const rawLine of source.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const separator = line.indexOf('=');
        if (separator < 1) continue;
        const name = line.slice(0, separator).trim();
        if (!/^[A-Z_][A-Z0-9_]*$/i.test(name) || process.env[name] !== undefined) continue;
        let value = line.slice(separator + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
        process.env[name] = value.replace(/\\n/g, '\n');
      }
      break;
    } catch (error) {
      if (error?.code !== 'ENOENT') console.error(`Auereo could not load ${filename}.`);
    }
  }
}
loadLocalEnvironment();

const PORT = process.env.PORT || 3001;
const DATA_DIR = process.env.AUEREO_DATA_DIR || join(process.cwd(), 'data');
const DATA_FILE = join(DATA_DIR, 'store.json');
const hasMysqlCredentials = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].every(name => Boolean(process.env[name]));
const APPWRITE_ENDPOINT = process.env.APPWRITE_ENDPOINT || 'https://fra.cloud.appwrite.io/v1';
const APPWRITE_PROJECT_ID = process.env.APPWRITE_PROJECT_ID || '6b2ebf4b00153a2d41f7';
const APPWRITE_DATABASE_ID = process.env.APPWRITE_DATABASE_ID || 'auereo';
const APPWRITE_STORE_TABLE_ID = process.env.APPWRITE_STORE_TABLE_ID || 'auereo_store';
const APPWRITE_AUTH_ENABLED = process.env.APPWRITE_AUTH_ENABLED !== 'false';
const hasAppwriteStorageCredentials = Boolean(process.env.APPWRITE_API_KEY && APPWRITE_PROJECT_ID);
const STORAGE_DRIVER = (process.env.AUEREO_STORAGE || (hasAppwriteStorageCredentials ? 'appwrite' : hasMysqlCredentials ? 'mysql' : 'json')).toLowerCase();
const isProduction = process.env.NODE_ENV === 'production';
const allowDemoVerification = process.env.AUEREO_ALLOW_DEMO_VERIFICATION === 'true' || !isProduction;
const MAX_USERS = Math.max(1, Number(process.env.AUEREO_MAX_USERS || 5000));
const MAX_USER_BYTES = Math.max(32768, Number(process.env.AUEREO_MAX_USER_BYTES || 65536));
const STORAGE_BUDGET_BYTES = Math.max(1048576, Number(process.env.AUEREO_STORAGE_BUDGET_BYTES || 5 * 1024 ** 3));
const MAX_ACTIVITY = Math.max(10, Number(process.env.AUEREO_ACTIVITY_LIMIT || 50));
const MAX_PROJECT_LOGS = Math.max(25, Number(process.env.AUEREO_PROJECT_LOG_LIMIT || 100));
const MAX_SESSIONS_PER_USER = Math.max(2, Number(process.env.AUEREO_SESSION_LIMIT || 10));
const dashboardClientSecret = process.env.AUEREO_DASHBOARD_CLIENT_SECRET || (isProduction ? randomBytes(32).toString('base64url') : 'demo_secret_49');
const clients = new Map([['auereo_dashboard', { clientId: 'auereo_dashboard', name: 'Auereo Developer Console', clientSecret: dashboardClientSecret, redirectUris: ['http://localhost:3000/app'] }]]);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2' };
const store = { users: {}, sessions: {}, codes: {}, passwordResets: {}, loginChallenges: {}, authCodes: {}, refreshTokens: {}, projects: {}, apiKeys: {} };
const STORE_BUCKETS = Object.keys(store);
const attempts = new Map();
const persistedRecordHashes = Object.fromEntries(STORE_BUCKETS.map(bucket => [bucket, new Map()]));
let saveQueue = Promise.resolve();
let dbPool;
let appwriteTables;
let storageReady = false;
let storageStartupError = null;
let storageInitializationPromise = null;
let lastStorageInitializationAttempt = 0;

const id = (prefix = '') => prefix + randomBytes(24).toString('base64url');
const sha = value => createHash('sha256').update(String(value)).digest('hex');
const pkceChallenge = value => createHash('sha256').update(String(value)).digest('base64url');
const passwordHash = (password, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(password, salt, 64).toString('hex') });
const passwordMatches = (password, user) => { try { return timingSafeEqual(Buffer.from(user.passwordHash, 'hex'), scryptSync(password, user.passwordSalt, 64)); } catch { return false; } };
const dummyPasswordHash = passwordHash('Auereo-invalid-password-guard-2026');
const DUMMY_PASSWORD = { passwordHash: dummyPasswordHash.hash, passwordSalt: dummyPasswordHash.salt };
const COMMON_PASSWORDS = new Set(['password1234', 'password123!', 'qwerty123456', '123456789012', 'letmein123456', 'admin12345678', 'welcome12345']);
const strongPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 128 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && !COMMON_PASSWORDS.has(value.toLowerCase());
const normalizeEmail = value => String(value || '').trim().toLowerCase();
const passwordContainsIdentity = (password, name, email) => {
  const normalized = String(password || '').toLowerCase();
  return normalized.includes(normalizeEmail(email).split('@')[0]) || normalized.includes(String(name || '').trim().split(/\s+/)[0].toLowerCase());
};
const byteSize = value => Buffer.byteLength(JSON.stringify(value));
const passwordWasUsed = (password, user) => [
  { passwordHash: user.passwordHash, passwordSalt: user.passwordSalt },
  ...(user.passwordHistory || []).map(entry => ({ passwordHash: entry.hash, passwordSalt: entry.salt }))
].some(record => passwordMatches(password, record));
const rememberPassword = user => {
  user.passwordHistory ||= [];
  if (user.passwordHash && user.passwordSalt) user.passwordHistory.unshift({ hash: user.passwordHash, salt: user.passwordSalt, at: user.passwordChangedAt || user.createdAt });
  user.passwordHistory = user.passwordHistory.slice(0, 4);
};
const parseCookies = req => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(v => { const i = v.indexOf('='); return [v.slice(0, i).trim(), decodeURIComponent(v.slice(i + 1))]; }));
const securityHeaders = {
  'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self' ${APPWRITE_ENDPOINT.replace(/\/v1\/?$/, '')} https://api.auereo.xyz; img-src 'self' data: blob:; media-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin', 'X-DNS-Prefetch-Control': 'off', 'Origin-Agent-Cluster': '?1',
  ...(isProduction ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload' } : {})
};
const json = (res, status, payload, headers = {}) => { res.writeHead(status, { ...securityHeaders, ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Request-ID': res.requestId || id('req_') }); res.end(JSON.stringify(payload)); };
const requestBody = req => new Promise((resolve, reject) => {
  let data = '';
  let rejected = false;
  req.on('error', reject);
  req.on('data', chunk => {
    if (rejected) return;
    data += chunk;
    if (data.length > 100000) {
      rejected = true;
      const error = new Error('Request body must be smaller than 100 KB.');
      error.statusCode = 413;
      reject(error);
    }
  });
  req.on('end', () => {
    if (rejected) return;
    if (data && !String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      const error = new Error('Content-Type must be application/json.');
      error.statusCode = 415;
      reject(error);
      return;
    }
    try { resolve(data ? JSON.parse(data) : {}); }
    catch {
      const error = new Error('Request body must contain valid JSON.');
      error.statusCode = 400;
      reject(error);
    }
  });
});
const mysqlConfig = () => {
  const required = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = required.filter(name => !process.env[name]);
  if (missing.length) throw new Error(`Missing MySQL settings: ${missing.join(', ')}`);
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: Math.max(1, Number(process.env.DB_POOL_SIZE || 5)),
    connectTimeout: Math.max(1000, Number(process.env.DB_CONNECT_TIMEOUT_MS || 8000)),
    queueLimit: 0,
    charset: 'utf8mb4',
    ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } } : {})
  };
};
const parseStoredValue = value => {
  if (Buffer.isBuffer(value)) value = value.toString('utf8');
  return typeof value === 'string' ? JSON.parse(value) : value;
};
function appwriteAdminTables() {
  const key = process.env.APPWRITE_API_KEY || process.env.APPWRITE_FUNCTION_API_KEY;
  if (!key) throw new Error('An Appwrite server key is required when AUEREO_STORAGE=appwrite.');
  if (!appwriteTables) {
    const client = new AppwriteClient()
      .setEndpoint(APPWRITE_ENDPOINT)
      .setProject(APPWRITE_PROJECT_ID)
      .setKey(key);
    appwriteTables = new AppwriteTablesDB(client);
  }
  return appwriteTables;
}
const appwriteRowId = (bucket, key) => sha(`${bucket}:${key}`).slice(0, 36);
async function persistAppwrite() {
  const tables = appwriteAdminTables();
  const operations = [];
  const nextHashes = {};
  for (const bucket of STORE_BUCKETS) {
    const currentHashes = new Map();
    for (const [key, value] of Object.entries(store[bucket])) {
      const payload = JSON.stringify(value);
      const digest = sha(payload);
      currentHashes.set(key, digest);
      if (persistedRecordHashes[bucket].get(key) !== digest) operations.push(() => tables.upsertRow({
        databaseId: APPWRITE_DATABASE_ID,
        tableId: APPWRITE_STORE_TABLE_ID,
        rowId: appwriteRowId(bucket, key),
        data: {bucket, entryKey: key, payload}
      }));
    }
    for (const key of persistedRecordHashes[bucket].keys()) if (!currentHashes.has(key)) operations.push(() => tables.deleteRow({
      databaseId: APPWRITE_DATABASE_ID, tableId: APPWRITE_STORE_TABLE_ID, rowId: appwriteRowId(bucket, key)
    }).catch(error => { if (error?.code !== 404) throw error; }));
    nextHashes[bucket] = currentHashes;
  }
  for (let index = 0; index < operations.length; index += 10) await Promise.all(operations.slice(index, index + 10).map(run => run()));
  for (const bucket of STORE_BUCKETS) persistedRecordHashes[bucket] = nextHashes[bucket];
}
async function persistMysql() {
  const connection = await dbPool.getConnection();
  const nextHashes = {};
  try {
    await connection.beginTransaction();
    for (const bucket of STORE_BUCKETS) {
      const currentHashes = new Map();
      const changedRows = [];
      for (const [key, value] of Object.entries(store[bucket])) {
        const payload = JSON.stringify(value);
        const digest = sha(payload);
        currentHashes.set(key, digest);
        if (persistedRecordHashes[bucket].get(key) !== digest) changedRows.push([bucket, key, payload]);
      }
      if (changedRows.length) {
        await connection.query('INSERT INTO auereo_store (bucket, entry_key, payload) VALUES ? ON DUPLICATE KEY UPDATE payload = VALUES(payload)', [changedRows]);
      }
      const deleted = [...persistedRecordHashes[bucket].keys()].filter(key => !currentHashes.has(key));
      if (deleted.length) await connection.query('DELETE FROM auereo_store WHERE bucket = ? AND entry_key IN (?)', [bucket, deleted]);
      nextHashes[bucket] = currentHashes;
    }
    await connection.commit();
    for (const bucket of STORE_BUCKETS) persistedRecordHashes[bucket] = nextHashes[bucket];
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
function replaceStore(snapshot = {}) {
  for (const bucket of STORE_BUCKETS) {
    store[bucket] = snapshot[bucket] && typeof snapshot[bucket] === 'object' ? snapshot[bucket] : {};
  }
}
function syncProjectClients() {
  for (const [clientId, client] of clients) if (client.projectId) clients.delete(clientId);
  for (const project of Object.values(store.projects)) {
    clients.set(project.clientId, { clientId: project.clientId, name: project.name, clientSecretHash: project.clientSecretHash, redirectUris: project.redirectUris, projectId: project.id });
  }
}
function serializeStore() {
  const serialized = JSON.stringify(store);
  if (Buffer.byteLength(serialized) > STORAGE_BUDGET_BYTES) {
    const error = new Error('Auereo has reached its configured storage budget.');
    error.statusCode = 507;
    throw error;
  }
  return serialized;
}
function compactStore() {
  const now = Date.now();
  for (const user of Object.values(store.users)) {
    user.activity = (user.activity || []).slice(0, MAX_ACTIVITY);
    user.apps = (user.apps || []).slice(0, 100);
    user.passwordHistory = (user.passwordHistory || []).slice(0, 4);
  }
  for (const project of Object.values(store.projects)) {
    project.logs = (project.logs || []).slice(0, MAX_PROJECT_LOGS);
    project.authorizations = (project.authorizations || []).slice(0, MAX_USERS);
  }
  for (const bucket of ['sessions', 'codes', 'passwordResets', 'loginChallenges', 'authCodes', 'refreshTokens']) {
    for (const [key, value] of Object.entries(store[bucket])) if (!value?.expiresAt || value.expiresAt < now) delete store[bucket][key];
  }
  for (const [key, value] of Object.entries(store.apiKeys)) {
    if ((value.expiresAt && value.expiresAt < now) || (value.revokedAt && new Date(value.revokedAt).getTime() < now - 30 * 86400000)) delete store.apiKeys[key];
  }
  const oversizedUser = Object.values(store.users).find(user => byteSize(user) > MAX_USER_BYTES);
  if (oversizedUser) {
    const error = new Error('This account has reached its compact record limit. Remove unused app connections and try again.');
    error.statusCode = 413;
    throw error;
  }
}
function storageStats() {
  const estimatedBytes = byteSize(store);
  return {
    estimatedBytes,
    estimatedMegabytes: Number((estimatedBytes / 1048576).toFixed(2)),
    budgetBytes: STORAGE_BUDGET_BYTES,
    budgetUsedPercent: Number((estimatedBytes / STORAGE_BUDGET_BYTES * 100).toFixed(4)),
    users: Object.keys(store.users).length,
    maxUsers: MAX_USERS,
    maxUserBytes: MAX_USER_BYTES
  };
}
const persist = () => {
  compactStore();
  const operation = STORAGE_DRIVER === 'appwrite' ? () => persistAppwrite()
    : STORAGE_DRIVER === 'mysql' ? () => persistMysql()
      : () => writeFile(DATA_FILE, serializeStore(), { mode: 0o600 });
  saveQueue = saveQueue.catch(() => {}).then(operation);
  return saveQueue;
};
const limited = (key, limit = 8, windowMs = 60000) => {
  const now = Date.now();
  if (attempts.size > 10000) for (const [entry, values] of attempts) if (!values.some(at => now - at < windowMs)) attempts.delete(entry);
  const recent = (attempts.get(key) || []).filter(at => now - at < windowMs);
  attempts.set(key, [...recent, now]);
  return recent.length >= limit;
};
const paginate = (req, items, defaultLimit = 25) => {
  const url = new URL(req.url, requestOrigin(req)), limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || defaultLimit)); let offset = 0;
  try { offset = Math.max(0, Number(Buffer.from(url.searchParams.get('cursor') || '', 'base64url').toString()) || 0); } catch {}
  const data = items.slice(offset, offset + limit), next = offset + data.length;
  return { data, meta: { count: data.length, limit, total: items.length, next_cursor: next < items.length ? Buffer.from(String(next)).toString('base64url') : null } };
};
const publicUser = u => ({ id: u.id, email: u.email, name: u.name, avatar: u.name.slice(0, 1).toUpperCase(), avatarImage: avatarImage(u.avatarImage), emailVerified: u.emailVerified, verified: u.emailVerified, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, securityScore: securityScore(u), preferences: userPreferences(u) });
const publicProject = p => ({ id: p.id, clientId: p.clientId, name: p.name, redirectUris: p.redirectUris, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt, authorizationCount: (p.authorizations || []).length, requestCount: (p.logs || []).length, webhook: p.webhook ? { url: p.webhook.url, events: p.webhook.events, active: p.webhook.active } : null });
const publicApiKey = k => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, expiresAt: k.expiresAt });
const userPreferences = u => ({ securityAlerts: u.preferences?.securityAlerts !== false, productUpdates: Boolean(u.preferences?.productUpdates), weeklyDigest: u.preferences?.weeklyDigest !== false, rememberDays: [7, 30, 90].includes(Number(u.preferences?.rememberDays)) ? Number(u.preferences.rememberDays) : 30 });
const securityScore = u => Math.min(100, 35 + (u.emailVerified ? 15 : 0) + (u.recoveryCodes?.length ? 10 : 0) + (u.passwordChangedAt ? 10 : 0) + (userPreferences(u).securityAlerts ? 5 : 0) + (u.securityStamp ? 10 : 0) + (u.passwordHistory?.length ? 5 : 0) + (u.mfaEnabled ? 10 : 0));
const sessionToken = req => { const cookies = parseCookies(req); return cookies['__Host-auereo_session'] || cookies.auereo_session || ''; };
const csrfToken = req => { const cookies = parseCookies(req); return cookies['__Host-auereo_csrf'] || cookies.auereo_csrf || ''; };
const sessionRecord = req => store.sessions[sha(sessionToken(req))] || null;
const sessionUser = req => {
  const session = sessionRecord(req);
  if (!session || session.clientId || session.expiresAt < Date.now()) return null;
  const user = store.users[session.userId];
  if (!user || !session.securityStamp || session.securityStamp !== user.securityStamp) return null;
  if (!session.lastSeenAt || Date.now() - session.lastSeenAt > 300000) session.lastSeenAt = Date.now();
  return user;
};
async function attachAppwriteIdentity(req) {
  if (!APPWRITE_AUTH_ENABLED) return null;
  const jwt = String(req.headers['x-auereo-appwrite-jwt'] || '');
  if (!jwt || jwt.length > 4096) return null;
  const client = new AppwriteClient().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID).setJWT(jwt);
  const account = new AppwriteAccount(client);
  const identity = await account.get();
  let user = store.users[identity.$id];
  let changed = false;
  if (!user) {
    user = {
      id: identity.$id, name: identity.name || identity.email.split('@')[0], email: identity.email,
      passwordHash: DUMMY_PASSWORD.passwordHash, passwordSalt: DUMMY_PASSWORD.passwordSalt, passwordHistory: [],
      securityStamp: id('stamp_'), emailVerified: Boolean(identity.emailVerification), mfaEnabled: false, mfaMethod: 'appwrite',
      recoveryCodes: [], preferences: {...userPreferences({preferences: identity.prefs || {}})}, createdAt: identity.$createdAt || new Date().toISOString(),
      lastLoginAt: new Date().toISOString(), passwordChangedAt: identity.passwordUpdate || null, activity: [], apps: []
    };
    store.users[user.id] = user;
    addActivity(user, 'account', 'Appwrite identity connected', 'Auereo account data initialized');
    changed = true;
  }
  const next = {name: identity.name || user.name, email: identity.email, emailVerified: Boolean(identity.emailVerification), mfaEnabled: Boolean(identity.mfa)};
  for (const [key, value] of Object.entries(next)) if (user[key] !== value) { user[key] = value; changed = true; }
  req.appwriteUser = user;
  req.appwriteAccount = account;
  if (changed) await persist();
  return user;
}
const requireUser = (req, res) => { const user = req.appwriteUser || sessionUser(req); if (!user) { json(res, 401, { error: 'Your session has expired. Sign in again.' }); return null; } return user; };
const validCsrf = req => csrfToken(req) && timingSafeEqual(Buffer.from(sha(csrfToken(req))), Buffer.from(sha(req.headers['x-csrf-token'] || '')));
const requireCsrf = (req, res) => {
  const origin = req.headers.origin;
  const crossSite = req.headers['sec-fetch-site'] === 'cross-site';
  // The Function uses a separate domain and authenticates via JWT, not cookies.
  if (req.appwriteUser && origin && ['https://auereo.xyz', 'https://developer.auereo.xyz'].includes(origin)) return true;
  if (req.appwriteUser && !crossSite && (!origin || origin.replace(/\/+$/, '') === requestOrigin(req))) return true;
  if (!validCsrf(req) || crossSite || (origin && origin.replace(/\/+$/, '') !== requestOrigin(req))) {
    json(res, 403, { error: 'Security check failed. Refresh and try again.' });
    return false;
  }
  return true;
};
const requireApiKey = (req, res, scope) => {
  const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const key = store.apiKeys[sha(raw)];
  if (!raw || !key || key.revokedAt || (key.expiresAt && key.expiresAt < Date.now())) { json(res, 401, { error: 'invalid_api_key' }); return null; }
  if (scope && !key.scopes.includes(scope)) { json(res, 403, { error: 'insufficient_scope', required_scope: scope }); return null; }
  const user = store.users[key.ownerId]; if (!user) { json(res, 401, { error: 'invalid_api_key' }); return null; }
  const touched = !key.lastUsedAt || Date.now() - new Date(key.lastUsedAt).getTime() > 300000;
  if (touched) key.lastUsedAt = new Date().toISOString();
  return { user, key, touched };
};
const deviceName = ua => /Mobile|Android|iPhone/i.test(ua || '') ? 'Mobile browser' : /Firefox/i.test(ua || '') ? 'Firefox on desktop' : /Safari/i.test(ua || '') && !/Chrome/i.test(ua || '') ? 'Safari on desktop' : 'Chrome on desktop';
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
const addActivity = (u, type, title, detail) => { u.activity ||= []; u.activity.unshift({ id: id('evt_'), type, title, detail: String(detail || '').slice(0, 180), at: new Date().toISOString() }); u.activity = u.activity.slice(0, MAX_ACTIVITY); };
const addProjectLog = (project, type, status, detail, metadata = {}) => {
  if (!project) return;
  project.logs ||= [];
  project.logs.unshift({ id: id('log_'), type, status, detail, metadata, at: new Date().toISOString() });
  project.logs = project.logs.slice(0, MAX_PROJECT_LOGS);
};
const requestOrigin = req => {
  const configured = process.env.PUBLIC_ORIGIN;
  if (isProduction && !configured) {
    const error = new Error('PUBLIC_ORIGIN must be configured for production.');
    error.code = 'ORIGIN_NOT_CONFIGURED';
    throw error;
  }
  return (configured || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/+$/, '');
};
const validRedirect = (req, clientId, redirectUri) => {
  const client = clients.get(clientId);
  if (!client) return false;
  if (client.redirectUris.includes(redirectUri)) return true;
  return clientId === 'auereo_dashboard' && redirectUri === `${requestOrigin(req)}/oauth-callback.html`;
};
const callbackUrl = value => {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('Enter a callback URL.');
  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(raw)
    ? raw
    : /^(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(raw) ? `http://${raw}` : `https://${raw}`;
  const parsed = new URL(withProtocol);
  if (!['http:', 'https:'].includes(parsed.protocol) || (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname))) throw new Error('Use HTTPS, or HTTP only for localhost.');
  return parsed;
};
const avatarImage = value => {
  const match = String(value || '').match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 64 || bytes.length > 49152) return null;
  const hex = bytes.subarray(0, 12).toString('hex');
  const valid = match[1] === 'png' ? hex.startsWith('89504e470d0a1a0a')
    : match[1] === 'jpeg' ? hex.startsWith('ffd8ff')
      : hex.startsWith('52494646') && bytes.subarray(8, 12).toString() === 'WEBP';
  return valid ? `data:image/${match[1]};base64,${bytes.toString('base64')}` : null;
};
const validClientSecret = (client, secret) => Boolean(client && (client.clientSecretHash ? sha(secret || '') === client.clientSecretHash : client.clientSecret === secret));

async function loadStore() {
  if (!['appwrite', 'mysql', 'json'].includes(STORAGE_DRIVER)) throw new Error(`Unsupported AUEREO_STORAGE value: ${STORAGE_DRIVER}`);
  replaceStore();
  for (const bucket of STORE_BUCKETS) persistedRecordHashes[bucket].clear();
  if (STORAGE_DRIVER === 'appwrite') {
    const tables = appwriteAdminTables();
    let offset = 0;
    do {
      const result = await tables.listRows({databaseId: APPWRITE_DATABASE_ID, tableId: APPWRITE_STORE_TABLE_ID, queries: [AppwriteQuery.limit(100), AppwriteQuery.offset(offset)]});
      for (const row of result.rows) if (STORE_BUCKETS.includes(row.bucket)) {
        const value = parseStoredValue(row.payload);
        store[row.bucket][row.entryKey] = value;
        persistedRecordHashes[row.bucket].set(row.entryKey, sha(JSON.stringify(value)));
      }
      offset += result.rows.length;
      if (!result.rows.length || offset >= result.total) break;
    } while (true);
  } else if (STORAGE_DRIVER === 'mysql') {
    if (dbPool) {
      try { await dbPool.end(); } catch { /* A failed pool can still be safely replaced. */ }
      dbPool = undefined;
    }
    dbPool = mysql.createPool(mysqlConfig());
    await dbPool.execute(`
      CREATE TABLE IF NOT EXISTS auereo_store (
        bucket VARCHAR(32) NOT NULL,
        entry_key VARCHAR(191) NOT NULL,
        payload JSON NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (bucket, entry_key),
        KEY idx_auereo_store_updated (updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    const [rows] = await dbPool.query('SELECT bucket, entry_key, payload FROM auereo_store');
    for (const row of rows) {
      if (STORE_BUCKETS.includes(row.bucket)) {
        const value = parseStoredValue(row.payload);
        store[row.bucket][row.entry_key] = value;
        persistedRecordHashes[row.bucket].set(row.entry_key, sha(JSON.stringify(value)));
      }
    }
  } else {
    await mkdir(DATA_DIR, { recursive: true });
    try { replaceStore(JSON.parse(await readFile(DATA_FILE, 'utf8'))); }
    catch (error) {
      if (error?.code !== 'ENOENT') throw new Error(`Local data file could not be read: ${error.message}`, { cause: error });
      await persist();
    }
  }
  let changed = false;
  for (const bucket of ['projects', 'refreshTokens', 'apiKeys']) {
    if (!store[bucket]) { store[bucket] = {}; changed = true; }
  }
  for (const key of Object.keys(store.codes)) {
    if (key.endsWith(':phone')) { delete store.codes[key]; changed = true; }
  }
  const seededApps = new Set(['app_console', 'app_northstar', 'app_canvas']);
  for (const user of Object.values(store.users)) {
    if ('phone' in user) { delete user.phone; changed = true; }
    if ('phoneVerified' in user) { delete user.phoneVerified; changed = true; }
    if (user.mfaMethod !== 'email') { user.mfaMethod = 'email'; changed = true; }
    const appCount = (user.apps || []).length;
    user.apps = (user.apps || []).filter(app => !seededApps.has(app.id));
    if (user.apps.length !== appCount) changed = true;
    const preferences = userPreferences(user);
    if (JSON.stringify(user.preferences || {}) !== JSON.stringify(preferences)) changed = true;
    user.preferences = preferences;
    if (!user.securityStamp) { user.securityStamp = id('stamp_'); changed = true; }
    if (!Array.isArray(user.passwordHistory)) { user.passwordHistory = []; changed = true; }
  }
  for (const project of Object.values(store.projects)) {
    if (!project.logs) { project.logs = []; changed = true; }
  }
  for (const session of Object.values(store.sessions)) {
    const user = store.users[session.userId];
    if (!session.clientId && user && !session.securityStamp) { session.securityStamp = user.securityStamp; changed = true; }
  }
  syncProjectClients();
  const beforeCompaction = byteSize(store);
  compactStore();
  if (byteSize(store) !== beforeCompaction) changed = true;
  if (changed) await persist();
}

async function storageHealth() {
  if (STORAGE_DRIVER === 'appwrite') await appwriteAdminTables().listRows({databaseId: APPWRITE_DATABASE_ID, tableId: APPWRITE_STORE_TABLE_ID, queries: [AppwriteQuery.limit(1)]});
  else if (STORAGE_DRIVER === 'mysql') await dbPool.query('SELECT 1');
  return { driver: STORAGE_DRIVER, ready: true, strategy: STORAGE_DRIVER === 'appwrite' ? 'appwrite-changed-row-upserts' : STORAGE_DRIVER === 'mysql' ? 'changed-record-upserts' : 'compact-local-json' };
}

const emailHtml = value => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[character]);
const emailOrigin = () => String(process.env.PUBLIC_ORIGIN || '').replace(/\/$/, '');
const emailLogoUrl = () => process.env.EMAIL_LOGO_URL || (emailOrigin() ? `${emailOrigin()}/auereo-email-mark.png` : '');
const emailButton = (label, url) => `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0"><tr><td style="border-radius:12px;background:#2563eb"><a href="${emailHtml(url)}" style="display:inline-block;padding:14px 22px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">${emailHtml(label)}</a></td></tr></table>`;
const emailCode = code => `<div style="margin:24px 0;padding:18px 20px;border:1px solid #dbe5f3;border-radius:14px;background:#f8fbff;color:#0f172a;font-size:30px;line-height:1.2;letter-spacing:8px;font-weight:800;text-align:center">${emailHtml(code)}</div>`;
const emailLayout = (heading, content, { preview = heading, eyebrow = 'AUEREO ID', note = 'If you did not request this, you can safely ignore this email.' } = {}) => {
  const logo = emailLogoUrl();
  const home = emailOrigin();
  const brand = logo
    ? `<img src="${emailHtml(logo)}" width="42" height="42" alt="Auereo" style="display:block;border:0;border-radius:12px">`
    : '<div style="width:42px;height:42px;border-radius:12px;background:#2563eb;color:#ffffff;font-size:21px;font-weight:800;line-height:42px;text-align:center">A</div>';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${emailHtml(heading)}</title></head><body style="margin:0;padding:0;background:#eef3f9;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${emailHtml(preview)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#eef3f9"><tr><td align="center" style="padding:36px 14px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px"><tr><td style="padding:0 4px 18px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td>${brand}</td><td style="padding-left:12px;font-size:19px;font-weight:800;letter-spacing:-.3px">Auereo</td></tr></table></td></tr><tr><td style="overflow:hidden;border:1px solid #dfe7f1;border-radius:20px;background:#ffffff;box-shadow:0 12px 30px rgba(15,23,42,.07)"><div style="height:5px;background:#2563eb"></div><div style="padding:36px 36px 32px"><div style="margin-bottom:12px;color:#2563eb;font-size:11px;font-weight:800;letter-spacing:1.4px">${emailHtml(eyebrow)}</div><h1 style="margin:0 0 14px;color:#0f172a;font-size:27px;line-height:1.25;letter-spacing:-.5px">${emailHtml(heading)}</h1>${content}<div style="margin-top:30px;padding-top:22px;border-top:1px solid #e7edf5;color:#64748b;font-size:12px;line-height:1.65">${emailHtml(note)}</div></div></td></tr><tr><td align="center" style="padding:20px 20px 0;color:#7c8ba1;font-size:11px;line-height:1.6">Protected by Auereo Identity${home ? ` · <a href="${emailHtml(home)}" style="color:#52657c;text-decoration:none">${emailHtml(home.replace(/^https?:\/\//, ''))}</a>` : ''}</td></tr></table></td></tr></table></body></html>`;
};
async function sendResendEmail({ to, subject, html, text, idempotencyKey, tags = [] }) {
  if (!process.env.RESEND_API_KEY) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      signal: AbortSignal.timeout(8000),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Auereo-Identity/1.4',
        'Idempotency-Key': String(idempotencyKey || id('mail_')).slice(0, 256)
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'Auereo <onboarding@resend.dev>',
        to: [to],
        subject,
        html,
        text,
        ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}),
        ...(tags.length ? { tags } : {})
      })
    });
    if (!response.ok) console.error(`Auereo email delivery failed with status ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`Auereo email delivery failed: ${error?.name || 'network_error'}`);
    return false;
  }
}
async function deliverEmail(email, code) {
  return sendResendEmail({
    to: email,
    subject: 'Verify your Auereo ID',
    text: `Your Auereo verification code is ${code}. It expires in 10 minutes.`,
    html: emailLayout('Verify your email', `<p style="margin:0;color:#475569;font-size:15px;line-height:1.7">Enter this code to confirm that this email belongs to you. It expires in 10 minutes.</p>${emailCode(code)}<p style="margin:0;color:#64748b;font-size:13px;line-height:1.6">For your security, never share this code with anyone.</p>`, { preview: `${code} is your Auereo verification code`, eyebrow: 'EMAIL VERIFICATION' }),
    idempotencyKey: `verify/${sha(`${email}:${code}`).slice(0, 48)}`,
    tags: [{ name: 'category', value: 'email-verification' }]
  });
}
async function deliverPasswordReset(user, resetUrl, tokenHash) {
  return sendResendEmail({
    to: user.email,
    subject: 'Reset your Auereo password',
    text: `Reset your password using this link: ${resetUrl}\nThe link expires in 15 minutes and can be used once.`,
    html: emailLayout('Reset your password', `<p style="margin:0;color:#475569;font-size:15px;line-height:1.7">We received a request to reset the password for your Auereo ID. This secure link expires in 15 minutes and works only once.</p>${emailButton('Reset password', resetUrl)}<p style="margin:0;color:#64748b;font-size:12px;line-height:1.6;word-break:break-all">Button not working? Copy this link:<br>${emailHtml(resetUrl)}</p>`, { preview: 'Use this secure link to reset your Auereo password', eyebrow: 'PASSWORD RESET', note: 'If you did not request a reset, no action is needed. Your password has not changed.' }),
    idempotencyKey: `password-reset/${tokenHash.slice(0, 48)}`,
    tags: [{ name: 'category', value: 'password-reset' }]
  });
}
async function deliverSecurityNotice(user, subject, detail, eventId) {
  if (!userPreferences(user).securityAlerts) return false;
  return sendResendEmail({
    to: user.email,
    subject,
    text: `${detail}\nIf this was not you, reset your password immediately.`,
    html: emailLayout(subject, `<p style="margin:0;color:#475569;font-size:15px;line-height:1.7">${emailHtml(detail)}</p>${emailOrigin() ? emailButton('Review account security', `${emailOrigin()}/security.html`) : ''}<p style="margin:0;color:#b42318;font-size:13px;font-weight:700;line-height:1.6">If this was not you, reset your password immediately.</p>`, { preview: detail, eyebrow: 'SECURITY ALERT' }),
    idempotencyKey: `security/${eventId}`,
    tags: [{ name: 'category', value: 'security-alert' }]
  });
}
async function deliverWelcomeEmail(user) {
  const dashboardUrl = emailOrigin() ? `${emailOrigin()}/account.html` : '';
  return sendResendEmail({
    to: user.email,
    subject: 'Your Auereo ID is ready',
    text: `Welcome to Auereo, ${user.name}. Your email is now verified.${dashboardUrl ? ` Open your account: ${dashboardUrl}` : ''}`,
    html: emailLayout('Your identity is ready', `<p style="margin:0;color:#475569;font-size:15px;line-height:1.7">Welcome, ${emailHtml(user.name)}. Your email is verified, and your Auereo ID is ready to use.</p>${dashboardUrl ? emailButton('Open my account', dashboardUrl) : ''}<p style="margin:0;color:#64748b;font-size:13px;line-height:1.6">Next, enable two-step verification and save recovery codes from Security.</p>`, { preview: 'Your Auereo ID is fully verified', eyebrow: 'WELCOME TO AUEREO', note: 'You are receiving this message because this email was verified for a new Auereo ID.' }),
    idempotencyKey: `welcome/${user.id}`,
    tags: [{ name: 'category', value: 'welcome' }]
  });
}

async function createCode(user, type) {
  const recordKey = `${user.id}:${type}`;
  const value = String(randomInt(100000, 1000000));
  store.codes[recordKey] = { provider: 'local', hash: sha(value), attempts: 0, expiresAt: Date.now() + 600000 };
  await persist();
  const delivered = await deliverEmail(user.email, value);
  return { delivered, deliveryPending: !delivered && !allowDemoVerification, ...(!delivered && allowDemoVerification ? { demoCode: value } : {}) };
}
function sessionCookies(raw, csrf, maxAge, secure) {
  const flags = `Path=/; Max-Age=${maxAge}; SameSite=Lax${secure ? '; Secure' : ''}`;
  const sessionName = secure ? '__Host-auereo_session' : 'auereo_session';
  const csrfName = secure ? '__Host-auereo_csrf' : 'auereo_csrf';
  return [`${sessionName}=${raw}; ${flags}; HttpOnly`, `${csrfName}=${csrf}; ${flags}`];
}
const clearSessionCookies = () => [
  '__Host-auereo_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax',
  '__Host-auereo_csrf=; Path=/; Max-Age=0; Secure; SameSite=Lax',
  'auereo_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
  'auereo_csrf=; Path=/; Max-Age=0; SameSite=Lax'
];
const resetLoginFailures = user => { delete user.loginFailures; };
const recordLoginFailure = user => {
  const now = Date.now();
  const current = user.loginFailures && now - user.loginFailures.firstAt < 15 * 60000 ? user.loginFailures : { count: 0, firstAt: now, lockUntil: 0 };
  current.count += 1;
  if (current.count >= 5) current.lockUntil = now + Math.min(15 * 60000, 30000 * 2 ** Math.min(5, current.count - 5));
  user.loginFailures = current;
};
const revokeUserCredentials = (userId, exceptSessionHash = '', revokeApiKeys = false) => {
  for (const [key, session] of Object.entries(store.sessions)) if (session.userId === userId && key !== exceptSessionHash) delete store.sessions[key];
  for (const [key, token] of Object.entries(store.refreshTokens)) if (token.userId === userId) delete store.refreshTokens[key];
  for (const [key, grant] of Object.entries(store.authCodes)) if (grant.userId === userId) delete store.authCodes[key];
  for (const [key, challenge] of Object.entries(store.loginChallenges)) if (challenge.userId === userId) delete store.loginChallenges[key];
  if (revokeApiKeys) for (const [key, apiKey] of Object.entries(store.apiKeys)) if (apiKey.ownerId === userId) delete store.apiKeys[key];
};
const updatePassword = (user, newPassword, exceptSessionHash = '', revokeApiKeys = false) => {
  rememberPassword(user);
  const pass = passwordHash(newPassword);
  user.passwordHash = pass.hash;
  user.passwordSalt = pass.salt;
  user.passwordChangedAt = new Date().toISOString();
  user.securityStamp = id('stamp_');
  resetLoginFailures(user);
  revokeUserCredentials(user.id, exceptSessionHash, revokeApiKeys);
  if (exceptSessionHash && store.sessions[exceptSessionHash]) store.sessions[exceptSessionHash].securityStamp = user.securityStamp;
};
const pruneUserSessions = userId => {
  const sessions = Object.entries(store.sessions).filter(([, session]) => session.userId === userId && !session.clientId).sort((a, b) => (b[1].lastSeenAt || 0) - (a[1].lastSeenAt || 0));
  for (const [key] of sessions.slice(MAX_SESSIONS_PER_USER - 1)) delete store.sessions[key];
};
async function establishInteractiveSession(req, res, user, remember, ip, detail = 'Password and second factor accepted') {
  const raw = id(), csrf = id(), ttl = remember ? userPreferences(user).rememberDays * 86400 : 86400, now = Date.now();
  pruneUserSessions(user.id);
  resetLoginFailures(user);
  store.sessions[sha(raw)] = { id: id('ses_'), userId: user.id, securityStamp: user.securityStamp, createdAt: now, lastSeenAt: now, expiresAt: now + ttl * 1000, device: deviceName(req.headers['user-agent']), ip: maskIp(ip) };
  user.lastLoginAt = new Date().toISOString();
  addActivity(user, 'login', 'New sign-in', `${deviceName(req.headers['user-agent'])} · ${maskIp(ip)} · ${detail}`);
  await persist();
  const secure = requestOrigin(req).startsWith('https://');
  return json(res, 200, { user: publicUser(user), expires_in: ttl }, { 'Set-Cookie': sessionCookies(raw, csrf, ttl, secure) });
}
async function createLoginChallenge(user, remember, req, ip) {
  const challenge = id('mfa_');
  const code = String(randomInt(100000, 1000000));
  const method = 'email';
  store.loginChallenges[sha(challenge)] = { userId: user.id, securityStamp: user.securityStamp, provider: 'local', codeHash: sha(code), method, remember: Boolean(remember), attempts: 0, device: deviceName(req.headers['user-agent']), ip: maskIp(ip), expiresAt: Date.now() + 5 * 60000 };
  await persist();
  const delivered = await sendResendEmail({ to: user.email, subject: 'Your Auereo sign-in code', text: `Your sign-in code is ${code}. It expires in 5 minutes.`, html: emailLayout('Confirm your sign-in', `<p style="margin:0;color:#475569;font-size:15px;line-height:1.7">Enter this code to finish signing in. It expires in 5 minutes.</p>${emailCode(code)}<p style="margin:0;color:#64748b;font-size:13px;line-height:1.6">Never share a sign-in code with anyone.</p>`, { preview: `${code} is your Auereo sign-in code`, eyebrow: 'TWO-STEP VERIFICATION' }), idempotencyKey: `mfa/${sha(`${challenge}:${code}`).slice(0, 48)}`, tags: [{ name: 'category', value: 'sign-in-code' }] });
  if (!delivered && !allowDemoVerification) {
    delete store.loginChallenges[sha(challenge)];
    await persist();
    return { delivered: false };
  }
  return { delivered, challengeId: challenge, method, target: `${user.email.slice(0, 2)}•••@${user.email.split('@')[1]}`, ...(!delivered ? { demoCode: code } : {}) };
}

async function api(req, res, path) {
  const ip = clientIp(req);
  try {
    await attachAppwriteIdentity(req);
    if (req.method === 'POST' && path === '/api/auth/register') {
      if (limited(`register:${ip}`)) return json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
      const capacity = storageStats();
      if (capacity.users >= MAX_USERS || capacity.estimatedBytes + MAX_USER_BYTES > STORAGE_BUDGET_BYTES) return json(res, 503, { error: 'Auereo has reached its current account capacity.' });
      const { name, email, password, terms } = await requestBody(req); const key = normalizeEmail(email);
      if (!name || !key || !strongPassword(password)) return json(res, 400, { error: 'Use your name, email, and an 8-character password with uppercase, lowercase, and a number.' });
      if (!/^\S+@\S+\.\S+$/.test(key)) return json(res, 400, { error: 'Enter a valid email address.' });
      if (passwordContainsIdentity(password, name, key)) return json(res, 400, { error: 'Your password must not contain your name or email.' });
      if (!terms) return json(res, 400, { error: 'Accept the terms to continue.' });
      if (Object.values(store.users).some(u => u.email === key)) return json(res, 409, { error: 'An account with this email already exists.' });
      const pass = passwordHash(password); const user = { id: id('usr_'), name: name.trim().slice(0, 80), email: key, passwordHash: pass.hash, passwordSalt: pass.salt, passwordHistory: [], securityStamp: id('stamp_'), emailVerified: false, mfaEnabled: false, mfaMethod: 'email', recoveryCodes: [], preferences: { securityAlerts: true, productUpdates: false, weeklyDigest: true, rememberDays: 30 }, createdAt: new Date().toISOString(), lastLoginAt: null, passwordChangedAt: null, activity: [], apps: defaultApps() };
      addActivity(user, 'account', 'Auereo ID created', 'Account registration completed'); store.users[user.id] = user; await persist();
      const delivery = await createCode(user, 'email'); return json(res, 201, { user: publicUser(user), verification: 'email', ...delivery, message: delivery.delivered ? 'We sent a code to your email.' : delivery.demoCode ? 'Use the demo verification code.' : 'Your account was created, but email delivery is unavailable. Configure Resend, then request a new code.' });
    }
    if (req.method === 'POST' && path === '/api/auth/resend') {
      const { email, type } = await requestBody(req); const user = Object.values(store.users).find(u => u.email === normalizeEmail(email));
      if (!user || type !== 'email') return json(res, 400, { error: 'Unable to resend a code.' });
      if (limited(`resend:${user.id}:${type}`)) return json(res, 429, { error: 'Too many requests. Try again in a minute.' });
      const delivery = await createCode(user, type); return json(res, 200, { ...delivery, message: delivery.delivered ? `A new ${type} code was sent.` : delivery.demoCode ? 'A new demo code was generated.' : `${type === 'email' ? 'Email' : 'SMS'} delivery is currently unavailable.` });
    }
    if (req.method === 'POST' && path === '/api/auth/password-reset/request') {
      const startedAt = Date.now();
      const { email } = await requestBody(req);
      const normalized = normalizeEmail(email);
      const user = Object.values(store.users).find(account => account.email === normalized && account.emailVerified);
      let demoResetUrl = '';
      if (!limited(`password-reset:${ip}`, 5, 15 * 60000) && !limited(`password-reset-account:${sha(normalized)}`, 3, 30 * 60000) && user) {
        for (const [key, reset] of Object.entries(store.passwordResets)) if (reset.userId === user.id) delete store.passwordResets[key];
        const token = id('reset_');
        const tokenHash = sha(token);
        store.passwordResets[tokenHash] = { userId: user.id, createdAt: Date.now(), expiresAt: Date.now() + 15 * 60000 };
        await persist();
        const resetUrl = `${requestOrigin(req)}/?reset_token=${encodeURIComponent(token)}`;
        await deliverPasswordReset(user, resetUrl, tokenHash);
        if (allowDemoVerification) demoResetUrl = resetUrl;
      }
      const remaining = 450 - (Date.now() - startedAt);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      return json(res, 200, { ok: true, message: 'If an eligible account exists, a one-time reset link has been sent.', ...(demoResetUrl ? { demoResetUrl } : {}) });
    }
    if (req.method === 'POST' && path === '/api/auth/password-reset/confirm') {
      if (limited(`password-reset-confirm:${ip}`, 8, 15 * 60000)) return json(res, 429, { error: 'Too many reset attempts. Wait and try again.' });
      const { token, newPassword, confirmPassword } = await requestBody(req);
      const tokenHash = sha(token || '');
      const reset = store.passwordResets[tokenHash];
      const user = reset && reset.expiresAt >= Date.now() ? store.users[reset.userId] : null;
      if (!user) return json(res, 400, { error: 'This reset link is invalid or expired.' });
      if (newPassword !== confirmPassword) return json(res, 400, { error: 'The password confirmation does not match.' });
      if (!strongPassword(newPassword)) return json(res, 400, { error: 'Use 8–128 characters with uppercase, lowercase, and a number, and avoid common passwords.' });
      if (passwordContainsIdentity(newPassword, user.name, user.email)) return json(res, 400, { error: 'Your password must not contain your name or email.' });
      if (passwordWasUsed(newPassword, user)) return json(res, 400, { error: 'Choose a password you have not used recently.' });
      delete store.passwordResets[tokenHash];
      for (const [key, value] of Object.entries(store.passwordResets)) if (value.userId === user.id) delete store.passwordResets[key];
      updatePassword(user, newPassword, '', true);
      const eventId = id('evt_');
      addActivity(user, 'security', 'Password reset', 'Password reset completed; sessions, OAuth grants, and API keys were revoked');
      await persist();
      await deliverSecurityNotice(user, 'Your Auereo password was reset', 'Your password was reset; active sessions, OAuth grants, and developer API keys were revoked.', eventId);
      return json(res, 200, { ok: true, message: 'Password reset complete. Sign in with your new password.' }, { 'Set-Cookie': clearSessionCookies() });
    }
    if (req.method === 'POST' && path === '/api/auth/verify') {
      const { email, code, type = 'email' } = await requestBody(req); const user = Object.values(store.users).find(u => u.email === normalizeEmail(email)); const recordKey = user && `${user.id}:${type}`; const record = recordKey && store.codes[recordKey];
      if (limited(`verify:${ip}:${user?.id || email || 'unknown'}`)) return json(res, 429, { error: 'Too many verification attempts. Wait a minute and try again.' });
      const validCode = record?.hash === sha(code || '');
      if (!user || !record || record.expiresAt < Date.now() || !validCode) {
        if (record) { record.attempts = (record.attempts || 0) + 1; if (record.attempts >= 5) delete store.codes[recordKey]; await persist(); }
        return json(res, 400, { error: 'That code is invalid or expired.' });
      }
      delete store.codes[recordKey];
      user.emailVerified = true; addActivity(user, 'verify', 'Email verified', user.email); await persist(); await deliverWelcomeEmail(user); return json(res, 200, { user: publicUser(user), next: 'complete', message: 'Your Auereo ID is verified.' });
    }
    if (req.method === 'POST' && path === '/api/auth/login') {
      if (limited(`login:${ip}`)) return json(res, 429, { error: 'Too many sign-in attempts. Wait a minute.' });
      const { email, password, remember } = await requestBody(req); const normalized = normalizeEmail(email); const user = Object.values(store.users).find(u => u.email === normalized);
      const validPassword = passwordMatches(password || '', user || DUMMY_PASSWORD);
      if (!user || !validPassword || (user.loginFailures?.lockUntil || 0) > Date.now()) {
        if (user) { recordLoginFailure(user); await persist(); }
        return json(res, 401, { error: 'Incorrect email or password.' });
      }
      if (!user.emailVerified) return json(res, 403, { error: 'Verify your email before signing in.', needsVerification: true, email: user.email, next: 'email' });
      resetLoginFailures(user);
      if (user.mfaEnabled) {
        const challenge = await createLoginChallenge(user, remember, req, ip);
        if (!challenge.challengeId) return json(res, 503, { error: 'Your second-factor provider is unavailable. Try again shortly.' });
        return json(res, 200, { mfaRequired: true, challengeId: challenge.challengeId, method: challenge.method, target: challenge.target, demoCode: challenge.demoCode });
      }
      return establishInteractiveSession(req, res, user, remember, ip, 'Password accepted');
    }
    if (req.method === 'POST' && path === '/api/auth/mfa/verify') {
      if (limited(`mfa:${ip}`, 8, 10 * 60000)) return json(res, 429, { error: 'Too many second-factor attempts. Wait and try again.' });
      const { challengeId, code } = await requestBody(req);
      const challengeKey = sha(challengeId || '');
      const challenge = store.loginChallenges[challengeKey];
      const candidate = challenge && challenge.expiresAt >= Date.now() ? store.users[challenge.userId] : null;
      const user = candidate && challenge.securityStamp === candidate.securityStamp ? candidate : null;
      const normalizedCode = String(code || '').trim().toUpperCase();
      const recoveryIndex = user ? (user.recoveryCodes || []).findIndex(value => value === sha(normalizedCode)) : -1;
      const validCode = Boolean(challenge && challenge.codeHash === sha(normalizedCode));
      const deviceMatches = challenge?.device === deviceName(req.headers['user-agent']);
      if (!user || !deviceMatches || (!validCode && recoveryIndex < 0)) {
        if (challenge) { challenge.attempts = (challenge.attempts || 0) + 1; if (challenge.attempts >= 5) delete store.loginChallenges[challengeKey]; await persist(); }
        return json(res, 400, { error: 'That sign-in code is invalid or expired.' });
      }
      delete store.loginChallenges[challengeKey];
      if (recoveryIndex >= 0) user.recoveryCodes.splice(recoveryIndex, 1);
      return establishInteractiveSession(req, res, user, challenge.remember, ip, recoveryIndex >= 0 ? 'Recovery code accepted' : 'Second factor accepted');
    }
    if (req.method === 'POST' && path === '/api/auth/logout') {
      if (!requireCsrf(req, res)) return; delete store.sessions[sha(sessionToken(req))]; await persist();
      return json(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookies() });
    }
    if (req.method === 'GET' && path === '/api/account/me') { const user = requireUser(req, res); if (!user) return; return json(res, 200, { user: publicUser(user) }); }
    if (req.method === 'PATCH' && path === '/api/account/me') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const { name } = await requestBody(req);
      if (!name?.trim() || name.trim().length > 80) return json(res, 400, { error: 'Enter a valid display name.' });
      if (req.appwriteAccount) await req.appwriteAccount.updateName({name: name.trim()});
      user.name = name.trim(); addActivity(user, 'profile', 'Profile updated', 'Display name changed'); await persist(); return json(res, 200, { user: publicUser(user) });
    }
    if (req.method === 'POST' && path === '/api/account/avatar') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return;
      const normalized = avatarImage((await requestBody(req)).image);
      if (!normalized) return json(res, 400, { error: 'Use a PNG, JPEG, or WebP image smaller than 48 KB after resizing.' });
      user.avatarImage = normalized;
      addActivity(user, 'profile', 'Profile photo updated', 'Account image changed');
      await persist();
      return json(res, 200, { user: publicUser(user) });
    }
    if (req.method === 'DELETE' && path === '/api/account/avatar') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return;
      delete user.avatarImage;
      addActivity(user, 'profile', 'Profile photo removed', 'Initials restored');
      await persist();
      return json(res, 200, { user: publicUser(user) });
    }
    if (req.method === 'GET' && path === '/api/account/preferences') {
      const user = requireUser(req, res); if (!user) return; return json(res, 200, { preferences: userPreferences(user) });
    }
    if (req.method === 'PATCH' && path === '/api/account/preferences') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const body = await requestBody(req);
      const rememberDays = Number(body.rememberDays);
      if (![7, 30, 90].includes(rememberDays)) return json(res, 400, { error: 'Choose a valid remembered-session duration.' });
      user.preferences = { securityAlerts: Boolean(body.securityAlerts), productUpdates: Boolean(body.productUpdates), weeklyDigest: Boolean(body.weeklyDigest), rememberDays };
      if (req.appwriteAccount) {
        const identity = await req.appwriteAccount.get();
        await req.appwriteAccount.updatePrefs({prefs: {...(identity.prefs || {}), ...user.preferences}});
      }
      addActivity(user, 'profile', 'Preferences updated', 'Notifications and session defaults changed'); await persist();
      return json(res, 200, { preferences: userPreferences(user) });
    }
    if (req.method === 'GET' && path === '/api/account/apps') { const user = requireUser(req, res); if (!user) return; return json(res, 200, { apps: user.apps || [] }); }
    if (req.method === 'GET' && path === '/api/account/storage') {
      const user = requireUser(req, res); if (!user) return;
      const usedBytes = byteSize(user);
      return json(res, 200, { storage: { usedBytes, maxUserBytes: MAX_USER_BYTES, usedPercent: Number((usedBytes / MAX_USER_BYTES * 100).toFixed(2)), activityEntries: (user.activity || []).length, activityLimit: MAX_ACTIVITY, connectedApps: (user.apps || []).length, connectedAppLimit: 100, serviceTargetUsers: MAX_USERS, serviceBudgetBytes: STORAGE_BUDGET_BYTES } });
    }
    if (req.method === 'DELETE' && path.startsWith('/api/account/apps/')) {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const appId = path.split('/').pop(); const app = user.apps.find(a => a.id === appId); if (!app) return json(res, 404, { error: 'App not found.' }); user.apps = user.apps.filter(a => a.id !== appId); const project = Object.values(store.projects).find(item => item.clientId === appId); if (project) project.authorizations = (project.authorizations || []).filter(item => item.userId !== user.id); addActivity(user, 'app', `${app.name} disconnected`, 'Access revoked'); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && path === '/api/account/activity') { const user = requireUser(req, res); if (!user) return; return json(res, 200, { activity: user.activity || [] }); }
    if (req.method === 'GET' && path === '/api/account/sessions') {
      const user = requireUser(req, res); if (!user) return;
      if (req.appwriteAccount) {
        const result = await req.appwriteAccount.listSessions();
        return json(res, 200, {sessions: result.sessions.map(session => ({id: session.$id, current: session.current, device: [session.clientName, session.osName].filter(Boolean).join(' on ') || 'Web browser', ip: maskIp(session.ip || ''), createdAt: session.$createdAt, lastSeenAt: session.$updatedAt, expiresAt: session.expire}))});
      }
      const current = sha(sessionToken(req));
      return json(res, 200, { sessions: Object.entries(store.sessions).filter(([, s]) => s.userId === user.id && !s.clientId).map(([key, s]) => ({ id: s.id, current: key === current, device: s.device, ip: maskIp(s.ip), createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt })) });
    }
    if (req.method === 'DELETE' && path.startsWith('/api/account/sessions/')) {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const sessionId = path.split('/').pop(); const current = sha(sessionToken(req));
      if (req.appwriteAccount) { await req.appwriteAccount.deleteSession({sessionId}); addActivity(user, 'security', 'Session revoked', 'A signed-in device was removed'); await persist(); return json(res, 200, {ok: true}); }
      for (const [key, session] of Object.entries(store.sessions)) if (session.userId === user.id && session.id === sessionId && key !== current) delete store.sessions[key];
      addActivity(user, 'security', 'Session revoked', 'A signed-in device was removed'); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/api/account/sessions/revoke-all') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const current = sha(sessionToken(req));
      if (req.appwriteAccount) { await req.appwriteAccount.deleteSessions(); addActivity(user, 'security', 'Other sessions revoked', 'Other Appwrite sessions were removed'); await persist(); return json(res, 200, {ok: true}); }
      for (const [key, session] of Object.entries(store.sessions)) if (session.userId === user.id && key !== current) delete store.sessions[key];
      addActivity(user, 'security', 'Other sessions revoked', 'Only this device remains signed in'); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && path === '/api/account/security') {
      const user = requireUser(req, res); if (!user) return; return json(res, 200, { score: securityScore(user), checks: [{ name: 'Email verified', complete: user.emailVerified }, { name: 'Two-step verification', complete: Boolean(user.mfaEnabled) }, { name: 'Recovery codes', complete: Boolean(user.recoveryCodes?.length) }, { name: 'Password refreshed', complete: Boolean(user.passwordChangedAt) }, { name: 'Security alerts', complete: userPreferences(user).securityAlerts }, { name: 'Session binding', complete: Boolean(user.securityStamp) }, { name: 'Password reuse protection', complete: Boolean(user.passwordHistory?.length) }], protections: ['Hashed one-time reset tokens', 'Account and IP login throttling', 'Exponential account lockout', 'Bound and expiring sessions', 'CSRF and same-origin enforcement', 'PKCE S256 and exact OAuth callbacks', 'Hashed API keys and refresh tokens', 'Automatic transient-data cleanup'], mfaEnabled: Boolean(user.mfaEnabled), mfaMethod: 'email', recoveryCodesGenerated: Boolean(user.recoveryCodes?.length), passwordChangedAt: user.passwordChangedAt, recommendations: [{ id: 'mfa', title: 'Enable two-step verification', complete: Boolean(user.mfaEnabled) }, { id: 'recovery', title: 'Create recovery codes', complete: Boolean(user.recoveryCodes?.length) }, { id: 'password', title: 'Refresh your password', complete: Boolean(user.passwordChangedAt) }, { id: 'alerts', title: 'Keep sign-in alerts enabled', complete: userPreferences(user).securityAlerts }] });
    }
    if (req.method === 'POST' && path === '/api/account/mfa') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return;
      const { enabled, method = 'email', currentPassword } = await requestBody(req);
      if (!passwordMatches(currentPassword || '', user)) return json(res, 400, { error: 'Confirm your current password to change two-step verification.' });
      if (method && method !== 'email') return json(res, 400, { error: 'Auereo sends sign-in codes to your verified email.' });
      if (enabled && !user.recoveryCodes?.length) return json(res, 400, { error: 'Generate and save recovery codes before enabling two-step verification.' });
      if (enabled && method === 'email' && !process.env.RESEND_API_KEY && !allowDemoVerification) return json(res, 503, { error: 'Email verification is not configured.' });
      user.mfaEnabled = Boolean(enabled);
      user.mfaMethod = 'email';
      const current = sha(sessionToken(req));
      user.securityStamp = id('stamp_');
      revokeUserCredentials(user.id, current);
      if (store.sessions[current]) store.sessions[current].securityStamp = user.securityStamp;
      for (const [key, challenge] of Object.entries(store.loginChallenges)) if (challenge.userId === user.id) delete store.loginChallenges[key];
      const eventId = id('evt_');
      addActivity(user, 'security', `Two-step verification ${enabled ? 'enabled' : 'disabled'}`, enabled ? 'Email codes required at sign-in' : 'Password-only sign-in restored');
      await persist();
      await deliverSecurityNotice(user, `Two-step verification ${enabled ? 'enabled' : 'disabled'}`, enabled ? `Sign-ins now require a code sent by ${method}.` : 'Your account no longer requires a second sign-in factor.', eventId);
      return json(res, 200, { enabled: user.mfaEnabled, method: user.mfaMethod });
    }
    if (req.method === 'POST' && path === '/api/account/recovery-codes') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const { currentPassword } = await requestBody(req);
      if (!passwordMatches(currentPassword || '', user)) return json(res, 400, { error: 'Confirm your current password to generate recovery codes.' });
      const values = Array.from({ length: 8 }, () => `${randomBytes(3).toString('hex').toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`); user.recoveryCodes = values.map(sha); addActivity(user, 'security', 'Recovery codes generated', 'Eight new one-time codes created'); await persist(); return json(res, 201, { codes: values });
    }
    if (req.method === 'POST' && path === '/api/account/password') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const { currentPassword, newPassword, confirmPassword } = await requestBody(req);
      if (req.appwriteAccount) {
        if (newPassword !== confirmPassword) return json(res, 400, {error: 'The password confirmation does not match.'});
        if (!strongPassword(newPassword)) return json(res, 400, {error: 'Use 8–128 characters with uppercase, lowercase, and a number, and avoid common passwords.'});
        await req.appwriteAccount.updatePassword({password: newPassword, oldPassword: currentPassword});
        user.passwordChangedAt = new Date().toISOString(); addActivity(user, 'security', 'Password changed', 'Password updated through Appwrite Auth'); await persist();
        return json(res, 200, {ok: true});
      }
      if (!passwordMatches(currentPassword || '', user)) return json(res, 400, { error: 'Current password is incorrect.' });
      if (newPassword !== confirmPassword) return json(res, 400, { error: 'The password confirmation does not match.' });
      if (!strongPassword(newPassword)) return json(res, 400, { error: 'Use 8–128 characters with uppercase, lowercase, and a number, and avoid common passwords.' });
      if (passwordContainsIdentity(newPassword, user.name, user.email)) return json(res, 400, { error: 'Your password must not contain your name or email.' });
      if (passwordWasUsed(newPassword, user)) return json(res, 400, { error: 'Choose a password you have not used recently.' });
      const current = sha(sessionToken(req));
      updatePassword(user, newPassword, current);
      const eventId = id('evt_');
      addActivity(user, 'security', 'Password changed', 'Password updated securely; other sessions revoked');
      await persist();
      await deliverSecurityNotice(user, 'Your Auereo password changed', 'Your password changed and other active sessions were signed out.', eventId);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && path === '/api/account/export') { const user = requireUser(req, res); if (!user) return; return json(res, 200, { exportedAt: new Date().toISOString(), profile: publicUser(user), connectedApps: user.apps || [], activity: user.activity || [] }, { 'Content-Disposition': 'attachment; filename="auereo-account-export.json"' }); }
    if (req.method === 'GET' && path === '/api/v1/projects') {
      const auth = requireApiKey(req, res, 'projects:read'); if (!auth) return; const projects = Object.values(store.projects).filter(project => project.ownerId === auth.user.id).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).map(publicProject); if (auth.touched) await persist(); return json(res, 200, paginate(req, projects));
    }
    if (req.method === 'GET' && path === '/api/v1/users') {
      const auth = requireApiKey(req, res, 'users:read'); if (!auth) return; const owned = new Map(Object.values(store.projects).filter(project => project.ownerId === auth.user.id).map(project => [project.clientId, project])), users = [];
      for (const account of Object.values(store.users)) for (const app of account.apps || []) { const project = owned.get(app.id); if (project) users.push({ id: account.id, name: account.name, email: account.email, verified: account.emailVerified, projectId: project.id, projectName: project.name, authorizedAt: app.authorizedAt, lastUsedAt: app.lastUsedAt }); }
      users.sort((a,b)=>new Date(b.lastUsedAt||b.authorizedAt)-new Date(a.lastUsedAt||a.authorizedAt)); if (auth.touched) await persist(); return json(res, 200, paginate(req, users));
    }
    if (req.method === 'GET' && path === '/api/v1/logs') {
      const auth = requireApiKey(req, res, 'logs:read'); if (!auth) return; const url = new URL(req.url, requestOrigin(req)), projectId = url.searchParams.get('project_id');
      const projects = Object.values(store.projects).filter(project => project.ownerId === auth.user.id && (!projectId || project.id === projectId)), logs = projects.flatMap(project => (project.logs || []).map(log => ({ ...log, projectId: project.id, projectName: project.name }))).sort((a, b) => new Date(b.at) - new Date(a.at));
      if (auth.touched) await persist(); return json(res, 200, paginate(req, logs, 50));
    }
    if (req.method === 'GET' && path === '/api/developer/summary') {
      const user = requireUser(req, res); if (!user) return; const projects = Object.values(store.projects).filter(project => project.ownerId === user.id);
      const projectIds = new Set(projects.map(project => project.clientId)); const connectedUsers = Object.values(store.users).filter(account => (account.apps || []).some(app => projectIds.has(app.id)));
      return json(res, 200, { projects: projects.map(publicProject), stats: { projects: projects.length, activeProjects: projects.filter(project => project.status === 'active').length, users: connectedUsers.length, authorizations: projects.reduce((total, project) => total + (project.authorizations || []).length, 0), apiRequests: projects.reduce((total, project) => total + (project.logs || []).filter(log => ['token','userinfo','authorize'].includes(log.type)).length, 0), webhooks: projects.filter(project => project.webhook?.active).length } });
    }
    if (req.method === 'GET' && path === '/api/developer/users') {
      const owner = requireUser(req, res); if (!owner) return; const projects = Object.values(store.projects).filter(project => project.ownerId === owner.id), owned = new Map(projects.map(project => [project.clientId, project]));
      const users = []; for (const account of Object.values(store.users)) for (const app of account.apps || []) { const project = owned.get(app.id); if (project) users.push({ id: account.id, name: account.name, email: account.email, verified: account.emailVerified, projectId: project.id, projectName: project.name, authorizedAt: app.authorizedAt || app.lastUsedAt, lastUsedAt: app.lastUsedAt }); }
      return json(res, 200, { users });
    }
    if (req.method === 'GET' && path === '/api/developer/logs') {
      const owner = requireUser(req, res); if (!owner) return; const url = new URL(req.url, requestOrigin(req)), projectId = url.searchParams.get('project_id'), limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      const projects = Object.values(store.projects).filter(project => project.ownerId === owner.id && (!projectId || project.id === projectId));
      const logs = projects.flatMap(project => (project.logs || []).map(log => ({ ...log, projectId: project.id, projectName: project.name }))).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
      return json(res, 200, { logs, meta: { count: logs.length, limit } });
    }
    if (req.method === 'GET' && path === '/api/developer/api-keys') {
      const owner = requireUser(req, res); if (!owner) return; const keys = Object.values(store.apiKeys).filter(key => key.ownerId === owner.id && !key.revokedAt).map(publicApiKey); return json(res, 200, { keys });
    }
    if (req.method === 'POST' && path === '/api/developer/api-keys') {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const { name, scopes = [], expiresInDays = 90 } = await requestBody(req);
      const allowedScopes = ['projects:read', 'users:read', 'logs:read'], cleanScopes = [...new Set(Array.isArray(scopes) ? scopes.filter(scope => allowedScopes.includes(scope)) : [])], days = Number(expiresInDays);
      if (!name?.trim() || name.trim().length > 50 || !cleanScopes.length || ![30, 90, 365].includes(days)) return json(res, 400, { error: 'Choose a name, at least one scope, and a valid expiration.' });
      if (Object.values(store.apiKeys).filter(key => key.ownerId === owner.id && !key.revokedAt).length >= 10) return json(res, 400, { error: 'You can keep up to 10 active API keys.' });
      const raw = id('auereo_pat_'), key = { id: id('key_'), ownerId: owner.id, name: name.trim(), prefix: `${raw.slice(0, 16)}…`, scopes: cleanScopes, createdAt: new Date().toISOString(), lastUsedAt: null, expiresAt: Date.now() + days * 86400000, revokedAt: null };
      store.apiKeys[sha(raw)] = key; addActivity(owner, 'security', 'Developer API key created', key.name); await persist(); return json(res, 201, { key: publicApiKey(key), token: raw });
    }
    if (req.method === 'DELETE' && path.startsWith('/api/developer/api-keys/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const keyId = path.split('/').pop(), entry = Object.entries(store.apiKeys).find(([, key]) => key.id === keyId && key.ownerId === owner.id && !key.revokedAt);
      if (!entry) return json(res, 404, { error: 'API key not found.' }); entry[1].revokedAt = new Date().toISOString(); addActivity(owner, 'security', 'Developer API key revoked', entry[1].name); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'PUT' && path.endsWith('/webhook') && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const project = store.projects[path.split('/')[4]]; if (!project || project.ownerId !== owner.id) return json(res, 404, { error: 'Project not found.' });
      const { url, events = [], active = true } = await requestBody(req); let endpoint; try { endpoint = new URL(url); } catch { return json(res, 400, { error: 'Enter a valid HTTPS webhook URL.' }); }
      const blockedHost = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?)$/i.test(endpoint.hostname);
      const allowedEvents = ['authorization.created', 'authorization.revoked', 'token.issued', 'project.updated'], cleanEvents = [...new Set(Array.isArray(events) ? events.filter(event => allowedEvents.includes(event)) : [])];
      if (endpoint.protocol !== 'https:' || blockedHost || !cleanEvents.length) return json(res, 400, { error: 'Use a public HTTPS URL and select at least one event.' });
      project.webhook = { url: endpoint.toString(), events: cleanEvents, active: Boolean(active), updatedAt: new Date().toISOString() }; project.updatedAt = new Date().toISOString(); addProjectLog(project, 'webhook', 'configured', 'Webhook configuration updated'); await persist();
      return json(res, 200, { webhook: publicProject(project).webhook });
    }
    if (req.method === 'POST' && path.endsWith('/test-webhook') && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const project = store.projects[path.split('/')[4]]; if (!project || project.ownerId !== owner.id || !project.webhook) return json(res, 404, { error: 'Configure a webhook first.' });
      const payload = { id: id('wh_evt_'), type: project.webhook.events[0], created: new Date().toISOString(), data: { project_id: project.id, test: true } };
      addProjectLog(project, 'webhook', 'previewed', `Test payload generated for ${project.webhook.url}`, { event: payload.type }); await persist();
      return json(res, 200, { endpoint: project.webhook.url, payload, checksum: sha(JSON.stringify(payload)), note: 'Preview generated without sending an external request.' });
    }
    if (req.method === 'POST' && path === '/api/developer/projects') {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const { name, redirectUri } = await requestBody(req); let callback;
      try { callback = callbackUrl(redirectUri); } catch (error) { return json(res, 400, { error: error.message }); }
      if (!name?.trim() || name.trim().length > 60) return json(res, 400, { error: 'Use a project name shorter than 60 characters.' });
      if (Object.values(store.projects).filter(project => project.ownerId === owner.id).length >= 12) return json(res, 400, { error: 'Auereo currently supports up to 12 projects per account.' });
      const rawSecret = id('auereo_secret_'), project = { id: id('prj_'), ownerId: owner.id, clientId: id('auereo_client_'), clientSecretHash: sha(rawSecret), name: name.trim(), redirectUris: [callback.toString()], status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), authorizations: [], logs: [] };
      store.projects[project.id] = project; clients.set(project.clientId, { clientId: project.clientId, name: project.name, clientSecretHash: project.clientSecretHash, redirectUris: project.redirectUris, projectId: project.id }); addProjectLog(project, 'project', 'created', 'OAuth project created'); addActivity(owner, 'app', 'Developer project created', project.name); await persist();
      return json(res, 201, { project: publicProject(project), clientSecret: rawSecret });
    }
    if (req.method === 'PATCH' && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const projectId = path.split('/')[4], project = store.projects[projectId]; if (!project || project.ownerId !== owner.id) return json(res, 404, { error: 'Project not found.' });
      const { name, redirectUri, status } = await requestBody(req); let callback; try { callback = callbackUrl(redirectUri); } catch (error) { return json(res, 400, { error: error.message }); }
      if (!name?.trim() || name.trim().length > 60 || !['active', 'paused'].includes(status)) return json(res, 400, { error: 'Check the project name and status.' });
      project.name = name.trim(); project.redirectUris = [callback.toString()]; project.status = status; project.updatedAt = new Date().toISOString(); clients.set(project.clientId, { clientId: project.clientId, name: project.name, clientSecretHash: project.clientSecretHash, redirectUris: project.redirectUris, projectId: project.id }); addProjectLog(project, 'project', 'updated', 'Project settings updated'); await persist(); return json(res, 200, { project: publicProject(project) });
    }
    if (req.method === 'POST' && path.endsWith('/rotate-secret') && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const projectId = path.split('/')[4], project = store.projects[projectId]; if (!project || project.ownerId !== owner.id) return json(res, 404, { error: 'Project not found.' });
      const rawSecret = id('auereo_secret_'); project.clientSecretHash = sha(rawSecret); project.updatedAt = new Date().toISOString(); clients.set(project.clientId, { clientId: project.clientId, name: project.name, clientSecretHash: project.clientSecretHash, redirectUris: project.redirectUris, projectId: project.id }); addProjectLog(project, 'security', 'succeeded', 'Client secret rotated'); addActivity(owner, 'security', 'Client secret rotated', project.name); await persist(); return json(res, 200, { clientSecret: rawSecret });
    }
    if (req.method === 'DELETE' && path.includes('/users/') && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const parts = path.split('/'), project = store.projects[parts[4]], account = store.users[parts[6]]; if (!project || project.ownerId !== owner.id || !account) return json(res, 404, { error: 'Connection not found.' });
      account.apps = (account.apps || []).filter(app => app.id !== project.clientId); project.authorizations = (project.authorizations || []).filter(item => item.userId !== account.id); addProjectLog(project, 'authorization', 'revoked', 'User authorization revoked', { userId: account.id }); addActivity(account, 'app', `${project.name} disconnected`, 'Access revoked by the developer'); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && path.startsWith('/api/developer/projects/')) {
      const owner = requireUser(req, res); if (!owner || !requireCsrf(req, res)) return; const projectId = path.split('/')[4], project = store.projects[projectId]; if (!project || project.ownerId !== owner.id) return json(res, 404, { error: 'Project not found.' });
      for (const account of Object.values(store.users)) account.apps = (account.apps || []).filter(app => app.id !== project.clientId); clients.delete(project.clientId); delete store.projects[projectId]; addActivity(owner, 'app', 'Developer project deleted', project.name); await persist(); return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && path === '/api/sso/config') return json(res, 200, { issuer: requestOrigin(req), authorization_endpoint: `${requestOrigin(req)}/api/oauth/authorize`, token_endpoint: `${requestOrigin(req)}/api/oauth/token`, userinfo_endpoint: `${requestOrigin(req)}/api/oauth/userinfo`, revocation_endpoint: `${requestOrigin(req)}/api/oauth/revoke`, introspection_endpoint: `${requestOrigin(req)}/api/oauth/introspect`, management_api: `${requestOrigin(req)}/api/v1`, button_script: `${requestOrigin(req)}/auereo-sso.js`, supported_scopes: ['openid', 'profile', 'email'], supported_themes: ['light', 'dark'], pkce_methods: ['S256'], grant_types: ['authorization_code', 'refresh_token'] });
    if (req.method === 'GET' && path === '/api/oauth/client') { const clientId = new URL(req.url, requestOrigin(req)).searchParams.get('client_id'), client = clients.get(clientId); if (!client) return json(res, 404, { error: 'Client not found.' }); return json(res, 200, { client: { clientId: client.clientId, name: client.name, initial: (client.name || client.clientId)[0].toUpperCase() } }); }
    if (req.method === 'GET' && path === '/api/oauth/authorize') {
      const url = new URL(req.url, requestOrigin(req)), clientId = url.searchParams.get('client_id'), redirect = url.searchParams.get('redirect_uri'), responseType = url.searchParams.get('response_type'), challenge = url.searchParams.get('code_challenge'), method = url.searchParams.get('code_challenge_method');
      if (!validRedirect(req, clientId, redirect) || responseType !== 'code') return json(res, 400, { error: 'invalid_request', error_description: 'Use a registered redirect URI and response_type=code.' });
      if (challenge && (method !== 'S256' || challenge.length < 43 || challenge.length > 128)) return json(res, 400, { error: 'invalid_request', error_description: 'PKCE must use a valid S256 code challenge.' });
      const client = clients.get(clientId); addProjectLog(client?.projectId && store.projects[client.projectId], 'authorize', 'started', 'Authorization request started');
      res.writeHead(302, { ...securityHeaders, Location: `/authorize.html?${url.searchParams.toString()}`, 'Cache-Control': 'no-store' }); return res.end();
    }
    if (req.method === 'POST' && path === '/api/oauth/consent') {
      const user = requireUser(req, res); if (!user || !requireCsrf(req, res)) return; const { client_id, redirect_uri, state, scope = 'openid profile email', code_challenge, code_challenge_method } = await requestBody(req);
      if (!validRedirect(req, client_id, redirect_uri)) return json(res, 400, { error: 'invalid_client' }); if (code_challenge && (code_challenge_method !== 'S256' || code_challenge.length < 43 || code_challenge.length > 128)) return json(res, 400, { error: 'invalid_request' });
      const client = clients.get(client_id); if (client.projectId && store.projects[client.projectId]?.status !== 'active') return json(res, 400, { error: 'This project is paused.' });
      const now = new Date().toISOString(), allowedScopes = [...new Set(String(scope).split(' ').filter(value => ['openid','profile','email'].includes(value)))]; if (!allowedScopes.includes('openid')) allowedScopes.unshift('openid');
      user.apps ||= []; const connected = user.apps.find(app => app.id === client_id), access = allowedScopes.filter(value => value !== 'openid').join(', ') || 'Basic identity';
      if (!connected && user.apps.length >= 100) return json(res, 400, { error: 'This account has reached its connected-app limit.' });
      if (connected) { connected.lastUsedAt = now; connected.access = access; } else user.apps.push({ id: client_id, name: client.name || client_id, initial: (client.name || client_id)[0].toUpperCase(), access, authorizedAt: now, lastUsedAt: now, trusted: true });
      if (client.projectId) { const project = store.projects[client.projectId]; project.authorizations ||= []; const authorization = project.authorizations.find(item => item.userId === user.id); if (authorization) authorization.lastUsedAt = now; else project.authorizations.push({ userId: user.id, authorizedAt: now, lastUsedAt: now }); addProjectLog(project, 'authorization', 'succeeded', 'User granted application access', { scopes: allowedScopes, userId: user.id }); }
      const code = id('code_'); store.authCodes[sha(code)] = { userId: user.id, clientId: client_id, scope: allowedScopes.join(' '), codeChallenge: code_challenge || null, expiresAt: Date.now() + 300000 }; addActivity(user, 'app', 'Application authorized', client.name || client_id); await persist();
      return json(res, 200, { redirect_to: `${redirect_uri}?code=${code}&state=${encodeURIComponent(state || '')}` });
    }
    if (req.method === 'POST' && path === '/api/oauth/token') {
      if (limited(`oauth-token:${ip}`)) return json(res, 429, { error: 'rate_limited' }); const body = await requestBody(req), client = clients.get(body.client_id);
      if (!validClientSecret(client, body.client_secret)) return json(res, 401, { error: 'invalid_client' });
      let userId, scope;
      if (body.grant_type === 'authorization_code') {
        const grant = store.authCodes[sha(body.code || '')];
        if (!grant || grant.clientId !== body.client_id || grant.expiresAt < Date.now() || (grant.codeChallenge && pkceChallenge(body.code_verifier || '') !== grant.codeChallenge)) return json(res, 400, { error: 'invalid_grant' });
        delete store.authCodes[sha(body.code)]; userId = grant.userId; scope = grant.scope;
      } else if (body.grant_type === 'refresh_token') {
        const refresh = store.refreshTokens[sha(body.refresh_token || '')];
        if (!refresh || refresh.clientId !== body.client_id || refresh.expiresAt < Date.now()) return json(res, 400, { error: 'invalid_grant' });
        delete store.refreshTokens[sha(body.refresh_token)]; userId = refresh.userId; scope = refresh.scope;
      } else return json(res, 400, { error: 'unsupported_grant_type' });
      const accessToken = id(), refreshToken = id('auereo_refresh_'), now = Date.now();
      store.sessions[sha(accessToken)] = { id: id('ses_'), userId, clientId: body.client_id, scope, createdAt: now, lastSeenAt: now, expiresAt: now + 3600000, device: 'OAuth client', ip: 'server' };
      store.refreshTokens[sha(refreshToken)] = { userId, clientId: body.client_id, scope, createdAt: now, expiresAt: now + 2592000000 };
      addProjectLog(client.projectId && store.projects[client.projectId], 'token', 'succeeded', `${body.grant_type} token issued`); await persist();
      return json(res, 200, { access_token: accessToken, refresh_token: refreshToken, token_type: 'Bearer', expires_in: 3600, refresh_expires_in: 2592000, scope });
    }
    if (req.method === 'POST' && path === '/api/oauth/revoke') {
      const { token, client_id, client_secret } = await requestBody(req), client = clients.get(client_id); if (!validClientSecret(client, client_secret)) return json(res, 401, { error: 'invalid_client' });
      delete store.sessions[sha(token || '')]; delete store.refreshTokens[sha(token || '')]; addProjectLog(client.projectId && store.projects[client.projectId], 'token', 'revoked', 'OAuth token revoked'); await persist(); return json(res, 200, { revoked: true });
    }
    if (req.method === 'POST' && path === '/api/oauth/introspect') {
      const { token, client_id, client_secret } = await requestBody(req), client = clients.get(client_id); if (!validClientSecret(client, client_secret)) return json(res, 401, { error: 'invalid_client' });
      const record = store.sessions[sha(token || '')] || store.refreshTokens[sha(token || '')], active = Boolean(record && record.clientId === client_id && record.expiresAt >= Date.now());
      return json(res, 200, active ? { active: true, client_id, sub: record.userId, scope: record.scope, exp: Math.floor(record.expiresAt / 1000), token_type: store.sessions[sha(token || '')] ? 'access_token' : 'refresh_token' } : { active: false });
    }
    if (req.method === 'GET' && path === '/api/oauth/userinfo') {
      const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), session = store.sessions[sha(raw)], user = session && session.clientId && session.expiresAt >= Date.now() ? store.users[session.userId] : null; if (!user) return json(res, 401, { error: 'Invalid or expired access token.' });
      const scopes = new Set(String(session.scope || 'openid profile email').split(' ')), claims = { sub: user.id, updated_at: user.passwordChangedAt || user.createdAt }; if (scopes.has('profile')) claims.name = user.name; if (scopes.has('email')) { claims.email = user.email; claims.email_verified = user.emailVerified; }
      const client = clients.get(session.clientId); addProjectLog(client?.projectId && store.projects[client.projectId], 'userinfo', 'succeeded', 'UserInfo claims returned'); session.lastSeenAt = Date.now(); await persist(); return json(res, 200, claims);
    }
    json(res, 404, { error: 'Not found' });
  } catch (error) {
    if (error?.code === 401) return json(res, 401, {error: 'Your Appwrite session has expired. Sign in again.', code: 'session_expired'});
    const expected = Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 600;
    const conflict = error?.code === 'STORAGE_CONFLICT';
    const status = conflict ? 409 : expected ? Number(error.statusCode) : 500;
    if (status >= 500) console.error(`Auereo API request failed (${res.requestId}): ${error?.code || error?.message || 'unknown error'}`);
    json(res, status, {
      error: conflict ? error.message : expected ? error.message : 'Auereo could not complete this request. Try again shortly.',
      code: conflict ? 'storage_conflict' : status === 507 ? 'storage_capacity' : expected ? 'invalid_request' : 'internal_error',
      requestId: res.requestId
    });
  }
}

function defaultApps() {
  return [];
}
function maskIp(value = '') { const parts = value.split('.'); return parts.length === 4 ? `${parts[0]}.${parts[1]}.*.*` : value.slice(0, 8) + '…'; }

async function ensureStorageReady({ force = false } = {}) {
  if (storageReady) return true;
  if (storageInitializationPromise) return storageInitializationPromise;
  const now = Date.now();
  if (!force && now - lastStorageInitializationAttempt < 1500) return false;
  lastStorageInitializationAttempt = now;
  storageInitializationPromise = (async () => {
    try {
      await loadStore();
      storageReady = true;
      storageStartupError = null;
      console.log(`Auereo storage ready (${STORAGE_DRIVER})`);
      return true;
    } catch (error) {
      storageReady = false;
      storageStartupError = error;
      console.error(`Auereo storage initialization failed: ${error?.code || error?.message || 'unknown error'}`);
      return false;
    } finally {
      storageInitializationPromise = null;
    }
  })();
  return storageInitializationPromise;
}

await ensureStorageReady({ force: true });

export const requestHandler = async (req, res) => {
  res.requestId = id('req_');
  const path = new URL(req.url, `http://${req.headers.host}`).pathname;
  if (path === '/api/v1/health') {
    if (!storageReady) await ensureStorageReady();
    if (!storageReady) return json(res, 503, { status: 'degraded', service: 'auereo-identity', version: '1.4', storage: { driver: STORAGE_DRIVER, ready: false, retryable: true }, time: new Date().toISOString() });
    try {
      return json(res, 200, { status: 'operational', service: 'auereo-identity', version: '1.4', storage: await storageHealth(), time: new Date().toISOString() });
    } catch (error) {
      storageReady = false;
      storageStartupError = error;
      console.error(`Auereo storage health check failed: ${error?.code || error?.message || 'unknown error'}`);
      return json(res, 503, { status: 'degraded', service: 'auereo-identity', version: '1.4', storage: { driver: STORAGE_DRIVER, ready: false }, time: new Date().toISOString() });
    }
  }
  if (path === '/.well-known/openid-configuration') return json(res, 200, { issuer: requestOrigin(req), authorization_endpoint: `${requestOrigin(req)}/api/oauth/authorize`, token_endpoint: `${requestOrigin(req)}/api/oauth/token`, userinfo_endpoint: `${requestOrigin(req)}/api/oauth/userinfo`, revocation_endpoint: `${requestOrigin(req)}/api/oauth/revoke`, introspection_endpoint: `${requestOrigin(req)}/api/oauth/introspect`, scopes_supported: ['openid','profile','email'], response_types_supported: ['code'], grant_types_supported: ['authorization_code','refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['client_secret_post'], claims_supported: ['sub','name','email','email_verified'] });
  if (path.startsWith('/api/')) {
    if (!storageReady && path !== '/api/sso/config') await ensureStorageReady();
    if (!storageReady && path !== '/api/sso/config') return json(res, 503, { error: 'Auereo storage is temporarily unavailable.', code: 'storage_unavailable' });
    return api(req, res, path);
  }
  const protectedPages = new Set(['/account.html', '/apps.html', '/activity.html', '/security.html', '/sessions.html', '/profile.html', '/privacy.html', '/preferences.html', '/developers.html']);
  if (!APPWRITE_AUTH_ENABLED && protectedPages.has(path) && !sessionUser(req)) { res.writeHead(302, { ...securityHeaders, Location: '/?signin=1' }); return res.end(); }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (file.includes('..')) { res.writeHead(403, securityHeaders); return res.end(); }
  try {
    const data = await readFile(join(process.cwd(), 'public', file));
    const isPublicEmbed = file === 'auereo-sso.js' || file === 'auereo-email-mark.svg' || file === 'auereo-email-mark.png';
    const embedHeaders = isPublicEmbed ? { 'Cross-Origin-Resource-Policy': 'cross-origin', 'Access-Control-Allow-Origin': '*' } : {};
    const extension = extname(file);
    const cacheControl = extension === '.html' ? 'no-cache' : ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.mp4', '.webm', '.woff2'].includes(extension) ? 'public, max-age=2592000' : 'public, max-age=3600, must-revalidate';
    res.writeHead(200, { ...securityHeaders, ...embedHeaders, 'Content-Type': mime[extension] || 'application/octet-stream', 'Cache-Control': cacheControl, 'Content-Length': data.length }); res.end(data);
  }
  catch { res.writeHead(404, securityHeaders); res.end('Not found'); }
};

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const server = createServer(requestHandler);
  server.on('error', error => console.error(`Auereo HTTP server failed: ${error?.code || error?.message || 'unknown error'}`));
  server.listen(PORT, () => console.log(`Auereo ID listening on ${PORT}; storage=${storageReady ? 'ready' : 'degraded'}${storageStartupError ? '; check storage settings' : ''}`));
}
