// Dragonflies AI — Subscription Tiers & Usage Quota Engine
// Free Tier: up to 10 Avatars (max 1 Private/Offline NSFW character), 10 AI images/day, unlimited public posting
// Pro Tier ($19.99/mo): Unlimited Avatars, Unlimited Private/Offline characters, Unlimited AI images/day, unlimited posting

import { isPrivateOfflinePersona } from './moderation.js';

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    priceLabel: '$0',
    maxAvatars: 10,
    maxPrivateAvatars: 1,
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
    maxPrivateAvatars: Infinity,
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

export function isAdminAccount(state) {
  return Boolean(state?.auth?.isAdmin && state?.auth?.adminToken);
}

export function isEffectiveAdmin(state) {
  return isAdminAccount(state) && !state?.auth?.previewAsRole;
}

export function getQuotaStatus(state) {
  ensureUsageFresh(state);
  const adminActive = isEffectiveAdmin(state);
  const preview = isAdminAccount(state) ? state.auth.previewAsRole : null;
  const isPro = adminActive
    ? true
    : preview === 'pro'
      ? true
      : preview === 'free'
        ? false
        : state.subscription.tier === 'pro';
  const showSubscriptionUi = !adminActive;
  const plan = isPro ? PLANS.pro : PLANS.free;
  const myAvatars = (state.dragonflies || []).filter((d) => d.isMine);
  const avatarsUsed = myAvatars.length;
  const privateAvatarsUsed = myAvatars.filter((d) => isPrivateOfflinePersona(d)).length;
  const imagesUsedToday = state.usage.imagesGeneratedToday || 0;

  return {
    isAdmin: adminActive,
    isPro,
    showSubscriptionUi,
    plan,
    avatarsUsed,
    avatarsLimit: plan.maxAvatars,
    avatarsRemaining: isPro ? Infinity : Math.max(0, plan.maxAvatars - avatarsUsed),
    canCreateAvatar: isPro || avatarsUsed < plan.maxAvatars,
    privateAvatarsUsed,
    privateAvatarsLimit: plan.maxPrivateAvatars,
    privateAvatarsRemaining: isPro ? Infinity : Math.max(0, plan.maxPrivateAvatars - privateAvatarsUsed),
    canCreatePrivateAvatar: isPro || privateAvatarsUsed < plan.maxPrivateAvatars,
    imagesUsedToday,
    imagesLimitToday: plan.dailyImageLimit,
    imagesRemainingToday: isPro ? Infinity : Math.max(0, plan.dailyImageLimit - imagesUsedToday),
    canGenerateImage: isPro || imagesUsedToday < plan.dailyImageLimit,
    usageDate: state.usage.date,
  };
}
