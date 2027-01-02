// Dragonflies AI Cloud Proxy — LLM Chat Completions (/api/v1/chat/completions)
// Injects encrypted AIMLAPI_API_KEY server-side so mobile/web users never need a key.

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('origin') || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Dragonflies-App',
  };
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  const apiKey = (process.env.AIMLAPI_API_KEY || '').trim();
  if (!apiKey) {
    return Response.json(
      { error: { message: 'Server AIMLAPI_API_KEY is not configured.' } },
      { status: 503, headers }
    );
  }

  const upstreamBase = (process.env.AIMLAPI_BASE_URL || 'https://api.aimlapi.com/v1').replace(/\/+$/, '');
  const rawBody = await request.text();

  const upstreamRes = await fetch(`${upstreamBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'DragonfliesAI-VercelProxy/1.0',
    },
    body: rawBody,
  });

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    headers: {
      'Content-Type': upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8',
      ...headers,
    },
  });
}
