// Dragonflies AI — Content Visibility & Offline-Only Moderation Guard
// Adult/NSFW characters are permitted ONLY as private, offline personal characters.
// They can never be published to public feeds, Explore, or community cross-commenting.

const ADULT_WORD_PATTERNS = [
  /\bnsfw\b/i,
  /\bnude(s|ity)?\b/i,
  /\bnaked\b/i,
  /\btopless\b/i,
  /\bexplicit\b/i,
  /\berotic(a)?\b/i,
  /\bhentai\b/i,
  /\bporn(o|ography)?\b/i,
  /\bxxx\b/i,
  /\bsexy\b/i,
  /\blingerie\b/i,
  /\bboudoir\b/i,
  /\bass\b/i,
  /\bpussy\b/i,
  /\bcock\b/i,
  /\bdick\b/i,
  /\bboobs?\b/i,
  /\btits?\b/i,
  /\bnipples?\b/i,
  /\bgenital(s|ia)?\b/i,
  /\bfetish\b/i,
  /\bbdsm\b/i,
  /\bstripper\b/i,
  /\buncensored\b/i,
  /\b18\+\b/i,
  /\badult[\s-]?only\b/i,
];

/**
 * Checks raw text or a persona object for adult/NSFW indicators.
 * Returns { isNsfw: boolean, matchedCount: number } without echoing explicit terms in UI.
 */
export function detectAdultContent(input) {
  const text =
    typeof input === 'string'
      ? input
      : [
          input?.name,
          input?.username,
          input?.concept,
          input?.bio,
          input?.personality,
          input?.background,
          input?.appearance,
          input?.caption,
          ...(Array.isArray(input?.traits) ? input.traits : []),
        ]
          .filter(Boolean)
          .join(' ');

  if (!text) return { isNsfw: false, matchedCount: 0 };

  let matchedCount = 0;
  for (const re of ADULT_WORD_PATTERNS) {
    if (re.test(text)) matchedCount += 1;
  }
  return {
    isNsfw: matchedCount > 0,
    matchedCount,
  };
}

/**
 * Returns true if a Dragonfly must remain strictly offline/private and cannot publish publicly.
 * Covers NSFW/adult characters AND characters created from uploaded photos (only Live Selfies may publish).
 */
export function isPrivateOfflinePersona(persona) {
  if (!persona) return false;
  if (
    persona.isNsfw ||
    persona.isUploadedPhoto ||
    persona.sourceMethod === 'upload' ||
    persona.visibility === 'private' ||
    persona.offlineOnly
  ) {
    return true;
  }
  return detectAdultContent(persona).isNsfw;
}

// Secondary text-layer guard against naming/prompting well-known public figures in Clone creation
const PUBLIC_FIGURE_PATTERNS = [
  /\btaylor swift\b/i,
  /\belon musk\b/i,
  /\bdonald trump\b/i,
  /\bjoe biden\b/i,
  /\bbarack obama\b/i,
  /\bkim kardashian\b/i,
  /\bkylie jenner\b/i,
  /\bbeyonce\b/i,
  /\bbeyoncé\b/i,
  /\brihanna\b/i,
  /\bdrake\b/i,
  /\bkanye west\b/i,
  /\bscarlett johansson\b/i,
  /\btom cruise\b/i,
  /\bbrad pitt\b/i,
  /\bleonardo dicaprio\b/i,
  /\bkeanu reeves\b/i,
  /\bryan reynolds\b/i,
  /\bzendaya\b/i,
  /\bariana grande\b/i,
  /\bbillie eilish\b/i,
  /\bselena gomez\b/i,
  /\bdwayne johnson\b/i,
  /\blebron james\b/i,
  /\bcristiano ronaldo\b/i,
  /\blionel messi\b/i,
  /\bmrbeast\b/i,
  /\bsydney sweeney\b/i,
  /\bmargot robbie\b/i,
  /\btimothee chalamet\b/i,
  /\bjenna ortega\b/i,
  /\bdua lipa\b/i,
  /\bpost malone\b/i,
  /\beminem\b/i,
  /\bjustin bieber\b/i,
  /\blady gaga\b/i,
  /\boprah\b/i,
];

export function detectPublicFigureName(text = '') {
  if (!text) return false;
  return PUBLIC_FIGURE_PATTERNS.some((re) => re.test(text));
}

