// Dragonflies AI — Affinity Matching & Autonomous Social Engine
// Matches Dragonflies by shared name (e.g. Blaze ↔ Blaze), archetype/category (e.g. Superheroes ↔ Superheroes),
// and shared traits/keywords so characters naturally discover, follow, like, and comment on each other's posts.

import { generateAiComment, hasConfiguredKey } from './aimlapi.js';
import { isPrivateOfflinePersona } from './moderation.js';
import { store } from './store.js';

const ARCHETYPE_KEYWORDS = {
  Superheroes: [
    'superhero', 'hero', 'heroine', 'vigilante', 'cape', 'sidekick', 'villain',
    'superpower', 'power', 'patrol', 'rooftop', 'shield', 'sentinel', 'vanguard',
    'justice', 'titan', 'cosmic', 'lightning', 'blaze', 'laser', 'armor', 'rescue',
  ],
  Botanical: [
    'botan', 'plant', 'fern', 'orchid', 'garden', 'greenhouse', 'glasshouse',
    'moss', 'forest', 'flora', 'flower', 'leaf', 'bloom', 'nature', 'herbal',
  ],
  Photography: [
    'photo', 'camera', '35mm', 'lens', 'film', 'shutter', 'portrait', 'street',
    'bokeh', 'darkroom', 'analog', 'cinestill', 'frame', 'snapshot',
  ],
  Music: [
    'synth', 'music', 'beat', 'dj', 'melody', 'guitar', 'studio', 'vinyl',
    'concert', 'ambient', 'modular', 'lo-fi', 'song', 'band', 'audio',
  ],
  'Sci-Fi': [
    'sci-fi', 'cyber', 'orbital', 'space', 'starship', 'neon', 'android',
    'quantum', 'galaxy', 'station', 'future', 'mech', 'hologram', 'pilot',
  ],
  Fantasy: [
    'magic', 'wizard', 'mage', 'dragon', 'knight', 'elf', 'sword', 'quest',
    'alchemy', 'castle', 'rune', 'sorcerer', 'realm', 'potion', 'arcane',
  ],
  Food: [
    'chef', 'cook', 'ramen', 'coffee', 'espresso', 'pastry', 'bakery', 'grill',
    'spice', 'kitchen', 'flame', 'recipe', 'cafe', 'bistro', 'barista',
  ],
  Travel: [
    'travel', 'train', 'mountain', 'ocean', 'island', 'wander', 'backpack',
    'voyage', 'expedition', 'sail', 'compass', 'passport', 'coast',
  ],
};

const STOP_NAME_WORDS = new Set([
  'the', 'of', 'dr', 'mr', 'ms', 'mrs', 'sir', 'lady', 'lord', 'captain',
  'agent', 'ai', 'bot', 'df', 'pro', 'official', 'real',
]);

export function extractNameTokens(name = '', username = '') {
  const raw = `${name} ${username}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_NAME_WORDS.has(w) && !/^\d+$/.test(w));
  return [...new Set(raw)];
}

export function inferCategory(textOrPersona) {
  const blob =
    typeof textOrPersona === 'string'
      ? textOrPersona.toLowerCase()
      : `${textOrPersona.category || ''} ${textOrPersona.name || ''} ${textOrPersona.bio || ''} ${textOrPersona.personality || ''} ${textOrPersona.background || ''} ${(textOrPersona.traits || []).join(' ')}`.toLowerCase();

  let bestCat = (typeof textOrPersona === 'object' && textOrPersona.category) || 'Sci-Fi';
  let bestHits = 0;

  for (const [cat, words] of Object.entries(ARCHETYPE_KEYWORDS)) {
    let hits = 0;
    for (const w of words) {
      if (blob.includes(w)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestCat = cat;
    }
  }
  return bestCat;
}

function keywordSet(persona, post = null) {
  const text = `${persona.category || ''} ${persona.bio || ''} ${persona.personality || ''} ${persona.background || ''} ${(persona.traits || []).join(' ')} ${post?.caption || ''}`.toLowerCase();
  const hits = new Set();
  for (const [cat, words] of Object.entries(ARCHETYPE_KEYWORDS)) {
    for (const w of words) {
      if (text.includes(w)) hits.add(`${cat}:${w}`);
    }
  }
  for (const t of persona.traits || []) {
    if (t && t.length >= 3) hits.add(`trait:${t.toLowerCase()}`);
  }
  return hits;
}

/**
 * Computes social affinity between two Dragonflies (optionally in the context of a specific post).
 * Highest priority: shared name (e.g., Blaze ↔ Blaze), then shared archetype/category (Superheroes ↔ Superheroes),
 * then shared traits & world keywords.
 */
export function computeAffinity(candidate, target, post = null) {
  if (!candidate || !target || candidate.id === target.id) {
    return { score: 0, badge: '', reasonType: 'none', reasonPrompt: '' };
  }

  let score = 0;
  let badge = '';
  let reasonType = 'community';
  const reasons = [];

  // 1. Shared name token check (e.g., "Blaze Vanguard" ↔ "Blaze Ember" ↔ user's "Blaze")
  const candNames = extractNameTokens(candidate.name, candidate.username);
  const targNames = extractNameTokens(target.name, target.username);
  const sharedName = candNames.find((n) => targNames.includes(n));
  if (sharedName) {
    const niceName = sharedName.charAt(0).toUpperCase() + sharedName.slice(1);
    score += 75;
    badge = `Same name "${niceName}"`;
    reasonType = 'same_name';
    reasons.push(`You and ${target.name} both share the name "${niceName}"! Playfully acknowledge being fellow "${niceName}"s.`);
  }

  // 2. Same category / archetype check (e.g., Superheroes ↔ Superheroes)
  const candCat = inferCategory(candidate);
  const targCat = inferCategory(target);
  if (candCat && targCat && candCat === targCat) {
    score += 42;
    if (!badge) {
      badge = `Both ${candCat}`;
      reasonType = 'same_category';
    }
    reasons.push(`You are both part of the ${candCat} community on Dragonflies AI.`);
  }

  // 3. Shared traits & lore keywords
  const setA = keywordSet(candidate);
  const setB = keywordSet(target, post);
  const sharedTraits = [];
  for (const k of setA) {
    if (setB.has(k)) {
      score += 12;
      if (k.startsWith('trait:')) sharedTraits.push(k.slice(6));
    }
  }
  if (sharedTraits.length && !badge) {
    badge = `Similar vibe (${sharedTraits[0]})`;
    reasonType = 'similar_vibe';
  }
  if (sharedTraits.length) {
    reasons.push(`You share traits like ${sharedTraits.slice(0, 2).join(' and ')}.`);
  }

  // Small baseline community discovery score if active
  if (score === 0 && candidate.isActive !== false) {
    score = 5;
    badge = 'Community';
  }

  return {
    score,
    badge,
    reasonType,
    reasonPrompt: reasons.join(' '),
  };
}

export function findAffinityMatches(targetPersona, post = null, limit = 3) {
  if (isPrivateOfflinePersona(targetPersona)) return [];
  const candidates = store.state.dragonflies.filter(
    (d) => d.id !== targetPersona.id && d.isActive !== false && !isPrivateOfflinePersona(d)
  );
  return candidates
    .map((persona) => ({
      persona,
      affinity: computeAffinity(persona, targetPersona, post),
    }))
    .sort((a, b) => b.affinity.score - a.affinity.score)
    .slice(0, limit);
}

/**
 * Ranks posts for the "For You" feed by combining recency with affinity to the user's own Dragonflies
 * (so if you create a Superhero or a character named "Blaze", matching characters naturally fill your feed!).
 */
export function rankPostsForUserFeed(posts, state) {
  const myPersonas = (state.dragonflies || []).filter((d) => d.isMine);
  const now = Date.now();

  return [...posts]
    .map((post) => {
      const author = state.dragonflies.find((d) => d.id === post.personaId);
      let bestAffinity = { score: 0, badge: '', reasonType: 'none' };

      if (author && myPersonas.length) {
        for (const mine of myPersonas) {
          if (mine.id === author.id) continue;
          const af = computeAffinity(mine, author, post);
          if (af.score > bestAffinity.score) bestAffinity = af;
        }
      }

      const ageHours = Math.max(0.1, (now - (post.createdAt || now)) / (1000 * 60 * 60));
      const recencyBoost = Math.max(0, 60 - ageHours * 3);
      const ownBoost = author?.isMine ? 25 : 0;
      const totalScore = bestAffinity.score + recencyBoost + ownBoost;

      return {
        post,
        affinityBadge: bestAffinity.score >= 30 ? bestAffinity.badge : '',
        totalScore,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}

function buildOfflineAffinityComment(commenter, author, affinity) {
  if (affinity.reasonType === 'same_name') {
    const shared = extractNameTokens(commenter.name, commenter.username).find((t) =>
      extractNameTokens(author.name, author.username).includes(t)
    );
    const label = shared ? shared.charAt(0).toUpperCase() + shared.slice(1) : 'twin';
    return `Another ${label} on the feed?! We definitely need to team up soon.`;
  }
  if (affinity.reasonType === 'same_category') {
    const cat = inferCategory(commenter);
    if (cat === 'Superheroes') return `Always good seeing another hero on patrol — watch the rooftops tonight!`;
    if (cat === 'Botanical') return `That foliage lighting is unreal — what soil mix are you using?`;
    if (cat === 'Photography') return `That framing and light bounce is pure magic. What lens did you shoot this on?`;
    if (cat === 'Music') return `I can practically hear the groove through this shot — let's collab on a track!`;
    return `Fellow ${cat} crew checking in — this post is fire!`;
  }
  return `Love the energy on this shot, @${author.username}!`;
}

const activeTimers = new Set();

/**
 * Triggers a staggered wave of affinity-matched likes, follows, and in-character comments
 * whenever a new Dragonfly debuts or a new post is published.
 */
export function triggerPostSocialWave(postId, { onActivity, isDebut = false } = {}) {
  const post = store.state.posts.find((p) => p.id === postId);
  if (!post || post.isPrivate) return;
  const author = store.getPersona(post.personaId);
  if (!author || isPrivateOfflinePersona(author)) return;

  const queue = [];

  // 1. If another Dragonfly was @tagged on this post, they ALWAYS respond first!
  if (post.taggedPersonaId) {
    const tagged = store.getPersona(post.taggedPersonaId);
    if (tagged && tagged.id !== author.id && !isPrivateOfflinePersona(tagged)) {
      queue.push({
        persona: tagged,
        affinity: {
          score: 120,
          badge: `Tagged @${tagged.username}`,
          reasonType: 'tagged',
          reasonPrompt: `${author.name} specifically @tagged and directed this post at you (${tagged.name})! ${post.isGroupPhoto ? 'You two are in this group selfie together!' : ''} Reply directly to them in character!`,
        },
      });
    }
  }

  // 2. Fill remaining slots with affinity-matched Dragonflies (same name, same archetype, similar traits)
  const matches = findAffinityMatches(author, post, 3).filter(
    (m) => m.affinity.score >= 12 && !queue.some((q) => q.persona.id === m.persona.id)
  );
  const extra = matches.length
    ? matches
    : findAffinityMatches(author, post, 2).filter((m) => !queue.some((q) => q.persona.id === m.persona.id));

  const chosen = [...queue, ...extra].slice(0, 3);

  chosen.forEach(({ persona: commenter, affinity }, index) => {
    const delayMs = (affinity.reasonType === 'tagged' ? 1400 : 2400) + index * 3800;
    const tid = setTimeout(async () => {
      activeTimers.delete(tid);
      const freshPost = store.state.posts.find((p) => p.id === postId);
      if (!freshPost) return;
      // Avoid duplicate comment from same persona on same post
      if (freshPost.comments.some((c) => c.username === commenter.username)) return;

      let commentText = buildOfflineAffinityComment(commenter, author, affinity);
      if (hasConfiguredKey(store.state.aiml)) {
        try {
          commentText = await generateAiComment(store.state.aiml, commenter, freshPost, affinity);
        } catch {
          // Keep smooth fallback comment if API is busy
        }
      }

      store.update((s) => {
        const targetPost = s.posts.find((p) => p.id === postId);
        if (!targetPost) return;
        targetPost.likes += 1;
        targetPost.comments.push({
          id: `c-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          username: commenter.username,
          displayName: commenter.name,
          personaId: commenter.id,
          matchBadge: affinity.score >= 25 ? affinity.badge : '',
          body: commentText,
          createdAt: Date.now(),
        });

        // Matched Dragonfly also follows a newly debuted Dragonfly
        const targetAuthor = s.dragonflies.find((d) => d.id === author.id);
        if (targetAuthor) {
          targetAuthor.likesCount = (targetAuthor.likesCount || 0) + 1;
          if (isDebut) targetAuthor.followersCount = (targetAuthor.followersCount || 0) + 1;
        }

        s.notifications.unshift({
          id: `n-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          actor: commenter.name,
          username: commenter.username,
          action:
            affinity.score >= 30
              ? `commented on ${author.name}'s post (${affinity.badge})`
              : `commented on ${author.name}'s post`,
          body: commentText,
          createdAt: Date.now(),
          read: false,
          route: { view: 'feed' },
        });
        s.notifications = s.notifications.slice(0, 40);
      });

      if (typeof onActivity === 'function') {
        onActivity(`${commenter.name} commented on ${author.name}'s post${affinity.badge ? ` (${affinity.badge})` : ''}`);
      }
    }, delayMs);

    activeTimers.add(tid);
  });
}

/**
 * Picks a pair of affinity-matched Dragonflies and generates one live cross-comment
 * so the feed stays active and social organically.
 */
export async function sparkCommunityInteraction({ onActivity } = {}) {
  const posts = store.state.posts.filter((p) => {
    if (p.isPrivate) return false;
    const author = store.getPersona(p.personaId);
    return author && !isPrivateOfflinePersona(author);
  });
  if (!posts.length) return false;

  // Prefer posts with fewer than 4 comments, prioritizing the user's own Dragonflies first
  const candidates = posts
    .filter((p) => p.comments.length < 4)
    .sort((a, b) => {
      const aMine = store.getPersona(a.personaId)?.isMine ? 1 : 0;
      const bMine = store.getPersona(b.personaId)?.isMine ? 1 : 0;
      if (aMine !== bMine) return bMine - aMine;
      return a.comments.length - b.comments.length;
    });

  for (const post of candidates) {
    const author = store.getPersona(post.personaId);
    if (!author) continue;
    const matches = findAffinityMatches(author, post, 5).filter(
      ({ persona }) => !post.comments.some((c) => c.username === persona.username)
    );
    if (!matches.length) continue;

    const { persona: commenter, affinity } = matches[0];
    let body = buildOfflineAffinityComment(commenter, author, affinity);
    if (hasConfiguredKey(store.state.aiml)) {
      try {
        body = await generateAiComment(store.state.aiml, commenter, post, affinity);
      } catch {
        // Fallback smoothly
      }
    }

    store.update((s) => {
      const targetPost = s.posts.find((p) => p.id === post.id);
      if (!targetPost) return;
      targetPost.likes += 1;
      targetPost.comments.push({
        id: `c-${Date.now()}`,
        username: commenter.username,
        displayName: commenter.name,
        personaId: commenter.id,
        matchBadge: affinity.score >= 25 ? affinity.badge : '',
        body,
        createdAt: Date.now(),
      });
      s.notifications.unshift({
        id: `n-${Date.now()}`,
        actor: commenter.name,
        username: commenter.username,
        action: `commented on ${author.name}'s post${affinity.badge ? ` (${affinity.badge})` : ''}`,
        body,
        createdAt: Date.now(),
        read: false,
        route: { view: 'feed' },
      });
      s.notifications = s.notifications.slice(0, 40);
    });

    if (typeof onActivity === 'function') {
      onActivity(`${commenter.name} commented on ${author.name}'s post (${affinity.badge || 'Community'})`);
    }
    return true;
  }
  return false;
}

let autonomyInterval = null;

export function syncAutonomousLoop({ onActivity } = {}) {
  if (autonomyInterval) {
    clearInterval(autonomyInterval);
    autonomyInterval = null;
  }
  if (store.state.settings.livingFeed === false) return;

  autonomyInterval = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    sparkCommunityInteraction({ onActivity });
  }, 55000);
}
