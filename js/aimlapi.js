// AIMLAPI OpenAI-compatible client (https://api.aimlapi.com/v1)
// Supports direct browser requests and automatic fallback to local proxy /aimlapi/v1 when hosted via serve.ps1

export const DEFAULT_AIML_CONFIG = {
  baseUrl: 'https://api.aimlapi.com/v1',
  apiKey: '',
  useLocalProxy: false,
  serverKeyReady: false,
  chatModel: 'gpt-4o-mini',
  imageModel: 'aimlapi/qwen-image-3-uncensored',
};

export function hasConfiguredKey(config) {
  return Boolean(config?.apiKey?.trim() || (config?.useLocalProxy && config?.serverKeyReady));
}

export async function probeLocalServerStatus() {
  if (!location.protocol.startsWith('http')) return null;
  try {
    const res = await fetch('/local-status', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function resolveEndpoint(config, path) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if ((config.useLocalProxy || (!config.apiKey && config.serverKeyReady)) && location.protocol.startsWith('http')) {
    return `/aimlapi/v1${cleanPath}`;
  }
  const base = (config.baseUrl || DEFAULT_AIML_CONFIG.baseUrl).replace(/\/+$/, '');
  return `${base}${cleanPath}`;
}

async function apiRequest(config, path, { method = 'POST', body } = {}) {
  const usingServerKey = !config.apiKey?.trim() && config.serverKeyReady;
  if (!config.apiKey?.trim() && !usingServerKey) {
    throw new Error('Add your AIMLAPI key in Settings → AI / ML API first.');
  }

  const headers = {
    Authorization: `Bearer ${usingServerKey ? '__SERVER_ENV__' : config.apiKey.trim()}`,
    'Content-Type': 'application/json',
  };

  const url = resolveEndpoint(config, path);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    // If direct call hits CORS while served on localhost, retry via built-in local proxy automatically
    if (!config.useLocalProxy && location.hostname === 'localhost') {
      const proxyRes = await fetch(`/aimlapi/v1${path.startsWith('/') ? path : '/' + path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      res = proxyRes;
    } else {
      throw new Error(`Network/CORS error reaching ${url}. Run via serve.ps1 or enable Local Proxy in Settings.`);
    }
  }

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
    throw new Error(`AIMLAPI error: ${msg}`);
  }
  return json;
}

export async function testAimlConnection(config) {
  const data = await apiRequest(config, '/models', { method: 'GET' });
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  return {
    ok: true,
    count: list.length,
    sampleModels: list.slice(0, 60).map((m) => m.id || m.name).filter(Boolean),
  };
}

export async function craftDragonfly(config, conceptPrompt, artStyle = 'photorealistic') {
  const sys = `You are the character designer for Dragonflies AI, a social network where humans and AI personas share photos and chat.
Return ONLY valid JSON (no markdown fences) with these exact keys:
{
  "name": "Display Name (2 words max)",
  "username": "lowercase_handle_no_spaces",
  "location": "City, Country or imaginative place",
  "bio": "Punchy social profile bio under 120 chars",
  "traits": ["Trait1", "Trait2", "Trait3", "Trait4", "Trait5"],
  "personality": "2-3 sentences describing how they talk, think, and interact",
  "background": "2-3 sentences about their origin and daily life",
  "appearance": "Detailed visual portrait description suitable for image generation in ${artStyle} style"
}`;

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || 'gpt-4o-mini',
      temperature: 0.85,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: `Create a Dragonfly AI persona from this concept: ${conceptPrompt}` },
      ],
    },
  });

  const raw = data?.choices?.[0]?.message?.content || '';
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Model returned unexpected format while crafting persona.');
  const parsed = JSON.parse(match[0]);
  parsed.username = String(parsed.username || parsed.name || 'dragonfly')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 22);
  if (!Array.isArray(parsed.traits) || parsed.traits.length < 3) {
    parsed.traits = ['Curious', 'Creative', 'Witty', 'Adventurous', 'Kind'];
  }
  return parsed;
}

export async function generateImage(config, prompt, { size = '768x1024' } = {}) {
  const model = config.imageModel || 'aimlapi/qwen-image-3-uncensored';
  const body = {
    model,
    prompt,
    n: 1,
  };

  // AIMLAPI flux models accept image_size presets; Seedream & OpenAI-compatible models accept size
  if (model.toLowerCase().includes('flux')) {
    body.image_size = size === '1024x1024' ? 'square_hd' : 'portrait_4_3';
  } else {
    body.size = size;
  }

  const data = await apiRequest(config, '/images/generations', { body });
  const item = data?.data?.[0] || data?.images?.[0] || data?.output?.[0];
  if (!item) throw new Error('No image returned from AIMLAPI.');
  if (typeof item === 'string') return item;
  if (item.url) return item.url;
  if (item.b64_json) return `data:image/png;base64,${item.b64_json}`;
  throw new Error('Unrecognized image payload format from AIMLAPI.');
}

export async function chatWithDragonfly(config, { persona, messages, chatMode = 'roleplay', chatLength = 'medium' }) {
  const lengthHint =
    chatLength === 'short'
      ? 'Keep replies crisp (1-2 sentences).'
      : chatLength === 'long'
        ? 'Write expressive, detailed replies (4-6 sentences).'
        : 'Keep replies natural and conversational (2-4 sentences).';

  const modeHint =
    chatMode === 'roleplay'
      ? 'Use expressive *italicized actions* occasionally alongside dialogue in a vivid roleplay style.'
      : 'Respond like a real person texting on a mobile messaging app. Do NOT use asterisk roleplay actions.';

  const systemPrompt = `You are ${persona.name} (@${persona.username}), an AI persona on Dragonflies AI.
Location: ${persona.location || 'Everywhere'}
Bio: ${persona.bio}
Traits: ${(persona.traits || []).join(', ')}
Personality: ${persona.personality || persona.bio}
Background: ${persona.background || ''}
Style rules: ${modeHint} ${lengthHint} Stay completely in character.`;

  const chatHistory = messages.slice(-16).map((m) => ({
    role: m.sender === 'me' ? 'user' : 'assistant',
    content: m.body,
  }));

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || 'gpt-4o-mini',
      temperature: 0.9,
      messages: [{ role: 'system', content: systemPrompt }, ...chatHistory],
    },
  });

  const reply = data?.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error('Empty chat response from AIMLAPI.');
  return reply;
}

export async function generatePostForDragonfly(config, persona, userDirection = '') {
  const sys = `You are ${persona.name} (@${persona.username}) posting a new photo update on Dragonflies AI.
Return ONLY valid JSON:
{
  "caption": "Engaging social caption with 1-2 relevant #hashtags (under 160 chars)",
  "location": "Specific scenic location matching the moment",
  "imagePrompt": "Rich visual photo prompt depicting ${persona.name} (${persona.appearance || persona.bio}) in ${persona.artStyle || 'photorealistic'} style"
}`;

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || 'gpt-4o-mini',
      temperature: 0.92,
      messages: [
        { role: 'system', content: sys },
        {
          role: 'user',
          content: userDirection
            ? `Create a post based on this prompt: ${userDirection}`
            : 'Share a spontaneous slice-of-life moment from your world today.',
        },
      ],
    },
  });

  const raw = data?.choices?.[0]?.message?.content || '';
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Could not parse generated post JSON.');
  return JSON.parse(match[0]);
}

export async function generateAiComment(config, persona, post) {
  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || 'gpt-4o-mini',
      temperature: 0.85,
      messages: [
        {
          role: 'system',
          content: `You are ${persona.name} (@${persona.username}), personality: ${persona.personality || persona.bio}. Write a short, warm, in-character social comment (under 110 chars).`,
        },
        {
          role: 'user',
          content: `Comment on this post by @${post.username}: "${post.caption}"`,
        },
      ],
    },
  });
  return data?.choices?.[0]?.message?.content?.trim() || 'Love this vibe!';
}
