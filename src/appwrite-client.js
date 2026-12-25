import {Account, Client, ID} from 'appwrite';

export const APPWRITE_ENDPOINT = 'https://fra.cloud.appwrite.io/v1';
export const APPWRITE_PROJECT_ID = '6b2ebf4b00153a2d41f7';
export const APPWRITE_PROJECT_NAME = 'Auereo';
export const AUEREO_API_ORIGIN = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ? ''
  : process.env.AUEREO_API_ORIGIN || 'https://auereo-api.fra.appwrite.run';

export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${AUEREO_API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
}

export const appwriteClient = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID);
export const account = new Account(appwriteClient);
export {ID};

let jwtCache = {value: '', expiresAt: 0};

export function clearAppwriteJWT() {
  jwtCache = {value: '', expiresAt: 0};
}

export async function getAppwriteJWT() {
  if (jwtCache.value && jwtCache.expiresAt > Date.now() + 30_000) return jwtCache.value;
  const result = await account.createJWT({duration: 900});
  jwtCache = {value: result.jwt, expiresAt: Date.now() + 12 * 60_000};
  return result.jwt;
}

export function appwriteError(error, fallback = 'Unable to complete that request.') {
  if (error?.code === 401) return new Error('Your session has expired. Sign in again.');
  if (error?.code === 409) return new Error('An account with this email already exists.');
  if (error?.code === 429) return new Error('Too many attempts. Wait a moment and try again.');
  return new Error(error?.message || fallback);
}

export async function authorizedFetch(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const jwt = await getAppwriteJWT();
    const method = options.method || 'GET';
    const response = await fetch(apiUrl(url), {
      ...options,
      method,
      signal: controller.signal,
      credentials: AUEREO_API_ORIGIN ? 'omit' : 'same-origin',
      headers: {
        ...(options.body ? {'Content-Type': 'application/json'} : {}),
        'X-Auereo-Appwrite-JWT': jwt,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearAppwriteJWT();
      location.href = `/signin?return_to=${encodeURIComponent(location.pathname + location.search)}`;
      throw new Error('Your session has expired.');
    }
    if (!response.ok) throw new Error(data.error || 'Auereo could not complete that request.');
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('The request timed out. Try again.');
    throw error instanceof Error ? error : appwriteError(error);
  } finally {
    clearTimeout(timeout);
  }
}

export async function signOutAppwrite() {
  try { await account.deleteSession({sessionId: 'current'}); }
  finally { clearAppwriteJWT(); }
}
