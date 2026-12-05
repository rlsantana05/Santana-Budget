const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface OAuthTokenPayload {
  sub: string;
  typ: 'access' | 'refresh';
  client_id: string;
  scope: string;
  iat: number;
  exp: number;
}

export type AuthCheckResult =
  | { ok: true; ownerId: string; mode: 'api_key' | 'oauth_token'; clientId?: string }
  | { ok: false; status: 401 | 503; error: string };

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${'='.repeat(padLen)}`);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(secretKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Hash-then-XOR comparison avoids leaking input length via timing side channels. */
export async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return base64UrlEncode(new Uint8Array(digest));
}

export async function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string,
): Promise<boolean> {
  if (!codeVerifier || !codeChallenge) return false;
  const derived = await sha256Base64Url(codeVerifier);
  return timingSafeEqualStrings(derived, codeChallenge);
}

export async function signToken(
  payload: OAuthTokenPayload,
  secretKey: string,
): Promise<string> {
  if (!secretKey) throw new Error('Cannot sign token without MCP_API_KEY');
  const headerB64 = base64UrlEncode(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importHmacKey(secretKey);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  const sigB64 = base64UrlEncode(new Uint8Array(sigBuffer));
  return `${signingInput}.${sigB64}`;
}

export async function verifyToken(
  token: string,
  secretKey: string,
  expectedType?: 'access' | 'refresh',
): Promise<OAuthTokenPayload | null> {
  if (!token || !secretKey) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const signingInput = `${headerB64}.${payloadB64}`;
  try {
    const key = await importHmacKey(secretKey);
    const sigBytes = base64UrlDecode(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength,
    ) as ArrayBuffer;
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBuffer,
      encoder.encode(signingInput),
    );
    if (!validSig) return null;

    const parsed = JSON.parse(decoder.decode(base64UrlDecode(payloadB64))) as Partial<OAuthTokenPayload>;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (expectedType && parsed.typ !== expectedType) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) return null;

    return parsed as OAuthTokenPayload;
  } catch {
    return null;
  }
}

export async function authorizeRequest(
  authHeader: string | null | undefined,
  secretKey: string | undefined,
  defaultOwnerId = 'default_household',
): Promise<AuthCheckResult> {
  if (!secretKey || !secretKey.trim()) {
    return { ok: false, status: 503, error: 'MCP_API_KEY is not configured' };
  }

  const trimmed = (authHeader || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(trimmed);
  if (!match) {
    return { ok: false, status: 401, error: 'Missing Bearer authorization header' };
  }

  const token = match[1].trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Empty Bearer token' };
  }

  if (await timingSafeEqualStrings(token, secretKey)) {
    return { ok: true, ownerId: defaultOwnerId, mode: 'api_key' };
  }

  const verified = await verifyToken(token, secretKey, 'access');
  if (verified) {
    return {
      ok: true,
      ownerId: verified.sub || defaultOwnerId,
      mode: 'oauth_token',
      clientId: verified.client_id,
    };
  }

  return { ok: false, status: 401, error: 'Invalid or expired Bearer token' };
}

export function parseBasicAuth(
  authHeader: string | null | undefined,
): { username: string; password: string } | null {
  const trimmed = (authHeader || '').trim();
  const match = /^Basic\s+(.+)$/i.exec(trimmed);
  if (!match) return null;

  try {
    const rawBinary = atob(match[1].trim());
    const bytes = new Uint8Array(rawBinary.length);
    for (let i = 0; i < rawBinary.length; i += 1) {
      bytes[i] = rawBinary.charCodeAt(i);
    }
    const decoded = decoder.decode(bytes);
    const colonIdx = decoded.indexOf(':');
    if (colonIdx < 0) return null;
    return {
      username: decoded.slice(0, colonIdx),
      password: decoded.slice(colonIdx + 1),
    };
  } catch {
    return null;
  }
}

export async function verifyAuthorizePassphrase(
  authHeader: string | null | undefined,
  secretKey: string | undefined,
): Promise<'ok' | 'unconfigured' | 'unauthorized'> {
  if (!secretKey || !secretKey.trim()) return 'unconfigured';
  const creds = parseBasicAuth(authHeader);
  if (!creds) return 'unauthorized';

  const [pwMatch, userMatch] = await Promise.all([
    creds.password ? timingSafeEqualStrings(creds.password, secretKey) : Promise.resolve(false),
    creds.username ? timingSafeEqualStrings(creds.username, secretKey) : Promise.resolve(false),
  ]);
  return pwMatch || userMatch ? 'ok' : 'unauthorized';
}

export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface AuthorizePageParams {
  actionUrl: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string;
  scope: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  errorMessage?: string;
}

export function renderAuthorizeHtml(params: AuthorizePageParams): string {
  const errBanner = params.errorMessage
    ? `<div class="err">${escapeHtml(params.errorMessage)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize Gemini Connector · Santana Budget</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 20px;
      background: #0d1015;
      color: #f4f5f7;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #151a22;
      border: 1px solid #262e3b;
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #34d399;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(52, 211, 153, 0.25);
      border-radius: 999px;
      padding: 4px 10px;
      margin-bottom: 12px;
    }
    h1 { font-size: 18px; margin: 0 0 8px; font-weight: 600; }
    p { font-size: 13.5px; line-height: 1.5; color: #9ca3af; margin: 0 0 18px; }
    .meta {
      background: #0f131a;
      border: 1px solid #232a36;
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 16px;
      font-size: 12.5px;
      color: #cbd5e1;
    }
    .meta div { margin: 4px 0; }
    .meta strong { color: #f8fafc; }
    label { display: block; font-size: 12.5px; font-weight: 500; color: #cbd5e1; margin-bottom: 6px; }
    input[type="password"] {
      width: 100%;
      padding: 11px 12px;
      border-radius: 8px;
      border: 1px solid #303949;
      background: #0c0f14;
      color: #f8fafc;
      font-size: 14px;
      margin-bottom: 14px;
    }
    input[type="password"]:focus { outline: none; border-color: #10b981; }
    button {
      width: 100%;
      padding: 11px 14px;
      border: 0;
      border-radius: 8px;
      background: #10b981;
      color: #052e16;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    button:hover { background: #34d399; }
    .err {
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid rgba(248, 113, 113, 0.35);
      color: #fecaca;
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 13px;
      margin-bottom: 14px;
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">Santana Budget · MCP</span>
    <h1>Authorize ${escapeHtml(params.clientName)}</h1>
    <p>Allow this app to read your real-cash envelopes, upcoming bills, and log transactions to Santana Budget.</p>
    ${errBanner}
    <div class="meta">
      <div><strong>Client:</strong> ${escapeHtml(params.clientName)}</div>
      <div><strong>Scopes:</strong> ${escapeHtml(params.scope || 'finance:read finance:write')}</div>
    </div>
    <form method="POST" action="${escapeHtml(params.actionUrl)}">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}" />
      <label for="passphrase">Connector Passphrase (MCP_API_KEY)</label>
      <input id="passphrase" name="passphrase" type="password" required autocomplete="current-password" placeholder="Enter your MCP passphrase" />
      <button type="submit">Approve &amp; Connect</button>
    </form>
  </main>
</body>
</html>`;
}
