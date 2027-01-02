// Dragonflies AI Cloud Proxy — Public Health & Active Model Config (Zero Secrets Exposed)

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('origin') || '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Dragonflies-App',
  };
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function GET(request) {
  return Response.json(
    {
      ok: true,
      service: 'Dragonflies AI Cloud Proxy',
      publisher: 'Wonderfully Epic Games',
      hasServerKey: Boolean(process.env.AIMLAPI_API_KEY),
      chatModel: process.env.AIMLAPI_CHAT_MODEL || 'aimlapi/muse-glimmer-1.5-30b-uncensored',
      imageModel: process.env.AIMLAPI_IMAGE_MODEL || 'aimlapi/qwen-image-3-uncensored',
    },
    { status: 200, headers: corsHeaders(request) }
  );
}
