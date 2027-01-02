// Dragonflies AI Cloud Proxy — Server-Side Admin Authentication
import crypto from 'node:crypto';

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('origin') || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token, X-Dragonflies-App',
  };
}

function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a || '')).digest();
  const hashB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function maskKey(key) {
  if (!key) return 'NOT SET';
  if (key.length <= 8) return 'LOADED';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  let body = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers });
  }

  const email = String(body.email || '').trim().toLowerCase();
  const passcode = String(body.passcode || '').trim();
  if (!email || !email.includes('@')) {
    return Response.json({ error: 'Please enter a valid email address.' }, { status: 400, headers });
  }

  const admins = String(process.env.ADMIN_EMAILS || 'Scottyblaze33@gmail.com,WonderfullyEpicGames@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (admins.includes(email)) {
    const expected = String(process.env.ADMIN_PASSCODE || '').trim();
    if (expected && !safeEqual(passcode, expected)) {
      return Response.json(
        { error: 'Admin passcode required for this email.', requirePasscode: true },
        { status: 401, headers }
      );
    }
    return Response.json(
      {
        ok: true,
        email,
        role: 'admin',
        isAdmin: true,
        config: {
          chatModel: process.env.AIMLAPI_CHAT_MODEL || 'aimlapi/muse-glimmer-1.5-30b-uncensored',
          imageModel: process.env.AIMLAPI_IMAGE_MODEL || 'aimlapi/qwen-image-3-uncensored',
          keyPreview: maskKey(process.env.AIMLAPI_API_KEY),
        },
      },
      { status: 200, headers }
    );
  }

  return Response.json({ ok: true, email, role: 'user', isAdmin: false }, { status: 200, headers });
}
