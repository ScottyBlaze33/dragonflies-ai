/**
 * Dragonflies AI — Production Cloud API Proxy (Cloudflare Worker)
 * Keeps AIMLAPI_API_KEY and ADMIN_PASSCODE 100% server-side so Android APK
 * and web users get live LLM + Qwen Image 3 generation out-of-the-box.
 */

const ALLOWED_PROXY_PATHS = new Set([
  '/v1/chat/completions',
  '/v1/images/generations',
]);

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token, X-Dragonflies-App',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request),
    },
  });
}

function getAdminEmails(env) {
  return String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function maskKey(key) {
  if (!key) return 'NOT SET';
  if (key.length <= 8) return 'LOADED';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

async function safeEquals(a, b) {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(String(a || ''))),
    crypto.subtle.digest('SHA-256', enc.encode(String(b || ''))),
  ]);
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // 1. Public health & active model config (zero secrets exposed)
    if (request.method === 'GET' && (path === '/' || path === '/health' || path === '/v1/status')) {
      return jsonResponse(
        {
          ok: true,
          service: 'Dragonflies AI Cloud Proxy',
          publisher: 'Wonderfully Epic Games',
          hasServerKey: Boolean(env.AIMLAPI_API_KEY),
          chatModel: env.AIMLAPI_CHAT_MODEL || 'aimlapi/muse-glimmer-1.5-30b-uncensored',
          imageModel: env.AIMLAPI_IMAGE_MODEL || 'aimlapi/qwen-image-3-uncensored',
        },
        200,
        request
      );
    }

    // 2. Server-side Admin login check (constant-time passcode verification)
    if (request.method === 'POST' && path === '/api/auth/login') {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400, request);
      }
      const email = String(body.email || '').trim().toLowerCase();
      const passcode = String(body.passcode || '').trim();
      if (!email || !email.includes('@')) {
        return jsonResponse({ error: 'Please enter a valid email address.' }, 400, request);
      }

      const isAdminEmail = getAdminEmails(env).includes(email);
      if (isAdminEmail) {
        const expected = String(env.ADMIN_PASSCODE || '').trim();
        if (expected && !(await safeEquals(passcode, expected))) {
          return jsonResponse(
            { error: 'Admin passcode required for this email.', requirePasscode: true },
            401,
            request
          );
        }
        return jsonResponse(
          {
            ok: true,
            email,
            role: 'admin',
            isAdmin: true,
            config: {
              chatModel: env.AIMLAPI_CHAT_MODEL || 'aimlapi/muse-glimmer-1.5-30b-uncensored',
              imageModel: env.AIMLAPI_IMAGE_MODEL || 'aimlapi/qwen-image-3-uncensored',
              keyPreview: maskKey(env.AIMLAPI_API_KEY),
            },
          },
          200,
          request
        );
      }

      return jsonResponse({ ok: true, email, role: 'user', isAdmin: false }, 200, request);
    }

    // 3. Proxied AIMLAPI endpoints (/v1/chat/completions, /v1/images/generations)
    if (request.method === 'POST' && ALLOWED_PROXY_PATHS.has(path)) {
      if (!env.AIMLAPI_API_KEY) {
        return jsonResponse(
          { error: { message: 'Cloud proxy AIMLAPI_API_KEY secret is not configured yet.' } },
          503,
          request
        );
      }

      const upstreamBase = String(env.AIMLAPI_BASE_URL || 'https://api.aimlapi.com/v1').replace(/\/+$/, '');
      const subPath = path.replace(/^\/v1/, '');
      const upstreamUrl = `${upstreamBase}${subPath}`;

      const upstreamRes = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.AIMLAPI_API_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'DragonfliesAI-Proxy/1.0',
        },
        body: request.body,
      });

      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        headers: {
          'Content-Type': upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
          ...corsHeaders(request),
        },
      });
    }

    return jsonResponse({ error: 'Not found' }, 404, request);
  },
};
