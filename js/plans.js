// Dragonflies AI — Subscription Tiers & Usage Quota Engine
// Free Tier: up to 10 Avatars (Dragonflies), 10 AI images/day, unlimited posting
// Pro Tier ($19.99/mo): Unlimited Avatars, Unlimited AI images/day, unlimited posting

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    priceLabel: '$0',
    maxAvatars: 10,
    dailyImageLimit: 10,
    unlimitedPosting: true,
  },
  pro: {
    id: 'pro',
    name: 'Dragonflies Pro',
    priceMonthly: 19.99,
    priceLabel: '$19.99',
    intervalLabel: '/month',
    maxAvatars: Infinity,
    dailyImageLimit: Infinity,
    unlimitedPosting: true,
  },
};

export function todayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ensureUsageFresh(state) {
  const today = todayKey();
  if (!state.subscription) {
    state.subscription = {
      tier: 'free', // 'free' | 'pro'
      activatedAt: null,
      renewsAt: null,
      stripeCustomerId: null,
    };
  }
  if (!state.usage || state.usage.date !== today) {
    state.usage = {
      date: today,
      imagesGeneratedToday: 0,
    };
  }
}

export function getQuotaStatus(state) {
  ensureUsageFresh(state);
  const isPro = state.subscription.tier === 'pro';
  const plan = isPro ? PLANS.pro : PLANS.free;
  const avatarsUsed = (state.dragonflies || []).filter((d) => d.isMine).length;
  const imagesUsedToday = state.usage.imagesGeneratedToday || 0;

  return {
    isPro,
    plan,
    avatarsUsed,
    avatarsLimit: plan.maxAvatars,
    avatarsRemaining: isPro ? Infinity : Math.max(0, plan.maxAvatars - avatarsUsed),
    canCreateAvatar: isPro || avatarsUsed < plan.maxAvatars,
    imagesUsedToday,
    imagesLimitToday: plan.dailyImageLimit,
    imagesRemainingToday: isPro ? Infinity : Math.max(0, plan.dailyImageLimit - imagesUsedToday),
    canGenerateImage: isPro || imagesUsedToday < plan.dailyImageLimit,
    usageDate: state.usage.date,
  };
}
