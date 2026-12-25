import {Readable} from 'node:stream';

const SITE_ORIGIN = String(process.env.PUBLIC_ORIGIN || 'https://auereo.xyz').replace(/\/+$/, '');
const ALLOWED_ORIGINS = new Set([
  SITE_ORIGIN,
  'https://auereo.xyz',
  'https://www.auereo.xyz',
  'https://developer.auereo.xyz',
  'https://auereo.appwrite.network',
  ...String(process.env.PUBLIC_ORIGINS || '').split(',').map(value => value.trim().replace(/\/+$/, '')).filter(Boolean)
]);
const allowedOrigin = origin => !origin || ALLOWED_ORIGINS.has(origin.replace(/\/+$/, ''));

function nodeRequest(req) {
  const body = req.bodyText ? Buffer.from(req.bodyText) : Buffer.alloc(0);
  const stream = Readable.from(body.length ? [body] : []);
  stream.method = req.method;
  stream.url = `${req.path || '/'}${req.queryString ? `?${req.queryString}` : ''}`;
  stream.headers = Object.fromEntries(Object.entries(req.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
  stream.headers.host ||= req.host;
  stream.headers['x-forwarded-proto'] ||= req.scheme || 'https';
  stream.headers['x-forwarded-for'] ||= stream.headers['x-appwrite-client-ip'] || 'appwrite-edge';
  stream.socket = {remoteAddress: stream.headers['x-forwarded-for']};
  return stream;
}

function runNodeHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let status = 200;
    let headers = {};
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      resolve({status, headers, body: Buffer.concat(chunks).toString('utf8')});
    };
    const response = {
      requestId: '',
      writeHead(code, values = {}) { status = code; headers = {...headers, ...values}; return response; },
      setHeader(key, value) { headers[key] = value; },
      getHeader(key) { return headers[key]; },
      end(value) { if (value !== undefined && value !== null) chunks.push(Buffer.isBuffer(value) ? value : Buffer.from(String(value))); finish(); return response; }
    };
    Promise.resolve(handler(nodeRequest(req), response)).then(() => { if (!ended) finish(); }, reject);
  });
}

export default async ({req, res, error}) => {
  const origin = String(req.headers?.origin || '');
  const cors = allowedOrigin(origin) ? {
    'Access-Control-Allow-Origin': origin || SITE_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Auereo-Appwrite-JWT, X-CSRF-Token',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Cross-Origin-Resource-Policy': 'cross-origin'
  } : {};

  if (origin && !allowedOrigin(origin)) return res.json({error: 'Origin not allowed.'}, 403, cors);
  // Appwrite's empty response helper drops custom headers.
  if (req.method === 'OPTIONS') return res.text('', 204, cors);

  process.env.PUBLIC_ORIGIN ||= SITE_ORIGIN;
  process.env.AUEREO_STORAGE = 'appwrite';
  process.env.APPWRITE_API_KEY ||= process.env.APPWRITE_FUNCTION_API_KEY || req.headers?.['x-appwrite-key'] || '';
  try {
    const {requestHandler} = await import('../../../server.js');
    const result = await runNodeHandler(requestHandler, req);
    const headers = {...result.headers, ...cors};
    delete headers['Content-Length'];
    delete headers['content-length'];
    return res.text(result.body, result.status, headers);
  } catch (cause) {
    error(`Auereo API adapter failed: ${cause?.code || cause?.message || 'unknown error'}`);
    return res.json({error: 'Auereo could not complete this request.', code: 'function_error'}, 500, cors);
  }
};
