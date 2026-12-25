import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = await mkdtemp(join(tmpdir(), 'auereo-auth-smoke-'));
process.env.AUEREO_STORAGE = 'json';
process.env.AUEREO_DATA_DIR = testDirectory;
process.env.NODE_ENV = 'development';
process.env.PUBLIC_ORIGIN = 'http://127.0.0.1';

const { requestHandler } = await import('../server.js');
const server = createServer(requestHandler);
await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
const origin = `http://127.0.0.1:${server.address().port}`;

const request = async (method, path, body, cookie = '') => {
  const response = await fetch(origin + path, {
    method,
    redirect: 'manual',
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { response, json: await response.json() };
};

try {
  const email = 'security-smoke@example.com';
  const password = 'AuereoSmoke123!';
  const registered = await request('POST', '/api/auth/register', { name: 'Security Smoke', email, password, terms: true });
  assert.equal(registered.response.status, 201);
  assert.match(registered.json.demoCode, /^\d{6}$/);

  const emailVerified = await request('POST', '/api/auth/verify', { email, type: 'email', code: registered.json.demoCode });
  assert.equal(emailVerified.response.status, 200);
  assert.equal(emailVerified.json.next, 'complete');

  const signedIn = await request('POST', '/api/auth/login', { email, password, remember: true });
  assert.equal(signedIn.response.status, 200);
  assert.equal(signedIn.response.headers.get('x-content-type-options'), 'nosniff');

  const persisted = JSON.parse(await readFile(join(testDirectory, 'store.json'), 'utf8'));
  assert.equal(Object.keys(persisted.users).length, 1);
  assert.equal(Object.keys(persisted.sessions).length, 1);
  console.log('Auereo standalone auth smoke test passed.');
} finally {
  await new Promise(resolve => server.close(resolve));
  await rm(testDirectory, { recursive: true, force: true });
}
