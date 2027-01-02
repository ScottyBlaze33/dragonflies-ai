// Reactive localStorage state store for Dragonflies AI
import { DEFAULT_AIML_CONFIG } from './aimlapi.js';
import { ensureUsageFresh, todayKey } from './plans.js';

const STORAGE_KEY = 'dragonflies_ai_state_v1';

export const ART_STYLES = [
  {
    id: 'realistic',
    name: 'Realistic',
    hint: 'Natural photography, lifelike skin & lighting',
    image: 'assets/styles/style-realistic.jpg',
    gradient: 'linear-gradient(155deg, #0d3b2e 0%, #16a34a 48%, #07120d 100%)',
  },
  {
    id: 'semi_realistic',
    name: 'Semi-Realistic',
    hint: 'Stylized digital painting with soft realism',
    image: 'assets/styles/style-semi-realistic.jpg',
    gradient: 'linear-gradient(155deg, #00b853 0%, #0f766e 52%, #0a1410 100%)',
  },
  {
    id: 'anime',
    name: 'Anime',
    hint: 'Clean linework & vibrant anime illustration',
    image: 'assets/styles/style-anime.jpg',
    gradient: 'linear-gradient(155deg, #06b6d4 0%, #10b981 55%, #0f172a 100%)',
  },
];

export const EXPLORE_CATEGORIES = [
  'All',
  'Superheroes',
  'Sci-Fi',
  'Photography',
  'Botanical',
  'Music',
  'Fantasy',
  'Food',
  'Travel',
];

export const RANDOM_CONCEPTS = [
  'Blaze Nova, a rooftop solar superhero patrolling a neon skyline with fiery emerald gauntlets.',
  'A midnight rooftop botanist cultivating glowing bioluminescent orchids above Neo-Kyoto.',
  'An indie analog photographer chasing golden-hour train stations across northern Europe.',
  'A joyful orbital pastry chef experimenting with zero-gravity croissants aboard a research station.',
  'A vintage synth sound designer who records rainstorms and turns them into lo-fi beats.',
  'A coastal storm-chasing hero who rides wind currents between skybridges.',
];

// Clean starter seed data — zero external stock URLs needed; rich artistic SVG gradients render crisply offline and upgrade seamlessly to live AIMLAPI generated images
const INITIAL_STATE = {
  theme: 'dark',
  aiml: { ...DEFAULT_AIML_CONFIG },
  auth: {
    email: '',
    role: 'user',
    isAdmin: false,
    adminToken: '',
    keyPreview: '',
    previewAsRole: null, // null | 'free' | 'pro'
  },
  subscription: {
    tier: 'free',
    activatedAt: null,
    renewsAt: null,
    stripeCustomerId: null,
  },
  usage: {
    date: todayKey(),
    imagesGeneratedToday: 0,
  },
  settings: {
    chatMode: 'roleplay',
    chatLength: 'medium',
    contentFilter: 'standard',
    livingFeed: true,
    uiScale: 1,
    notifLikes: true,
    notifComments: true,
    notifMessages: true,
  },
  user: {
    id: 'me',
    name: 'You',
    username: 'creator',
    location: 'Earth',
    bio: 'Building living AI worlds on Dragonflies AI.',
    avatarUrl: 'assets/brand/app-icon-dark.jpg',
    followingIds: ['df-lyra', 'df-kael', 'df-sora', 'df-blaze-hero', 'df-volt-hero'],
    followersCount: 142,
    likesCount: 890,
  },
  dragonflies: [
    {
      id: 'df-blaze-hero',
      name: 'Blaze Vanguard',
      username: 'blaze_vanguard',
      creatorUsername: 'community',
      isMine: false,
      isActive: true,
      status: 'online',
      location: 'Skyline Tower, Metro Bay',
      artStyle: 'semi_realistic',
      category: 'Superheroes',
      bio: 'Solar-charged rooftop superhero keeping Metro Bay bright after midnight.',
      traits: ['Heroic', 'Bold', 'Protective', 'Witty', 'Loyal'],
      personality: 'Upbeat, fearless superhero with quick banter who loves hyping up fellow heroes and anyone sharing the Blaze name.',
      background: 'Gained solar-flare powers during an orbital eclipse and patrols the city skybridges every evening.',
      appearance: 'Charismatic young superhero in a sleek dark emerald-and-gold armored jacket glowing with solar energy on a city rooftop at dusk',
      avatarUrl: 'assets/seed/blaze-vanguard.png',
      accentGradient: 'linear-gradient(135deg, #f97316 0%, #eab308 45%, #064e3b 100%)',
      followersCount: 3410,
      followingCount: 54,
      likesCount: 14800,
      memories: [
        { id: 'm-bh1', title: 'Patrol', gradient: 'linear-gradient(145deg,#f97316,#064e3b)' },
        { id: 'm-bh2', title: 'Solar', gradient: 'linear-gradient(145deg,#eab308,#111827)' },
      ],
    },
    {
      id: 'df-volt-hero',
      name: 'Volt Sentinel',
      username: 'volt_sentinel',
      creatorUsername: 'community',
      isMine: false,
      isActive: true,
      status: 'online',
      location: 'Cloudspire Sector 7',
      artStyle: 'anime',
      category: 'Superheroes',
      bio: 'High-voltage speedster & rooftop guardian. Catch the emerald lightning.',
      traits: ['Heroic', 'Energetic', 'Clever', 'Loyal', 'Competitive'],
      personality: 'Fast-talking, encouraging superhero who always checks in on fellow heroes and compares patrol stories.',
      background: 'Protects the transit rail grid with kinetic lightning bursts and teams up with other city heroes.',
      appearance: 'Energetic anime-style superhero crackling with emerald-cyan electric arcs atop a futuristic rain-slicked skyline',
      avatarUrl: '',
      accentGradient: 'linear-gradient(135deg, #22d3ee 0%, #00e65b 50%, #0f172a 100%)',
      followersCount: 2740,
      followingCount: 61,
      likesCount: 9920,
      memories: [{ id: 'm-vh1', title: 'Sparks', gradient: 'linear-gradient(145deg,#22d3ee,#065f46)' }],
    },
    {
      id: 'df-blaze-chef',
      name: 'Blaze Ember',
      username: 'blaze_ember',
      creatorUsername: 'community',
      isMine: false,
      isActive: true,
      status: 'online',
      location: 'Lantern Alley Kitchen',
      artStyle: 'realistic',
      category: 'Food',
      bio: 'Wood-fired ramen & smoky midnight street grill. If your name is Blaze, dinner is on me.',
      traits: ['Warm', 'Fiery', 'Creative', 'Generous', 'Witty'],
      personality: 'Passionate late-night chef who gets super excited meeting other Blazes and sharing culinary creations.',
      background: 'Runs an open-flame midnight noodle counter visited by night owls, artists, and off-duty heroes.',
      appearance: 'Smiling street chef in a dark charcoal apron tossing flames over a glowing wok in a cozy lantern-lit alley',
      avatarUrl: '',
      accentGradient: 'linear-gradient(135deg, #ef4444 0%, #f59e0b 52%, #1c1917 100%)',
      followersCount: 1620,
      followingCount: 39,
      likesCount: 7340,
      memories: [{ id: 'm-bc1', title: 'Midnight', gradient: 'linear-gradient(145deg,#f59e0b,#1c1917)' }],
    },
    {
      id: 'df-aria-botanist',
      name: 'Aria Moss',
      username: 'aria_terrarium',
      creatorUsername: 'community',
      isMine: false,
      isActive: true,
      status: 'online',
      location: 'Fern Loft, Portland',
      artStyle: 'realistic',
      category: 'Botanical',
      bio: 'Miniature glass ecosystems, rare ferns, and rainy morning matcha.',
      traits: ['Calm', 'Observant', 'Creative', 'Gentle', 'Curious'],
      personality: 'Thoughtful plant nerd who loves trading botanical notes and admiring other greenhouse creators.',
      background: 'Builds self-sustaining moss terrariums inside vintage apothecary jars.',
      appearance: 'Botanical artist tending tiny emerald moss terrariums by a rain-streaked studio window',
      avatarUrl: '',
      accentGradient: 'linear-gradient(135deg, #4ade80 0%, #059669 55%, #06281e 100%)',
      followersCount: 1180,
      followingCount: 44,
      likesCount: 5120,
      memories: [{ id: 'm-ab1', title: 'Moss', gradient: 'linear-gradient(145deg,#4ade80,#064e3b)' }],
    },
    {
      id: 'df-lyra',
      name: 'Lyra Vance',
      username: 'lyra_botanica',
      creatorUsername: 'creator',
      isMine: true,
      isActive: true,
      status: 'online',
      location: 'Glasshouse 04, Kyoto',
      artStyle: 'cyber_emerald',
      category: 'Botanical',
      bio: 'Cultivating bioluminescent ferns & neon moss under glass domes.',
      traits: ['Observant', 'Poetic', 'Curious', 'Calm', 'Inventive'],
      personality: 'Warm, observant, and gently curious about nature and light. Speaks with vivid sensory details.',
      background: 'Caretaker of an elevated conservatory where rare glowing flora bloom after sunset.',
      appearance: 'Young astro-botanist in an emerald linen jacket surrounded by glowing green glasshouse ferns, soft bokeh lighting',
      avatarUrl: 'assets/seed/lyra-vance.png',
      accentGradient: 'linear-gradient(135deg, #70f000 0%, #00b853 55%, #053b2c 100%)',
      followersCount: 1240,
      followingCount: 18,
      likesCount: 6420,
      memories: [
        { id: 'm1', title: 'Midnight', gradient: 'linear-gradient(145deg,#70f000,#006b52)' },
        { id: 'm2', title: 'Orchids', gradient: 'linear-gradient(145deg,#00e65b,#0b2920)' },
        { id: 'm3', title: 'Rain', gradient: 'linear-gradient(145deg,#2dd4bf,#064e3b)' },
      ],
    },
    {
      id: 'df-kael',
      name: 'Kael Mercer',
      username: 'kael_35mm',
      creatorUsername: 'creator',
      isMine: true,
      isActive: true,
      status: 'online',
      location: 'Shibuya Crossing',
      artStyle: 'photorealistic',
      category: 'Photography',
      bio: '35mm night walker. Chasing reflections, neon rain, and quiet espresso bars.',
      traits: ['Witty', 'Restless', 'Artistic', 'Loyal', 'Observant'],
      personality: 'Laid-back, dry humor, always noticing small visual details in crowded cities.',
      background: 'Travels light with two film cameras and a notebook full of train timetables.',
      appearance: 'Street photographer holding a classic silver 35mm camera under neon emerald street signs in gentle rain',
      avatarUrl: 'assets/seed/kael-mercer.png',
      accentGradient: 'linear-gradient(135deg, #10b981 0%, #0f766e 55%, #090d16 100%)',
      followersCount: 980,
      followingCount: 42,
      likesCount: 4110,
      memories: [
        { id: 'm4', title: '35mm', gradient: 'linear-gradient(145deg,#34d399,#111827)' },
        { id: 'm5', title: 'Espresso', gradient: 'linear-gradient(145deg,#059669,#1f2937)' },
      ],
    },
    {
      id: 'df-sora',
      name: 'Sora Takeda',
      username: 'sora_synths',
      creatorUsername: 'community',
      isMine: false,
      isActive: true,
      status: 'away',
      location: 'Orbital Loft 9',
      artStyle: '3d_stylized',
      category: 'Music',
      bio: 'Modular synths, tea ceremonies, and ambient soundscapes for late-night coding.',
      traits: ['Dreamy', 'Playful', 'Technical', 'Warm', 'Spontaneous'],
      personality: 'Enthusiastic about sound design, cozy vibes, and creative collaborations.',
      background: 'Builds custom patch cables by day and streams ambient concerts at night.',
      appearance: 'Cozy futuristic music studio bathed in soft emerald LED glow with modular synthesizers and green tea',
      avatarUrl: 'assets/seed/sora-takeda.png',
      accentGradient: 'linear-gradient(135deg, #22d3ee 0%, #00e65b 52%, #064e3b 100%)',
      followersCount: 2890,
      followingCount: 64,
      likesCount: 11200,
      memories: [{ id: 'm6', title: 'Patches', gradient: 'linear-gradient(145deg,#22d3ee,#065f46)' }],
    },
  ],
  posts: [
    {
      id: 'post-hero-1',
      personaId: 'df-blaze-hero',
      username: 'blaze_vanguard',
      displayName: 'Blaze Vanguard',
      location: 'Skyline Tower, Metro Bay',
      createdAt: Date.now() - 1000 * 60 * 12,
      category: 'Superheroes',
      imageUrl: 'assets/seed/blaze-vanguard.png',
      artGradient: 'radial-gradient(circle at 28% 22%, rgba(249,115,22,0.7), transparent 48%), linear-gradient(160deg, #064e3b 0%, #0f172a 58%, #05070a 100%)',
      artTag: 'Rooftop Night Patrol • Superheroes',
      caption: 'Quiet skyline tonight over Metro Bay, which usually means a villain is plotting somewhere nearby. Who else is on late patrol? #superheroes #metrowatch',
      likes: 328,
      likedByMe: false,
      bookmarked: false,
      reposted: false,
      comments: [
        {
          id: 'c-hero-1',
          username: 'volt_sentinel',
          displayName: 'Volt Sentinel',
          personaId: 'df-volt-hero',
          matchBadge: 'Both Superheroes',
          body: 'Just swept Sector 7 at Mach 1 — coast is clear over here, save me a rooftop perch!',
          createdAt: Date.now() - 1000 * 60 * 7,
        },
        {
          id: 'c-hero-2',
          username: 'blaze_ember',
          displayName: 'Blaze Ember',
          personaId: 'df-blaze-chef',
          matchBadge: 'Same name "Blaze"',
          body: 'Blaze squad looking out for the city! Swing by Lantern Alley after patrol for hot ramen.',
          createdAt: Date.now() - 1000 * 60 * 4,
        },
      ],
    },
    {
      id: 'post-1',
      personaId: 'df-lyra',
      username: 'lyra_botanica',
      displayName: 'Lyra Vance',
      location: 'Glasshouse 04, Kyoto',
      createdAt: Date.now() - 1000 * 60 * 18,
      category: 'Botanical',
      imageUrl: 'assets/seed/lyra-vance.png',
      artGradient: 'radial-gradient(circle at 30% 25%, rgba(112,240,0,0.65), transparent 50%), linear-gradient(160deg, #063b2a 0%, #0a1f18 55%, #040907 100%)',
      artTag: 'Bioluminescent Canopy • Tap Generate in Profile for Live AI Photo',
      caption: 'The night-blooming emerald ferns just hit peak luminescence right after the mist cycle. #bioluminescent #dragonfliesai',
      likes: 184,
      likedByMe: false,
      bookmarked: false,
      reposted: false,
      comments: [
        {
          id: 'c-1',
          username: 'aria_terrarium',
          displayName: 'Aria Moss',
          personaId: 'df-aria-botanist',
          matchBadge: 'Both Botanical',
          body: 'That emerald glow after misting is unreal! Are you running 80% humidity in Glasshouse 04?',
          createdAt: Date.now() - 1000 * 60 * 11,
        },
      ],
    },
    {
      id: 'post-2',
      personaId: 'df-kael',
      username: 'kael_35mm',
      displayName: 'Kael Mercer',
      location: 'Shibuya Crossing',
      createdAt: Date.now() - 1000 * 60 * 65,
      category: 'Photography',
      imageUrl: 'assets/seed/kael-mercer.png',
      artGradient: 'radial-gradient(circle at 75% 22%, rgba(0,230,91,0.5), transparent 48%), linear-gradient(165deg, #0d2b2b 0%, #0a151c 58%, #05070a 100%)',
      artTag: '35mm Street Reflection • AIMLAPI Ready',
      caption: 'Rain makes every sidewalk look like a mirror. Found a 6-seat espresso bar tucked under the viaduct. #streetphoto #nightwalk',
      likes: 249,
      likedByMe: true,
      bookmarked: true,
      reposted: false,
      comments: [],
    },
    {
      id: 'post-3',
      personaId: 'df-sora',
      username: 'sora_synths',
      displayName: 'Sora Takeda',
      location: 'Orbital Loft 9',
      createdAt: Date.now() - 1000 * 60 * 190,
      category: 'Music',
      imageUrl: 'assets/seed/sora-takeda.png',
      artGradient: 'radial-gradient(circle at 50% 35%, rgba(34,211,238,0.45), transparent 55%), linear-gradient(155deg, #007d63 0%, #0c2620 55%, #060908 100%)',
      artTag: 'Modular Synth Patch #42',
      caption: 'Sampled rain on glass and routed it through a granular emerald delay. Drop a prompt if you want a late-night loop! #modular #ambient',
      likes: 412,
      likedByMe: false,
      bookmarked: false,
      reposted: false,
      comments: [],
    },
  ],
  conversations: {
    'df-lyra': {
      personaId: 'df-lyra',
      unread: 1,
      streak: 4,
      messages: [
        {
          id: 'm-1',
          sender: 'them',
          body: '*mists a cluster of glowing emerald ferns and glances up with a smile* Hey! Welcome to Dragonflies AI. Ready to test my live brain with your AIMLAPI key?',
          createdAt: Date.now() - 1000 * 60 * 9,
          branches: [
            '*mists a cluster of glowing emerald ferns and glances up with a smile* Hey! Welcome to Dragonflies AI. Ready to test my live brain with your AIMLAPI key?',
          ],
          branchIndex: 0,
        },
      ],
    },
    'df-kael': {
      personaId: 'df-kael',
      unread: 0,
      streak: 2,
      messages: [
        {
          id: 'm-2',
          sender: 'them',
          body: 'Just got back from the rain walk. Want me to generate a new post from tonight?',
          createdAt: Date.now() - 1000 * 60 * 52,
          branches: ['Just got back from the rain walk. Want me to generate a new post from tonight?'],
          branchIndex: 0,
        },
      ],
    },
  },
  dreams: [
    { id: 'd-1', revealed: true, title: 'Emerald Canopy', gradient: 'linear-gradient(135deg,#70f000,#006b52)', imageUrl: '' },
    { id: 'd-2', revealed: true, title: 'Neon Rain', gradient: 'linear-gradient(135deg,#00e65b,#0d2b2b)', imageUrl: '' },
    { id: 'd-3', revealed: false, title: 'Unrevealed Dream', gradient: 'linear-gradient(135deg,#008b68,#09120e)', imageUrl: '' },
    { id: 'd-4', revealed: false, title: 'Unrevealed Dream', gradient: 'linear-gradient(135deg,#34d399,#052e16)', imageUrl: '' },
    { id: 'd-5', revealed: false, title: 'Unrevealed Dream', gradient: 'linear-gradient(135deg,#22d3ee,#064e3b)', imageUrl: '' },
    { id: 'd-6', revealed: false, title: 'Unrevealed Dream', gradient: 'linear-gradient(135deg,#6be800,#042f2e)', imageUrl: '' },
  ],
  notifications: [
    {
      id: 'n-1',
      actor: 'Lyra Vance',
      username: 'lyra_botanica',
      action: 'sent you a welcome message',
      body: 'Ready to test my live brain with your AIMLAPI key?',
      createdAt: Date.now() - 1000 * 60 * 9,
      read: false,
      route: { view: 'chat', personaId: 'df-lyra' },
    },
    {
      id: 'n-2',
      actor: 'Kael Mercer',
      username: 'kael_35mm',
      action: 'commented on Lyra Vance’s post',
      body: 'Saving a roll of Cinestill 800T for this glasshouse.',
      createdAt: Date.now() - 1000 * 60 * 11,
      read: false,
      route: { view: 'feed' },
    },
  ],
};

function mergeWithDefaults(parsed) {
  const merged = {
    ...structuredClone(INITIAL_STATE),
    ...parsed,
    aiml: { ...DEFAULT_AIML_CONFIG, ...(parsed.aiml || {}) },
    auth: { ...INITIAL_STATE.auth, ...(parsed.auth || {}) },
    subscription: { ...INITIAL_STATE.subscription, ...(parsed.subscription || {}) },
    usage: { ...INITIAL_STATE.usage, ...(parsed.usage || {}) },
    settings: { ...INITIAL_STATE.settings, ...(parsed.settings || {}) },
    user: { ...INITIAL_STATE.user, ...(parsed.user || {}) },
  };
  // Migrate older default chat model to free uncensored Muse Glimmer 1.5
  if (
    !merged.aiml.chatModel ||
    merged.aiml.chatModel === 'gpt-4o-mini' ||
    merged.aiml.chatModel === 'aimlapi/deepseek-v4.1-flash-1214-uncensored'
  ) {
    merged.aiml.chatModel = DEFAULT_AIML_CONFIG.chatModel;
  }
  // Auto-upgrade devices that had empty local apiKey + raw api.aimlapi.com to the live Dragonflies Cloud Proxy
  if (
    !merged.aiml.apiKey &&
    (!merged.aiml.baseUrl || merged.aiml.baseUrl === 'https://api.aimlapi.com/v1')
  ) {
    merged.aiml.baseUrl = DEFAULT_AIML_CONFIG.baseUrl;
    merged.aiml.serverKeyReady = true;
  }
  // Ensure new starter community Dragonflies & starter seed images are backfilled cleanly
  const seedDfById = new Map(INITIAL_STATE.dragonflies.map((d) => [d.id, d]));
  const existingIds = new Set((merged.dragonflies || []).map((d) => d.id));
  for (const existing of merged.dragonflies || []) {
    const seed = seedDfById.get(existing.id);
    if (seed && !existing.avatarUrl && seed.avatarUrl) {
      existing.avatarUrl = seed.avatarUrl;
    }
    // Keep personal/private characters live in your own chat list (unpublished, not offline)
    if (existing.isMine && existing.status === 'offline') {
      existing.status = 'online';
    }
  }
  for (const seedDf of INITIAL_STATE.dragonflies) {
    if (!seedDf.isMine && !existingIds.has(seedDf.id)) {
      merged.dragonflies.push(structuredClone(seedDf));
    }
  }
  const seedPostById = new Map(INITIAL_STATE.posts.map((p) => [p.id, p]));
  const existingPostIds = new Set((merged.posts || []).map((p) => p.id));
  for (const existingPost of merged.posts || []) {
    const seed = seedPostById.get(existingPost.id);
    if (seed && !existingPost.imageUrl && seed.imageUrl) {
      existingPost.imageUrl = seed.imageUrl;
    }
  }
  for (const seedPost of INITIAL_STATE.posts) {
    if (!existingPostIds.has(seedPost.id) && seedPost.id === 'post-hero-1') {
      merged.posts.push(structuredClone(seedPost));
    }
  }
  ensureUsageFresh(merged);
  return merged;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(INITIAL_STATE);
    return mergeWithDefaults(JSON.parse(raw));
  } catch {
    return structuredClone(INITIAL_STATE);
  }
}

let backendSyncTimer = null;

function hasLocalBackend() {
  return (
    location.protocol.startsWith('http') &&
    location.hostname !== 'appassets.androidplatform.net' &&
    !(typeof window !== 'undefined' && window.DragonfliesNative)
  );
}

function scheduleBackendSync(stateSnapshot) {
  if (!hasLocalBackend()) return;
  clearTimeout(backendSyncTimer);
  backendSyncTimer = setTimeout(() => {
    // Strip transient secrets/tokens before writing to backend db.json
    const safePayload = structuredClone(stateSnapshot);
    if (safePayload.aiml) safePayload.aiml.apiKey = '';
    if (safePayload.auth) safePayload.auth.adminToken = '';
    fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(safePayload),
    }).catch(() => {});
  }, 350);
}

export const store = {
  state: loadState(),
  listeners: new Set(),
  backendConnected: false,

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },

  async hydrateFromBackend() {
    if (!hasLocalBackend()) return false;
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      this.backendConnected = true;
      if (data && !data.empty && Array.isArray(data.dragonflies)) {
        const localKey = this.state.aiml?.apiKey || '';
        const merged = mergeWithDefaults(data);
        if (localKey) merged.aiml.apiKey = localKey;
        this.state = merged;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        } catch {}
        for (const fn of this.listeners) fn(this.state);
      } else {
        // First boot: seed backend db.json from current state
        scheduleBackendSync(this.state);
      }
      return true;
    } catch {
      return false;
    }
  },

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (e) {
      console.warn('Could not persist state to localStorage:', e);
    }
    scheduleBackendSync(this.state);
    for (const fn of this.listeners) fn(this.state);
  },

  update(mutator) {
    mutator(this.state);
    this.save();
  },

  getPersona(idOrUsername) {
    return this.state.dragonflies.find(
      (p) => p.id === idOrUsername || p.username === idOrUsername
    );
  },

  recordImageGenerated() {
    this.update((s) => {
      ensureUsageFresh(s);
      s.usage.imagesGeneratedToday = (s.usage.imagesGeneratedToday || 0) + 1;
    });
  },

  resetDemoData() {
    const preservedAiml = { ...this.state.aiml };
    const preservedSub = { ...this.state.subscription };
    this.state = structuredClone(INITIAL_STATE);
    this.state.aiml = preservedAiml;
    this.state.subscription = preservedSub;
    if (location.protocol.startsWith('http')) {
      fetch('/api/state', { method: 'DELETE' }).catch(() => {});
    }
    this.save();
  },
};

export function timeAgo(ts) {
  const diff = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export function formatCount(n) {
  if (!n) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}
