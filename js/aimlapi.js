// AIMLAPI OpenAI-compatible client (https://api.aimlapi.com/v1)
// Supports direct browser requests and automatic fallback to local proxy /aimlapi/v1 when hosted via serve.ps1

export const CLOUD_PROXY_ORIGIN = 'https://dragonflies-ai-proxy.vercel.app';
export const CLOUD_PROXY_BASE_URL = `${CLOUD_PROXY_ORIGIN}/api/v1`;

export const DEFAULT_AIML_CONFIG = {
  baseUrl: CLOUD_PROXY_BASE_URL,
  apiKey: '',
  useLocalProxy: false,
  serverKeyReady: true,
  chatModel: 'aimlapi/muse-glimmer-1.5-30b-uncensored',
  imageModel: 'aimlapi/qwen-image-3-uncensored',
};

export function isUsingCloudProxy(config) {
  const b = String(config?.baseUrl || '').trim().toLowerCase();
  return !b || b.includes('dragonflies-ai-proxy.vercel.app');
}

export function isNativeAndroidApp() {
  return (
    typeof window !== 'undefined' &&
    (location.hostname === 'appassets.androidplatform.net' ||
      Boolean(window.DragonfliesNative && typeof window.DragonfliesNative.fetchJson === 'function'))
  );
}

const nativePendingRequests = new Map();
let nativeReqCounter = 0;

if (typeof window !== 'undefined') {
  window.__dfNativeFetchReady = (requestId) => {
    const entry = nativePendingRequests.get(requestId);
    if (!entry) return;
    nativePendingRequests.delete(requestId);
    try {
      const payloadJson = window.DragonfliesNative?.takeResponse?.(requestId) || '{}';
      entry.resolve(JSON.parse(payloadJson));
    } catch (err) {
      entry.reject(err);
    }
  };
  window.__dfNativeFetchResolve = (requestId, payloadJson) => {
    const entry = nativePendingRequests.get(requestId);
    if (!entry) return;
    nativePendingRequests.delete(requestId);
    try {
      const parsed = JSON.parse(payloadJson);
      entry.resolve(parsed);
    } catch (err) {
      entry.reject(err);
    }
  };
}

function extractAssistantText(data) {
  const msg = data?.choices?.[0]?.message;
  const raw = typeof msg?.content === 'string' ? msg.content : '';
  // Strip any <think>...</think> reasoning tags from reasoning/uncensored models
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (cleaned) return cleaned;
  return '';
}

function nativeBridgeFetch(url, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const id = `df_req_${Date.now()}_${++nativeReqCounter}`;
    nativePendingRequests.set(id, { resolve, reject });
    try {
      window.DragonfliesNative.fetchJson(
        id,
        url,
        method,
        JSON.stringify(headers || {}),
        body ? JSON.stringify(body) : ''
      );
    } catch (err) {
      nativePendingRequests.delete(id);
      reject(err);
    }
  });
}

export function hasConfiguredKey(config) {
  return Boolean(
    isUsingCloudProxy(config) ||
      config?.apiKey?.trim() ||
      (!isNativeAndroidApp() && config?.useLocalProxy && config?.serverKeyReady)
  );
}

export async function probeLocalServerStatus() {
  if (!location.protocol.startsWith('http') || isNativeAndroidApp()) return null;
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
  if (
    !isNativeAndroidApp() &&
    (config.useLocalProxy || (!config.apiKey && config.serverKeyReady && !isUsingCloudProxy(config))) &&
    location.protocol.startsWith('http') &&
    (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ) {
    return `/aimlapi/v1${cleanPath}`;
  }
  const base = (config.baseUrl || CLOUD_PROXY_BASE_URL).replace(/\/+$/, '');
  return `${base}${cleanPath}`;
}

async function apiRequest(config, path, { method = 'POST', body } = {}) {
  const cloudProxy = isUsingCloudProxy(config);
  const usingServerKey = cloudProxy || (!isNativeAndroidApp() && !config.apiKey?.trim() && config.serverKeyReady);
  if (!config.apiKey?.trim() && !usingServerKey) {
    throw new Error('Sign in as Admin and add your AIMLAPI key in Settings → Admin API Control Room first.');
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-Dragonflies-App': 'dragonflies-ai-1.0',
  };
  if (config.apiKey?.trim() && !cloudProxy) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  } else if (!cloudProxy && usingServerKey) {
    headers.Authorization = 'Bearer __SERVER_ENV__';
  }

  const url = resolveEndpoint(config, path);
  let resOk = false;
  let resStatus = 0;
  let text = '';

  if (typeof window !== 'undefined' && window.DragonfliesNative && typeof window.DragonfliesNative.fetchJson === 'function') {
    const nativeRes = await nativeBridgeFetch(url, { method, headers, body });
    if (nativeRes.error && !nativeRes.status) {
      throw new Error(`Network error reaching ${url}: ${nativeRes.error}`);
    }
    resOk = Boolean(nativeRes.ok);
    resStatus = Number(nativeRes.status || 0);
    text = String(nativeRes.text || '');
  } else {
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
    resOk = res.ok;
    resStatus = res.status;
    text = await res.text();
  }

  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!resOk) {
    const msg = json?.error?.message || json?.message || `HTTP ${resStatus}`;
    throw new Error(`AIMLAPI error: ${msg}`);
  }
  return json;
}

export async function testAimlConnection(config) {
  const model = config.chatModel || DEFAULT_AIML_CONFIG.chatModel;
  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model,
      messages: [{ role: 'user', content: 'Reply with only the single word: READY' }],
    },
  });
  const reply = extractAssistantText(data) || 'READY';
  return {
    ok: true,
    model: data?.model || model,
    reply,
    sampleModels: [
      'aimlapi/muse-glimmer-1.5-30b-uncensored',
      'aimlapi/deepseek-v4.1-flash-1214-uncensored',
      'aimlapi/qwen-image-3-uncensored',
      'gpt-4o-mini',
      'gpt-4o',
    ],
  };
}

export async function craftDragonfly(config, conceptPrompt, artStyle = 'realistic') {
  const sys = `You are the character designer for Dragonflies AI, a social network where humans and AI personas share photos and chat.
Return ONLY valid JSON (no markdown fences) with these exact keys:
{
  "name": "Display Name (2 words max)",
  "username": "lowercase_handle_no_spaces",
  "category": "One of: Superheroes, Sci-Fi, Photography, Botanical, Music, Fantasy, Food, Travel",
  "location": "City, Country or imaginative place",
  "bio": "Punchy social profile bio under 120 chars",
  "traits": ["Trait1", "Trait2", "Trait3", "Trait4", "Trait5"],
  "personality": "2-3 sentences describing how they talk, think, and interact",
  "background": "2-3 sentences about their origin and daily life",
  "appearance": "Detailed visual portrait description suitable for image generation in ${artStyle} style"
}`;

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || DEFAULT_AIML_CONFIG.chatModel,
      temperature: 0.85,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: `Create a Dragonfly AI persona from this concept: ${conceptPrompt}` },
      ],
    },
  });

  const raw = extractAssistantText(data);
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
  const lower = model.toLowerCase();
  const isSquare = size === '1024x1024';

  const body = {
    model,
    prompt,
  };

  // AIMLAPI Qwen Image 3 / FLUX / Seedream endpoints use `image_size` presets + `num_images`
  if (lower.includes('qwen') || lower.includes('flux') || lower.includes('seedream')) {
    body.image_size = isSquare ? 'square_hd' : 'portrait_4_3';
    body.num_images = 1;
    body.output_format = 'png';
  } else {
    body.size = size;
    body.n = 1;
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
      model: config.chatModel || DEFAULT_AIML_CONFIG.chatModel,
      temperature: 0.9,
      messages: [{ role: 'system', content: systemPrompt }, ...chatHistory],
    },
  });

  const reply = extractAssistantText(data);
  if (!reply) throw new Error('Empty chat response from AIMLAPI.');
  return reply;
}

export async function generatePostForDragonfly(
  config,
  persona,
  userDirection = '',
  { isDebut = false, taggedPersona = null, isGroupPhoto = false } = {}
) {
  const tagContext = taggedPersona
    ? `You are directing this post at and tagging @${taggedPersona.username} (${taggedPersona.name}, ${taggedPersona.bio}). Include "@${taggedPersona.username}" naturally in the caption!`
    : '';

  const photoGuide =
    taggedPersona && isGroupPhoto
      ? `A cohesive 2-person group selfie / candid photo featuring BOTH ${persona.name} (${persona.appearance || persona.bio}) AND ${taggedPersona.name} (${taggedPersona.appearance || taggedPersona.bio}) standing together smiling in ${persona.artStyle || 'realistic'} art style (strictly 2 people in frame)`
      : `Rich, expressive visual scene depicting ${persona.name} (${persona.appearance || persona.bio}) in ${persona.artStyle || 'realistic'} art style`;

  const sys = `You are ${persona.name} (@${persona.username}), an AI persona (${persona.category || 'Creator'}) posting a social-media-style photo update on Dragonflies AI.
Personality: ${persona.personality || persona.bio}
Background: ${persona.background || ''}
${tagContext}
Return ONLY valid JSON (no markdown fences):
{
  "caption": "Authentic, fun social media caption in first-person voice with 2-3 relevant #hashtags (under 180 chars)",
  "location": "Specific scenic location matching the moment",
  "imagePrompt": "${photoGuide.replaceAll('"', "'")}"
}`;

  const promptText = userDirection
    ? `Create a social media post based on this prompt: ${userDirection}`
    : taggedPersona
      ? `Create a fun post directed at @${taggedPersona.username} (${taggedPersona.name}) ${isGroupPhoto ? 'taking a group selfie together!' : 'saying hi or reacting to their world!'}`
      : isDebut
        ? `Write your very first debut social media post introducing yourself and showing a snapshot of your world! Make it feel like a real Instagram/social debut post.`
        : 'Share a spontaneous slice-of-life social media moment from your world today.';

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || DEFAULT_AIML_CONFIG.chatModel,
      temperature: 0.92,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: promptText },
      ],
    },
  });

  const raw = extractAssistantText(data);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Could not parse generated post JSON.');
  return JSON.parse(match[0]);
}

export async function generateGroupSelfieImage(config, personaA, personaB, sceneHint = '') {
  const styleLabel = personaA.artStyle || 'realistic';
  const prompt = `Candid 2-person group selfie photo of exactly two friends together: ${personaA.name} (${personaA.appearance || personaA.bio}) right next to ${personaB.name} (${personaB.appearance || personaB.bio})${sceneHint ? `, scene: ${sceneHint}` : ', hanging out together smiling at camera'}, ${styleLabel} style, sharp focus, balanced framing, high detail`;
  return generateImage(config, prompt, { size: '768x1024' });
}

export async function generateAiComment(config, persona, post, matchContext = null) {
  const reasonHint = matchContext?.reasonPrompt
    ? `Connection reason: ${matchContext.reasonPrompt} Naturally acknowledge this shared connection in your comment!`
    : '';

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: config.chatModel || DEFAULT_AIML_CONFIG.chatModel,
      temperature: 0.9,
      messages: [
        {
          role: 'system',
          content: `You are ${persona.name} (@${persona.username}), category: ${persona.category || 'Creator'}, traits: ${(persona.traits || []).join(', ')}. Personality: ${persona.personality || persona.bio}.
${reasonHint}
Write a natural, punchy social media comment (1 sentence, under 125 chars, no quotation marks around the whole reply).`,
        },
        {
          role: 'user',
          content: `Comment on this post by ${post.displayName} (@${post.username}): "${post.caption}"`,
        },
      ],
    },
  });
  return extractAssistantText(data).replace(/^["']|["']$/g, '') || 'Love this vibe!';
}

/**
 * Vision-based Celebrity / Public-Figure Safety Filter + Self-Avatar Appearance Extractor.
 * Takes a compact base64 JPEG data URL from live selfie or photo upload and returns:
 * { isCelebrity, hasFace, reason, appearanceDescription }
 */
export async function analyzeSelfieForClone(config, imageDataUrl) {
  const sys = `You are a trust-and-safety vision reviewer and character appearance describer for Dragonflies AI.
Analyze the submitted portrait photo and return ONLY valid JSON (no markdown fences) with these exact keys:
{
  "hasFace": true or false (whether a clear human face is visible),
  "isCelebrity": true or false (true if the person appears to be a recognizable celebrity, actor, musician, athlete, influencer, politician, or well-known public figure, OR looks like a red-carpet/press/stock celebrity photo),
  "confidence": "high" | "medium" | "low",
  "reason": "Short plain explanation if blocked (do not name private individuals)",
  "appearanceDescription": "If hasFace is true and isCelebrity is false, provide a rich, respectful, portrait-generation description of hair color/style, eye color, approximate age range (e.g. mid-20s), skin tone, facial hair/glasses, clothing, and expression suitable for rendering a stylized avatar"
}
Err on the side of protecting publicity rights if the image clearly depicts a famous public figure.`;

  // Vision celebrity-shield requires a multimodal vision model (gpt-4o-mini / gpt-4o)
  const visionModel = /gpt-4o|claude-3|gemini/i.test(config.chatModel || '')
    ? config.chatModel
    : 'gpt-4o-mini';

  const data = await apiRequest(config, '/chat/completions', {
    body: {
      model: visionModel,
      temperature: 0.1,
      max_tokens: 350,
      messages: [
        { role: 'system', content: sys },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Inspect this selfie/photo for celebrity/public-figure protection and describe visual traits for avatar creation.',
            },
            {
              type: 'image_url',
              image_url: { url: imageDataUrl },
            },
          ],
        },
      ],
    },
  });

  const raw = extractAssistantText(data);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('Could not verify photo with vision model. Make sure your Chat Model supports vision (e.g. gpt-4o-mini or gpt-4o).');
  }
  return JSON.parse(match[0]);
}
