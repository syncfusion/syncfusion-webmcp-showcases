// Server for the IT Incident Desk: http://localhost:4410  (binds 127.0.0.1 only)
//
//  GET  /                    the demo page (static, from dist/)
//  GET  /api/config          { mcpUrl, mcpToken?, license? }: the MCP endpoint and shared token for the page's own MCP client,
//                            and the Syncfusion license key when .env sets SYNCFUSION_LICENSE_KEY
//  POST /api/chat            OpenAI-format chat completion forwarded to the configured AI provider (the key stays here)
//
//  Reference MCP host (MCP Streamable HTTP, JSON responses, MCP authorization = OAuth 2.1):
//  POST /mcp                 initialize, tools/list, tools/call, ping (DELETE /mcp ends the session)
//  GET  /.well-known/oauth-protected-resource[/mcp]   RFC 9728 protected resource metadata
//  GET  /.well-known/oauth-authorization-server       RFC 8414 authorization server metadata
//  POST /oauth/register      RFC 7591 dynamic client registration (public clients, PKCE)
//  GET  /oauth/authorize     authorization code + PKCE (S256): local sign-in page (demo users)
//  POST /oauth/token         authorization_code and refresh_token grants (refresh tokens rotate)
//  POST /oauth/revoke        RFC 7009 token revocation
//  A 401 from /mcp carries WWW-Authenticate: Bearer resource_metadata="…", so MCP clients
//  start the browser sign-in by themselves. Each MCP session is bound to the signed-in user, and every relayed call
//  carries that identity; the page runs it with that user's context, not the user selected on the page.
//
//  Page bridge (the controls live in the page; it runs every MCP call through its core registry on the "mcp" transport):
//  GET  /bridge/events?page=<id>  SSE per page tab; first event gives the page its bridge key
//  POST /bridge/claim             the page that the person is using claims the relay (focus, or before its own MCP question)
//  POST /bridge/result            the page posts a call's result back (page id + key + request id must match)
//
// Settings (.env in the sample folder, or the environment; see README "Connect an AI provider" and "Connect an MCP client"):
//  AI_PROVIDER and that provider's settings: Azure OpenAI, OpenAI, Gemini, Cloudflare AI Gateway or OpenRouter (ai-providers.mjs)
//  MCP_USER_JORDAN_PASSWORD, MCP_USER_ALEX_PASSWORD, MCP_USER_MORGAN_PASSWORD   sign-in passwords (demo defaults + warning)
//  MCP_READ_ONLY=true            MCP callers may only run read tools (whatever their role)
//  MCP_STATIC_TOKEN_MODE=on|off  shared bearer token; calls run as the page's selected user. Default on
//  MCP_TOKEN                     fixed shared token for this mode (otherwise random per start)
//  MCP_ACCESS_TOKEN_TTL / MCP_REFRESH_TOKEN_TTL   seconds (default 600 / 28800)
//
// Every response carries Origin-Agent-Cluster: ?1, which the core's WebMCP transport requires. Tokens are never logged.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatPayload, resolveProvider } from './ai-providers.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'); // the sample folder: .env and dist/ live there
const dist = join(root, 'dist');
const port = Number(process.env.PORT ?? 4410);
const HOST = '127.0.0.1';
const ISSUER = `http://localhost:${port}`;
const RESOURCE = `${ISSUER}/mcp`;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.map': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };

function readDotEnv() {
  const env = {};
  const file = join(root, '.env');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m || line.trim().startsWith('#')) continue;
      env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return env;
}
const dotEnv = readDotEnv();
const setting = (k, d = '') => process.env[k] ?? dotEnv[k] ?? d;
const flag = (k, d) => /^(1|true|on|yes)$/i.test(setting(k, d));

// Read on each request, so an edit to .env takes effect without a restart.
function loadEnv() {
  const env = readDotEnv();
  const pick = (k) => String(process.env[k] ?? env[k] ?? '').trim();
  const ai = resolveProvider(pick);
  return { ai, live: Boolean(ai && !ai.missing.length), license: pick('SYNCFUSION_LICENSE_KEY') };
}
const notConfigured = (ai) => ai?.error ?? (ai?.missing.length
  ? `${ai.label} is not configured: set ${ai.missing.join(', ')} in .env.`
  : 'No AI provider configured. Set AI_PROVIDER and its settings in .env (see .env.example).');

// ---- Settings --------------------------------------------------------------------------------------------------
const STATIC_MODE = flag('MCP_STATIC_TOKEN_MODE', 'on');
const mcpToken = setting('MCP_TOKEN') || randomUUID();
const READ_ONLY = flag('MCP_READ_ONLY', 'false');
const ACCESS_TTL = Number(setting('MCP_ACCESS_TOKEN_TTL', '600'));
const REFRESH_TTL = Number(setting('MCP_REFRESH_TOKEN_TTL', '28800'));
const CODE_TTL = 60;

// Demo users. Roles map to permissions in the page (src/webmcp/webmcp.js ROLE_PERMISSIONS). A real deployment takes the user and
// roles from the company IdP instead (see README "Security notes").
const USERS = {
  alex: { userId: 'alex', label: 'Alex (Service desk manager)', roles: ['Manager'] },
  jordan: { userId: 'jordan', label: 'Jordan (Support engineer)', roles: ['Engineer'] },
  morgan: { userId: 'morgan', label: 'Morgan (Team lead)', roles: ['Lead'] },
};
const defaultedPasswords = [];
const PASSWORDS = Object.fromEntries(Object.keys(USERS).map((id) => {
  const key = `MCP_USER_${id.toUpperCase()}_PASSWORD`;
  const v = setting(key);
  if (!v) defaultedPasswords.push(key);
  return [id, v || `${id}-demo`];
}));

// ---- Helpers ---------------------------------------------------------------------------------------------------
const sha256 = (s) => createHash('sha256').update(String(s)).digest();
/** Constant-time string comparison (hash first, so lengths never leak). */
const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(sha256(a), sha256(b));
const newToken = (prefix) => `${prefix}_${randomBytes(32).toString('base64url')}`;
const tokenKey = (t) => sha256(t).toString('hex'); // stores keep only hashes of tokens and codes
const now = () => Math.floor(Date.now() / 1000);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function readBody(req) {
  return new Promise((ok, fail) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1_000_000) { fail(new Error('Request too large')); req.destroy(); } });
    req.on('end', () => ok(data));
    req.on('error', fail);
  });
}
async function readForm(req) {
  const raw = await readBody(req);
  if (/application\/json/.test(req.headers['content-type'] ?? '')) { try { return JSON.parse(raw || '{}'); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
}

const BASE_HEADERS = { 'origin-agent-cluster': '?1', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
function sendJson(res, status, payload, extra = {}) {
  res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', ...extra });
  res.end(JSON.stringify(payload));
}
const oauthError = (res, status, error, description, extra) => sendJson(res, status, { error, error_description: description }, extra);

// Origins allowed to call this server from a browser: the demo page itself.
const OWN_ORIGINS = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`]);
const OWN_HOSTS = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);

// Fixed-window rate limit per client address and bucket.
const hits = new Map();
function limited(req, bucket, max, windowS = 60) {
  const key = `${bucket}|${req.socket.remoteAddress}`;
  const t = now();
  const h = hits.get(key);
  if (!h || h.reset <= t) { hits.set(key, { n: 1, reset: t + windowS }); return false; }
  h.n += 1;
  return h.n > max;
}

// ---- Model proxy -----------------------------------------------------------------------------------------------
async function handleChat(req, res) {
  // The page and the agents on this machine only: a page on another site may not spend the AI key.
  if (req.headers.origin && !OWN_ORIGINS.has(req.headers.origin)) { res.writeHead(403, BASE_HEADERS); res.end(); return; }
  const { ai, live } = loadEnv();
  if (!live) { sendJson(res, 503, { error: notConfigured(ai) }); return; }
  let body;
  try { body = JSON.parse((await readBody(req)) || '{}'); } catch { sendJson(res, 400, { error: 'The request body is not JSON.' }); return; }
  const payload = chatPayload(ai, body);
  // One retry when the connection drops (a network error, not an HTTP error).
  let upstream;
  for (let attempt = 1; ; attempt += 1) {
    try {
      upstream = await fetch(ai.url, { method: 'POST', headers: { 'content-type': 'application/json', ...ai.headers }, body: payload, signal: AbortSignal.timeout(90_000) });
      break;
    } catch (error) {
      console.error(`Model call attempt ${attempt} failed: ${error?.cause?.code ?? error?.message}`);
      if (attempt >= 2) { sendJson(res, 502, { error: `Model call failed: ${error?.cause?.code ?? error?.message}` }); return; }
    }
  }
  const text = await upstream.text();
  if (!upstream.ok) {
    console.error(`${ai.label} call failed: ${upstream.status} ${text.slice(0, 300)}`);
    // A busy AI service (its rate limit) stays a 429, with the wait it asks for: the page tries again after it.
    if (upstream.status === 429) {
      const ms = Number(upstream.headers.get('retry-after-ms')), secs = Number(upstream.headers.get('retry-after'));
      const wait = Math.ceil(ms > 0 ? ms / 1000 : secs > 0 ? secs : 0);
      sendJson(res, 429, { error: 'The AI service is busy (rate limit).' }, wait ? { 'retry-after': String(wait) } : {});
      return;
    }
    sendJson(res, 502, { error: `${ai.label} call failed (${upstream.status}): ${text.slice(0, 300)}` });
    return;
  }
  res.writeHead(200, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8' });
  res.end(text);
}

// ---- OAuth 2.1 authorization server (in memory; a restart signs everyone out) -----------------------------------
const SCOPES = ['desk:read', 'desk:write'];
const clients = new Map();      // client_id → { client_id, client_name, redirect_uris, client_id_issued_at }
const pendingAuth = new Map();  // request id → validated /authorize parameters (10 min)
const codes = new Map();        // hash(code) → { clientId, redirectUri, challenge, resource, scope, userId, exp }
const accessTokens = new Map(); // hash(token) → { clientId, userId, scope, resource, exp, family }
const refreshTokens = new Map(); // hash(token) → { clientId, userId, scope, resource, exp, family }

const isLoopback = (u) => u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
function validRedirect(uri) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (isLoopback(u) || u.protocol === 'https:') return true;
    // Private-use schemes of native apps (RFC 8252 7.1), e.g. myapp://. Never javascript:/data:/file:.
    return /^[a-z][a-z0-9+.-]*\.?[a-z0-9+.-]*:$/i.test(u.protocol) && !['http:', 'javascript:', 'data:', 'file:', 'vbscript:'].includes(u.protocol);
  } catch { return false; }
}
/** Registered redirect match; loopback redirects may use any port (RFC 8252 7.3). */
function redirectMatches(client, uri) {
  if (client.redirect_uris.includes(uri)) return true;
  try {
    const u = new URL(uri);
    if (!isLoopback(u)) return false;
    return client.redirect_uris.some((r) => { const v = new URL(r); return isLoopback(v) && v.hostname === u.hostname && v.pathname === u.pathname && v.search === u.search; });
  } catch { return false; }
}
const sameResource = (r) => typeof r === 'string' && r.replace(/\/+$/, '') === RESOURCE;
const pkceS256 = (verifier) => createHash('sha256').update(verifier).digest('base64url');
function normalizeScope(scope) {
  const asked = String(scope ?? '').split(/\s+/).filter(Boolean);
  const granted = asked.length ? asked.filter((s) => SCOPES.includes(s)) : [...SCOPES];
  return (granted.length ? granted : ['desk:read']).join(' ');
}

const PRM = () => ({
  resource: RESOURCE,
  authorization_servers: [ISSUER],
  scopes_supported: SCOPES,
  bearer_methods_supported: ['header'],
  resource_name: 'IT Incident Desk MCP server',
});
const ASM = () => ({
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/oauth/authorize`,
  token_endpoint: `${ISSUER}/oauth/token`,
  registration_endpoint: `${ISSUER}/oauth/register`,
  revocation_endpoint: `${ISSUER}/oauth/revoke`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  scopes_supported: SCOPES,
  authorization_response_iss_parameter_supported: true,
});

async function handleRegister(req, res) {
  if (limited(req, 'register', 20)) return oauthError(res, 429, 'too_many_requests', 'Too many registrations; try again in a minute.');
  const body = await readForm(req);
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every((u) => typeof u === 'string' && validRedirect(u))) {
    return oauthError(res, 400, 'invalid_redirect_uri', 'redirect_uris must be loopback http, https or a private-use scheme.');
  }
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none') {
    return oauthError(res, 400, 'invalid_client_metadata', 'Only public clients (token_endpoint_auth_method "none") are supported.');
  }
  if (clients.size > 500) clients.delete(clients.keys().next().value);
  const client = {
    client_id: randomUUID(),
    client_id_issued_at: now(),
    client_name: String(body.client_name ?? 'MCP client').slice(0, 80),
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: SCOPES.join(' '),
  };
  clients.set(client.client_id, client);
  console.log(`[oauth] registered client "${client.client_name}"`);
  sendJson(res, 201, client);
}

function signInPage(rid, client, redirectUri, error = '') {
  const host = (() => { try { const u = new URL(redirectUri); return u.host || u.protocol; } catch { return '?'; } })();
  const users = Object.values(USERS).map((u, i) => `<label class="u"><input type="radio" name="user" value="${u.userId}" ${i === 0 ? 'checked' : ''}>
    <b>${esc(u.label.split(' ')[0])}</b><span>${esc(u.roles.join(', '))}</span></label>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in: IT Incident Desk MCP</title><style>
:root{color-scheme:light dark;--bg:#f5f7fa;--card:#fff;--fg:#1d2733;--muted:#5d6b7a;--line:#d8dee6;--accent:#2563eb;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#11161c;--card:#1a2129;--fg:#e6edf3;--muted:#9aa7b4;--line:#2c3743;--accent:#5b9cff;--bad:#ff8a80}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
form{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:24px;max-width:380px;width:100%}
h1{font-size:19px;margin:0 0 4px}p{margin:0 0 14px;color:var(--muted);font-size:13px}
.u{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:9px 12px;margin:6px 0;cursor:pointer}
.u span{margin-left:auto;color:var(--muted);font-size:13px}
input[type=password]{width:100%;box-sizing:border-box;padding:9px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit;margin:8px 0 14px;font:inherit}
.row{display:flex;gap:8px}button{flex:1;padding:10px;border-radius:8px;border:1px solid var(--line);background:transparent;color:inherit;font:inherit;cursor:pointer}
button.p{background:var(--accent);border-color:var(--accent);color:#fff}.err{color:var(--bad);font-size:13px;margin:0 0 10px}
</style></head><body><form method="post" action="/oauth/authorize">
<h1>Sign in to the IT Incident Desk</h1>
<p><b>${esc(client.client_name)}</b> wants to use the IT Incident Desk's tools as you. It returns to <code>${esc(host)}</code>.</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
<input type="hidden" name="rid" value="${esc(rid)}">
${users}
<label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label>
<div class="row"><button class="p" name="action" value="allow">Sign in and allow</button><button name="action" value="deny" formnovalidate>Deny</button></div>
<p style="margin-top:14px">Local demo sign-in. A real deployment sends you to the company's SSO here.</p>
</form></body></html>`;
}
/**
 * The CSP source for a client's redirect URI. The sign-in form posts here, and the server then redirects the browser to
 * the client; browsers check that redirect against form-action too, so the sign-in page also allows this one address.
 */
function formTarget(redirectUri) {
  const u = new URL(redirectUri);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return u.protocol; // a native app's private-use scheme
  return u.hostname.startsWith('[') ? 'http:' : u.origin; // CSP has no syntax for IPv6 hosts such as [::1]
}
function sendHtml(res, status, html, formAlso = '') {
  res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY',
    'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${formAlso ? ` ${formAlso}` : ''}; frame-ancestors 'none'` });
  res.end(html);
}
function redirectWith(res, redirectUri, params) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
  res.writeHead(302, { ...BASE_HEADERS, location: u.toString() });
  res.end();
}

function handleAuthorizeGet(req, res, url) {
  if (limited(req, 'authorize', 60)) return sendHtml(res, 429, '<p>Too many requests; try again in a minute.</p>');
  const q = Object.fromEntries(url.searchParams);
  const client = clients.get(q.client_id ?? '');
  // Without a valid client and redirect the error can't be sent back: show it here (never redirect to an unknown URI).
  if (!client) return sendHtml(res, 400, '<p>Unknown client_id. Register the client first (dynamic client registration).</p>');
  if (!q.redirect_uri || !redirectMatches(client, q.redirect_uri)) return sendHtml(res, 400, '<p>redirect_uri does not match the registered client.</p>');
  const back = (error, description) => redirectWith(res, q.redirect_uri, { error, error_description: description, state: q.state, iss: ISSUER });
  if (q.response_type !== 'code') return back('unsupported_response_type', 'Only response_type=code.');
  if (q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge ?? '')) return back('invalid_request', 'PKCE with S256 is required.');
  if (q.resource !== undefined && !sameResource(q.resource)) return back('invalid_target', `Unknown resource; this server protects ${RESOURCE}.`);
  const rid = randomBytes(24).toString('base64url');
  if (pendingAuth.size > 1000) pendingAuth.delete(pendingAuth.keys().next().value);
  pendingAuth.set(rid, { clientId: client.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, resource: RESOURCE,
    scope: normalizeScope(q.scope), state: q.state, exp: now() + 600 });
  sendHtml(res, 200, signInPage(rid, client, q.redirect_uri), formTarget(q.redirect_uri));
}

async function handleAuthorizePost(req, res) {
  if (limited(req, 'login', 10)) return sendHtml(res, 429, '<p>Too many sign-in attempts; try again in a minute.</p>');
  // The sign-in form is same-origin only.
  if (req.headers.origin && !OWN_ORIGINS.has(req.headers.origin)) return sendHtml(res, 403, '<p>Cross-origin sign-in refused.</p>');
  const f = await readForm(req);
  const p = pendingAuth.get(f.rid ?? '');
  if (!p || p.exp < now()) { pendingAuth.delete(f.rid ?? ''); return sendHtml(res, 400, '<p>This sign-in request expired. Start the connection again from your MCP client.</p>'); }
  if (f.action === 'deny') {
    pendingAuth.delete(f.rid);
    return redirectWith(res, p.redirectUri, { error: 'access_denied', error_description: 'The user denied access.', state: p.state, iss: ISSUER });
  }
  const user = USERS[f.user ?? ''];
  // Compare against every password so timing doesn't reveal which users exist.
  const ok = Object.keys(USERS).map((id) => safeEqual(f.password ?? '', PASSWORDS[id]) && id === f.user).some(Boolean);
  if (!user || !ok) {
    console.log('[oauth] sign-in failed');
    return sendHtml(res, 401, signInPage(f.rid, clients.get(p.clientId) ?? { client_name: 'MCP client' }, p.redirectUri, 'Wrong user or password.'), formTarget(p.redirectUri));
  }
  pendingAuth.delete(f.rid);
  const code = newToken('code');
  codes.set(tokenKey(code), { ...p, userId: user.userId, exp: now() + CODE_TTL });
  console.log(`[oauth] ${user.userId} signed in for client ${p.clientId.slice(0, 8)}…`);
  redirectWith(res, p.redirectUri, { code, state: p.state, iss: ISSUER });
}

function issueTokens(grant) {
  const access = newToken('at');
  const refresh = newToken('rt');
  const family = grant.family ?? randomUUID();
  const base = { clientId: grant.clientId, userId: grant.userId, scope: grant.scope, resource: grant.resource, family };
  accessTokens.set(tokenKey(access), { ...base, exp: now() + ACCESS_TTL });
  refreshTokens.set(tokenKey(refresh), { ...base, exp: now() + REFRESH_TTL });
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: grant.scope };
}
function revokeFamily(family) {
  for (const store of [accessTokens, refreshTokens]) for (const [k, v] of store) if (v.family === family) store.delete(k);
}

async function handleToken(req, res) {
  if (limited(req, 'token', 60)) return oauthError(res, 429, 'too_many_requests', 'Too many token requests; try again in a minute.');
  const f = await readForm(req);
  const client = clients.get(f.client_id ?? '');
  if (!client) return oauthError(res, 401, 'invalid_client', 'Unknown client_id.');
  if (f.resource !== undefined && !sameResource(f.resource)) return oauthError(res, 400, 'invalid_target', `Unknown resource; use ${RESOURCE}.`);
  if (f.grant_type === 'authorization_code') {
    const key = tokenKey(f.code ?? '');
    const c = codes.get(key);
    codes.delete(key); // one use only
    if (!c || c.exp < now() || c.clientId !== client.client_id) return oauthError(res, 400, 'invalid_grant', 'The code is invalid, expired or already used.');
    if (f.redirect_uri !== c.redirectUri) return oauthError(res, 400, 'invalid_grant', 'redirect_uri does not match the authorization request.');
    if (typeof f.code_verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(f.code_verifier) || !safeEqual(pkceS256(f.code_verifier), c.challenge)) {
      return oauthError(res, 400, 'invalid_grant', 'PKCE verification failed.');
    }
    return sendJson(res, 200, issueTokens(c));
  }
  if (f.grant_type === 'refresh_token') {
    const key = tokenKey(f.refresh_token ?? '');
    const r = refreshTokens.get(key);
    if (!r || r.clientId !== client.client_id) return oauthError(res, 400, 'invalid_grant', 'Unknown refresh token.');
    refreshTokens.delete(key); // rotation: each refresh token works once
    if (r.exp < now()) return oauthError(res, 400, 'invalid_grant', 'The refresh token expired; sign in again.');
    for (const [k, v] of accessTokens) if (v.family === r.family) accessTokens.delete(k);
    const scope = f.scope ? normalizeScope(f.scope).split(' ').filter((s) => r.scope.split(' ').includes(s)).join(' ') || r.scope : r.scope;
    return sendJson(res, 200, issueTokens({ ...r, scope }));
  }
  return oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
}

async function handleRevoke(req, res) {
  if (limited(req, 'revoke', 60)) return oauthError(res, 429, 'too_many_requests', 'Too many requests.');
  const f = await readForm(req);
  const key = tokenKey(f.token ?? '');
  const hit = refreshTokens.get(key) ?? accessTokens.get(key);
  // RFC 7009: a token of another client is not revoked, and the answer is 200 either way.
  if (hit && (!f.client_id || hit.clientId === f.client_id)) {
    revokeFamily(hit.family);
    for (const [id, s] of mcpSessions) if (s.family === hit.family) mcpSessions.delete(id);
    console.log(`[oauth] revoked a token family of ${hit.userId}`);
  }
  res.writeHead(200, BASE_HEADERS); res.end();
}

// ---- Page bridge: route each call to one live page --------------------------------------------------------------
const pages = new Map();     // page id → { res, key, activeAt, pending:Set<request id> }
const pending = new Map();   // request id → { ok, fail, timer, pageId }
const sessionPage = new Map(); // MCP session id → page id it was routed to (sticky while that page lives)

// A signed-in caller's calls go only to a page signed in as the same user (userId from /bridge/claim), so one person's agent
// never runs in another person's page; the shared-token mode (no caller) keeps "the page used last".
function livePage(mcpSessionId, userId) {
  const pinned = mcpSessionId ? pages.get(sessionPage.get(mcpSessionId)) : null;
  if (pinned && (!userId || pinned.userId === userId)) return pinned;
  let best = null;
  for (const p of pages.values()) if ((!userId || p.userId === userId) && (!best || p.activeAt > best.activeAt)) best = p;
  if (best && mcpSessionId) sessionPage.set(mcpSessionId, best.id);
  return best;
}
function askPage(method, params, caller, mcpSessionId, ownPage) {
  return new Promise((ok, fail) => {
    const page = ownPage ?? livePage(mcpSessionId, caller?.userId);
    if (!page) { fail(new Error(caller ? `No Incident Desk page is open as ${caller.label ?? caller.userId}. Open ${ISSUER} and sign in as that user.` : `No Incident Desk page is open. Open ${ISSUER} in a browser.`)); return; }
    const id = randomUUID();
    // Longer than the core's 120 s approval wait, so an unanswered dialog comes back as the core's plain timed-out result.
    const timer = setTimeout(() => { pending.delete(id); page.pending.delete(id); fail(new Error('The Incident Desk page did not answer in 150 s.')); }, 150_000);
    pending.set(id, { ok, fail, timer, pageId: page.id });
    page.pending.add(id);
    page.res.write(`data: ${JSON.stringify({ id, method, params, caller })}\n\n`);
  });
}
function dropPage(id) {
  const page = pages.get(id);
  if (!page) return;
  pages.delete(id);
  clearInterval(page.beat);
  for (const rid of page.pending) {
    const p = pending.get(rid);
    if (p) { clearTimeout(p.timer); pending.delete(rid); p.fail(new Error('The Incident Desk page closed before answering; the call may not have run. Ask again.')); }
  }
  for (const [s, pid] of sessionPage) if (pid === id) sessionPage.delete(s);
  console.log(`[bridge] page ${id.slice(0, 8)} disconnected (${pages.size} open)`);
}
const pageAuth = (body) => { const p = pages.get(body?.page ?? ''); return p && safeEqual(body.key ?? '', p.key) ? p : null; };

// ---- MCP endpoint (Streamable HTTP, JSON responses) -------------------------------------------------------------
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const mcpSessions = new Map(); // Mcp-Session-Id → { id, userId, clientId, family, sharedToken, createdAt }

function unauthorized(res, error, description, status = 401) {
  const params = [`resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp"`, `scope="${SCOPES.join(' ')}"`];
  if (error) params.push(`error="${error}"`, `error_description="${description}"`);
  sendJson(res, status, { jsonrpc: '2.0', id: null, error: { code: -32001, message: description ?? 'Unauthorized: sign in (OAuth) to use this MCP server.' } },
    { 'www-authenticate': `Bearer ${params.join(', ')}` });
}

/** Who is calling: an OAuth grant, the shared token, or nobody. */
function authenticate(req, url) {
  const header = req.headers.authorization ?? '';
  const bearer = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  if (bearer) {
    const t = accessTokens.get(tokenKey(bearer));
    if (t) {
      if (t.exp < now()) { accessTokens.delete(tokenKey(bearer)); return { error: 'invalid_token', description: 'The access token expired.' }; }
      if (!sameResource(t.resource)) return { error: 'invalid_token', description: 'The token was issued for another resource.' };
      return { grant: t };
    }
    if (STATIC_MODE && safeEqual(bearer, mcpToken)) return { sharedToken: true };
    return { error: 'invalid_token', description: 'Unknown or revoked access token.' };
  }
  return {};
}

function callerOf(auth, session) {
  if (auth.sharedToken) return null; // shared-token mode: the page's selected user
  const u = USERS[auth.grant.userId];
  const readOnly = READ_ONLY || !auth.grant.scope.split(' ').includes('desk:write');
  return { userId: u.userId, roles: u.roles, label: u.label, mcpSessionId: session.id, readOnly };
}

async function handleMcp(req, res, url) {
  // Browsers attach Origin; only the demo page itself may call /mcp from a browser (blocks DNS-rebinding / CSRF).
  if (req.headers.origin && !OWN_ORIGINS.has(req.headers.origin)) {
    return sendJson(res, 403, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden origin.' } });
  }
  const auth = authenticate(req, url);
  if (auth.error) return unauthorized(res, auth.error, auth.description);
  if (!auth.grant && !auth.sharedToken) return unauthorized(res);

  const sid = req.headers['mcp-session-id'];
  const session = sid ? mcpSessions.get(sid) : null;
  if (sid && !session) return sendJson(res, 404, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Session not found; initialize again.' } });
  // A session belongs to the user (and token family) that created it: another user's token can't use it.
  if (session && (session.sharedToken !== !!auth.sharedToken || (!auth.sharedToken && (session.userId !== auth.grant.userId || session.clientId !== auth.grant.clientId)))) {
    return sendJson(res, 403, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'This session belongs to another user.' } });
  }

  if (req.method === 'DELETE') {
    if (!session) return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Mcp-Session-Id required.' } });
    mcpSessions.delete(session.id); sessionPage.delete(session.id);
    res.writeHead(204, BASE_HEADERS); res.end(); return;
  }
  if (req.method === 'GET') { res.writeHead(405, { ...BASE_HEADERS, allow: 'POST, DELETE' }); res.end(); return; } // no server-initiated stream

  let msg;
  try { msg = JSON.parse(await readBody(req)); } catch { return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (Array.isArray(msg) || typeof msg !== 'object' || msg === null) return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one JSON-RPC message per request.' } });
  if (msg.id === undefined || msg.id === null) { res.writeHead(202, BASE_HEADERS); res.end(); return; } // notification or response
  const reply = (result, extra) => sendJson(res, 200, { jsonrpc: '2.0', id: msg.id, result }, extra);
  const fail = (code, message) => sendJson(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code, message } });

  if (msg.method === 'initialize') {
    const s = { id: randomUUID(), userId: auth.grant?.userId ?? null, clientId: auth.grant?.clientId ?? null, family: auth.grant?.family ?? null,
      sharedToken: !!auth.sharedToken, createdAt: Date.now() };
    if (mcpSessions.size > 1000) mcpSessions.delete(mcpSessions.keys().next().value);
    mcpSessions.set(s.id, s);
    const asked = msg.params?.protocolVersion;
    console.log(`[mcp] session ${s.id.slice(0, 8)} for ${s.sharedToken ? 'shared-token caller (page user)' : s.userId}`);
    return reply({
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'syncfusion-webmcp-incident-desk', version: '1.0.0' },
      instructions: s.sharedToken ? 'Shared-token mode: calls run as the user selected on the Incident Desk page.'
        : `Signed in as ${USERS[s.userId].label}. Calls run with this user's permissions${READ_ONLY ? ' (read-only)' : ''}.`,
    }, { 'mcp-session-id': s.id });
  }
  // OAuth callers must use their session; the page's own shared-token client may skip it.
  if (!session && !auth.sharedToken) return sendJson(res, 400, { jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'Mcp-Session-Id header required (initialize first).' } });
  const s = session ?? { id: null, sharedToken: true };
  switch (msg.method) {
    case 'ping':
      return reply({});
    case 'tools/list':
    case 'tools/call':
      // The page's own Dispatch Agent names its page: its calls run there, whichever page was used last.
      const own = auth.sharedToken ? pages.get(String(req.headers['x-desk-page'] ?? '')) : undefined;
      try { return reply(await askPage(msg.method, msg.params ?? {}, callerOf(auth, s), s.id, own)); } catch (e) { return fail(-32603, e.message); }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

// ---- Housekeeping -------------------------------------------------------------------------------------------------
setInterval(() => {
  const t = now();
  for (const store of [codes, accessTokens, refreshTokens, pendingAuth]) for (const [k, v] of store) if (v.exp < t) store.delete(k);
  for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
  for (const [id, s] of mcpSessions) if (Date.now() - s.createdAt > REFRESH_TTL * 1000) mcpSessions.delete(id);
}, 60_000).unref();

// ---- Router -------------------------------------------------------------------------------------------------------
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    // DNS rebinding guard: only our own host names.
    if (!OWN_HOSTS.has(String(req.headers.host ?? '').toLowerCase())) { res.writeHead(421, BASE_HEADERS); res.end('Misdirected request'); return; }
    const p = url.pathname;
    if ((p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp') && req.method === 'GET') {
      return sendJson(res, 200, PRM(), { 'access-control-allow-origin': '*' });
    }
    if ((p === '/.well-known/oauth-authorization-server' || p === '/.well-known/openid-configuration') && req.method === 'GET') {
      return sendJson(res, 200, ASM(), { 'access-control-allow-origin': '*' });
    }
    if (p === '/oauth/register' && req.method === 'POST') return await handleRegister(req, res);
    if (p === '/oauth/authorize' && req.method === 'GET') return handleAuthorizeGet(req, res, url);
    if (p === '/oauth/authorize' && req.method === 'POST') return await handleAuthorizePost(req, res);
    if (p === '/oauth/token' && req.method === 'POST') return await handleToken(req, res);
    if (p === '/oauth/revoke' && req.method === 'POST') return await handleRevoke(req, res);
    if (p === '/mcp') return await handleMcp(req, res, url);

    if (p === '/api/config' && req.method === 'GET') {
      const cfg = loadEnv();
      // The Syncfusion license key is a browser-side key by design: the page registers it before the controls render.
      return sendJson(res, 200, { mcpUrl: '/mcp', ...(STATIC_MODE ? { mcpToken } : {}),
        ...(cfg.license ? { license: cfg.license } : {}) });
    }
    if (p === '/api/chat' && req.method === 'POST') return await handleChat(req, res);

    // Page bridge: same-origin page only.
    if (p.startsWith('/bridge/') && req.headers.origin && !OWN_ORIGINS.has(req.headers.origin)) { res.writeHead(403, BASE_HEADERS); res.end(); return; }
    if (p === '/bridge/events' && req.method === 'GET') {
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') { res.writeHead(403, BASE_HEADERS); res.end(); return; }
      const id = url.searchParams.get('page');
      if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) { res.writeHead(400, BASE_HEADERS); res.end(); return; }
      dropPage(id); // a reconnecting page replaces its old stream
      res.writeHead(200, { ...BASE_HEADERS, 'content-type': 'text/event-stream', connection: 'keep-alive' });
      const page = { id, res, key: randomBytes(24).toString('base64url'), activeAt: Date.now(), pending: new Set() };
      page.beat = setInterval(() => res.write(': ping\n\n'), 15_000);
      pages.set(id, page);
      res.write(`event: hello\ndata: ${JSON.stringify({ key: page.key })}\n\n`);
      req.on('close', () => { if (pages.get(id) === page) dropPage(id); });
      console.log(`[bridge] page ${id.slice(0, 8)} connected (${pages.size} open)`);
      return;
    }
    if (p === '/bridge/claim' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const page = pageAuth(body);
      if (!page) { res.writeHead(403, BASE_HEADERS); res.end(); return; }
      page.activeAt = Date.now();
      if (typeof body.userId === 'string' && USERS[body.userId]) page.userId = body.userId;
      // A page the person is using takes over sessions pinned to other pages.
      sessionPage.clear();
      res.writeHead(204, BASE_HEADERS); res.end(); return;
    }
    if (p === '/bridge/result' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const page = pageAuth(body);
      const pr = pending.get(body.id);
      if (!page || !pr || pr.pageId !== page.id) { res.writeHead(403, BASE_HEADERS); res.end(); return; }
      clearTimeout(pr.timer); pending.delete(body.id); page.pending.delete(body.id); pr.ok(body.result);
      res.writeHead(204, BASE_HEADERS); res.end(); return;
    }

    const rel = p === '/' ? 'index.html' : normalize(p).replace(/^[/\\]+/, '');
    const file = join(dist, rel);
    if (!file.startsWith(dist) || rel.startsWith('.env') || !existsSync(file)) { res.writeHead(404, BASE_HEADERS); res.end('Not found'); return; }
    res.writeHead(200, { ...BASE_HEADERS, 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (error) {
    console.error(`${req.method} ${url.pathname} failed:`, error);
    if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.' });
  }
}).listen(port, HOST, () => {
  const cfg = loadEnv();
  console.log(`IT Incident Desk: http://localhost:${port}  (${cfg.live ? `AI: ${cfg.ai.label}, model ${cfg.ai.model}` : notConfigured(cfg.ai)})`);
  console.log(`MCP endpoint:    ${RESOURCE}  (OAuth 2.1 sign-in; add this URL to your MCP client)`);
  console.log(`Shared-token mode: ${STATIC_MODE ? 'on (used by the page Dispatch Agent; set MCP_STATIC_TOKEN_MODE=off to disable)' : 'off'}${READ_ONLY ? ' · MCP is read-only' : ''}`);
  if (defaultedPasswords.length) {
    console.warn(`WARNING: demo sign-in passwords in use (<user>-demo) for ${defaultedPasswords.join(', ')}. Localhost demo only; set them in .env.`);
  }
});
