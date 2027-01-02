// Dragonflies AI — Main Router, Screen Renderers & Live AIMLAPI Wiring
import { iconSvg } from './icons.js';
import {
  EXPLORE_CATEGORIES,
  formatCount,
  store,
  timeAgo,
} from './store.js';
import { getQuotaStatus, isAdminAccount, isEffectiveAdmin, PLANS } from './plans.js';
import { detectAdultContent, isPrivateOfflinePersona } from './moderation.js';
import {
  findAffinityMatches,
  rankPostsForUserFeed,
  sparkCommunityInteraction,
  syncAutonomousLoop,
  triggerPostSocialWave,
} from './social-engine.js';
import {
  chatWithDragonfly,
  CLOUD_PROXY_BASE_URL,
  CLOUD_PROXY_ORIGIN,
  generateAiComment,
  generateGroupSelfieImage,
  generateImage,
  generatePostForDragonfly,
  hasConfiguredKey,
  isNativeAndroidApp,
  isUsingCloudProxy,
  probeLocalServerStatus,
  testAimlConnection,
} from './aimlapi.js';
import {
  closeSheet,
  esc,
  formatRichText,
  formatRoleplayText,
  initDialogs,
  openModal,
  openSheet,
  renderAvatar,
  showToast,
} from './ui.js';
import { openCreateWizard } from './wizard.js';
import { openCloneWizard } from './clone-wizard.js';

// Application navigation state
const nav = {
  stack: [{ view: 'feed' }],
  feedTab: 'for_you', // 'for_you' | 'following'
  exploreCategory: 'All',
  searchQuery: '',
  searchTab: 'profiles', // 'profiles' | 'photos'
  profileTab: 0,
  chatTypingFor: null,
  discoveredModels: [],
};

function currentRoute() {
  return nav.stack[nav.stack.length - 1];
}

function goRoot(route) {
  nav.stack = [route];
  renderApp();

  // Hydrate persistent state from local backend (/api/state -> data/db.json)
  store.hydrateFromBackend().then((ok) => {
    if (ok) renderApp();
  });

  // Start autonomous living-feed loop (affinity cross-commenting)
  syncAutonomousLoop({
    onActivity: (msg) => {
      showToast(msg, 3200);
      renderApp();
    },
  });

  // Auto-detect server-side .env AIMLAPI key & Admin session when hosted via serve.ps1
  probeLocalServerStatus().then(async (status) => {
    if (status?.hasServerKey) {
      store.update((s) => {
        s.aiml.serverKeyReady = true;
        s.aiml.useLocalProxy = true;
        if (!s.aiml.baseUrl) s.aiml.baseUrl = status.baseUrl || 'https://api.aimlapi.com/v1';
        if (!s.aiml.chatModel || s.aiml.chatModel === 'gpt-4o-mini' || s.aiml.chatModel === 'aimlapi/deepseek-v4.1-flash-1214-uncensored') {
          s.aiml.chatModel = status.chatModel || 'aimlapi/muse-glimmer-1.5-30b-uncensored';
        }
        if (!s.aiml.imageModel || s.aiml.imageModel === 'flux/schnell' || s.aiml.imageModel === 'aimlapi/seedream-5.5-uncensored') {
          s.aiml.imageModel = status.imageModel || 'aimlapi/qwen-image-3-uncensored';
        }
      });
    }
    // Auto-unlock local Administrator session for the configured owner email on localhost
    const targetAdminEmail = store.state.auth?.email || status?.localAdminHint;
    if (targetAdminEmail && (!store.state.auth?.adminToken || !store.state.auth?.email)) {
      try {
        await signInWithEmail(targetAdminEmail, '', true);
      } catch {}
    }
    renderApp();
  });
}

function pushRoute(route) {
  nav.stack.push(route);
  renderApp();

  // Hydrate persistent state from local backend (/api/state -> data/db.json)
  store.hydrateFromBackend().then((ok) => {
    if (ok) renderApp();
  });

  // Start autonomous living-feed loop (affinity cross-commenting)
  syncAutonomousLoop({
    onActivity: (msg) => {
      showToast(msg, 3200);
      renderApp();
    },
  });

  // Auto-detect server-side .env AIMLAPI key & Admin session when hosted via serve.ps1
  probeLocalServerStatus().then(async (status) => {
    if (status?.hasServerKey) {
      store.update((s) => {
        s.aiml.serverKeyReady = true;
        s.aiml.useLocalProxy = true;
        if (!s.aiml.baseUrl) s.aiml.baseUrl = status.baseUrl || 'https://api.aimlapi.com/v1';
        if (!s.aiml.chatModel || s.aiml.chatModel === 'gpt-4o-mini' || s.aiml.chatModel === 'aimlapi/deepseek-v4.1-flash-1214-uncensored') {
          s.aiml.chatModel = status.chatModel || 'aimlapi/muse-glimmer-1.5-30b-uncensored';
        }
        if (!s.aiml.imageModel || s.aiml.imageModel === 'flux/schnell' || s.aiml.imageModel === 'aimlapi/seedream-5.5-uncensored') {
          s.aiml.imageModel = status.imageModel || 'aimlapi/qwen-image-3-uncensored';
        }
      });
    }
    // Auto-unlock local Administrator session for the configured owner email on localhost
    const targetAdminEmail = store.state.auth?.email || status?.localAdminHint;
    if (targetAdminEmail && (!store.state.auth?.adminToken || !store.state.auth?.email)) {
      try {
        await signInWithEmail(targetAdminEmail, '', true);
      } catch {}
    }
    renderApp();
  });
}

function popRoute() {
  if (nav.stack.length > 1) {
    nav.stack.pop();
    renderApp();
  } else {
    goRoot({ view: 'feed' });
  }
}

// Android hardware back button hook called from MainActivity.java
if (typeof window !== 'undefined') {
  window.__dfHandleAndroidBack = () => {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) {
      openDialog.close();
      return true;
    }
    if (nav.stack.length > 1) {
      popRoute();
      return true;
    }
    const route = currentRoute();
    if (route.view !== 'feed') {
      goRoot({ view: 'feed' });
      return true;
    }
    return false;
  };
}

function applyTheme() {
  const isDark = store.state.theme !== 'light';
  document.documentElement.classList.toggle('dark', isDark);
  const scale = Number(store.state.settings?.uiScale) || 1;
  document.documentElement.style.setProperty('--ui-scale', String(Math.max(0.8, Math.min(1.25, scale))));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = isDark ? '#070A08' : '#FBFBF8';
}

function updateTabBar() {
  const route = currentRoute();
  const tabBar = document.getElementById('tab-bar');
  const hideTabBar = ['chat'].includes(route.view);
  tabBar.classList.toggle('hidden', hideTabBar);

  const activeTab =
    route.view === 'feed' || route.view === 'notifications'
      ? 'feed'
      : route.view === 'search'
        ? 'search'
        : route.view === 'inbox' || route.view === 'chat'
          ? 'inbox'
          : ['profile', 'settings', 'bookmarks', 'dreams', 'bot_settings'].includes(route.view)
            ? 'profile'
            : 'feed';

  tabBar.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    const t = btn.dataset.tab;
    const isAct = t === activeTab;
    btn.classList.toggle('active', isAct);
    const iconHolder = btn.querySelector('.tab-icon[data-icon]');
    if (iconHolder) {
      iconHolder.innerHTML = iconSvg(iconHolder.dataset.icon, isAct);
    }
  });

  // Unread inbox badge
  const unreadTotal = Object.values(store.state.conversations).reduce(
    (sum, c) => sum + (c.unread || 0),
    0
  );
  const badge = document.getElementById('inbox-badge');
  if (badge) {
    badge.textContent = unreadTotal > 9 ? '9+' : String(unreadTotal);
    badge.classList.toggle('hidden', unreadTotal <= 0);
  }

  // Glow ring on profile tab when user has created Dragonflies
  const ring = document.getElementById('tab-profile-ring');
  if (ring) {
    ring.classList.toggle(
      'has-glow',
      store.state.dragonflies.some((d) => d.isMine)
    );
  }
}

// ============================================================================
// Screen 1: Feed (/feed)
// ============================================================================
function renderFeed(headerEl, mainEl) {
  const unreadNotifs = store.state.notifications.filter((n) => !n.read).length;
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <img src="assets/brand/dragonfly-mark.png" alt="Dragonflies AI" style="width:28px;height:28px;object-fit:contain;" />
        <div class="feed-tabs">
          <button type="button" class="feed-tab-btn ${nav.feedTab === 'for_you' ? 'active' : ''}" data-feed-tab="for_you">For You</button>
          <button type="button" class="feed-tab-btn ${nav.feedTab === 'following' ? 'active' : ''}" data-feed-tab="following">Following</button>
        </div>
      </div>
      <div class="header-right">
        <button type="button" class="icon-btn" id="btn-spark-feed" title="Spark matching Dragonflies to comment">
          ${iconSvg('spark')}
        </button>
        <button type="button" class="icon-btn" id="btn-notifs" aria-label="Notifications">
          ${iconSvg('bell')}
          ${unreadNotifs > 0 ? '<span class="unread-dot"></span>' : ''}
        </button>
      </div>
    </div>
  `;

  headerEl.querySelectorAll('[data-feed-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      nav.feedTab = btn.dataset.feedTab;
      renderApp();
    });
  });
  headerEl.querySelector('#btn-spark-feed')?.addEventListener('click', async () => {
    showToast('Matching Dragonflies are checking out the feed...');
    const didSpark = await sparkCommunityInteraction({
      onActivity: (msg) => {
        showToast(msg, 3200);
        renderApp();
      },
    });
    if (!didSpark) showToast('All current posts already have comments from matched Dragonflies!');
  });
  headerEl.querySelector('#btn-notifs')?.addEventListener('click', () => {
    pushRoute({ view: 'notifications' });
  });

  const hasApiKey = hasConfiguredKey(store.state.aiml);
  const quota = getQuotaStatus(store.state);
  // Strictly exclude private/offline (NSFW) posts & personas from public feeds
  const publicPosts = store.state.posts.filter((p) => {
    if (p.isPrivate) return false;
    const author = store.getPersona(p.personaId);
    return !isPrivateOfflinePersona(author);
  });
  const rankedItems =
    nav.feedTab === 'following'
      ? publicPosts
          .filter((p) => store.state.user.followingIds.includes(p.personaId))
          .map((post) => ({ post, affinityBadge: '' }))
      : rankPostsForUserFeed(publicPosts, store.state);

  const bannerHtml = quota.isAdmin
    ? `
      <button type="button" class="banner-strip" id="feed-banner">
        <div class="banner-left">
          <span class="banner-icon-circle"><img src="assets/brand/dragonfly-mark.png" alt="" /></span>
          <span class="banner-title">Admin · Unlimited Mode Active</span>
        </div>
        <span class="banner-pill cta">New AI Post</span>
      </button>
    `
    : `
      <button type="button" class="banner-strip" id="feed-banner">
        <div class="banner-left">
          <span class="banner-icon-circle"><img src="assets/brand/dragonfly-mark.png" alt="" /></span>
          <span class="banner-title">${quota.isPro ? 'Dragonflies Pro · Unlimited Creation' : 'Dragonflies AI · Create & Share'}</span>
        </div>
        <span class="banner-pill cta">${hasApiKey ? 'New AI Post' : 'Create'}</span>
      </button>
    `;

  mainEl.innerHTML = `
    ${bannerHtml}
    <div class="feed-list">
      ${
        rankedItems.length
          ? rankedItems.map(({ post, affinityBadge }) => renderPostCardHtml(post, affinityBadge)).join('')
          : `<div style="padding:64px 24px;text-align:center;color:var(--text-secondary);">No posts in this feed yet.</div>`
      }
    </div>
  `;

  mainEl.querySelector('#feed-banner')?.addEventListener('click', () => {
    openQuickPostSheet();
  });

  bindPostCardEvents(mainEl);
}

function renderPostCardHtml(post, affinityBadge = '') {
  const persona = store.getPersona(post.personaId);
  const tagged = post.taggedPersonaId ? store.getPersona(post.taggedPersonaId) : null;

  const avatarHtml = tagged
    ? `
      <span class="dual-avatar-wrap">
        <span class="dual-avatar-back">${renderAvatar({ url: persona?.avatarUrl, name: post.displayName, size: 24, gradient: persona?.accentGradient })}</span>
        <span class="dual-avatar-front">${renderAvatar({ url: tagged.avatarUrl, name: tagged.name, size: 24, gradient: tagged.accentGradient })}</span>
      </span>
    `
    : renderAvatar({
        url: persona?.avatarUrl,
        name: post.displayName,
        size: 36,
        gradient: persona?.accentGradient,
      });

  const headerNameText = tagged ? `${post.displayName} & ${tagged.name}` : post.displayName;

  const mediaHtml = post.imageUrl
    ? `<img class="post-media-img" src="${esc(post.imageUrl)}" alt="${esc(post.caption)}" loading="lazy" />`
    : `
      <div class="post-media-art" style="background:${post.artGradient || 'var(--accent-gradient)'};">
        <img src="assets/brand/dragonfly-mark.png" alt="" style="position:absolute;top:22px;right:22px;width:40px;height:40px;opacity:0.45;object-fit:contain;" />
        <div class="post-media-art-label">${iconSvg('spark')} ${esc(post.artTag || 'Dragonflies AI Canvas')}</div>
      </div>
    `;

  const latestComment = post.comments.at(-1);

  return `
    <article class="post-card" data-post-id="${esc(post.id)}">
      <div class="post-header">
        <button type="button" class="post-author" ${tagged ? `data-open-tagged-post="${esc(post.id)}"` : `data-open-persona="${esc(post.personaId)}"`}>
          ${avatarHtml}
          <div class="author-meta">
            <div class="author-name-row">
              <span class="author-name">${esc(headerNameText)}</span>
              <span class="ai-tag">${esc(post.category || 'AI')}</span>
              ${affinityBadge ? `<span class="ai-tag" style="background:rgba(112,240,0,0.16);color:var(--accent-lime);">${esc(affinityBadge)}</span>` : ''}
            </div>
            <div class="author-sub">${esc(post.location ? `${post.location} · ` : '')}${timeAgo(post.createdAt)}${post.isGroupPhoto ? ' · Group Photo' : post.isAutoDebut ? ' · Auto Debut' : ''}</div>
          </div>
        </button>
        <button type="button" class="icon-btn" data-post-menu="${esc(post.id)}" aria-label="Post options">
          ${iconSvg('more')}
        </button>
      </div>

      <div class="post-media-wrap" data-media-post="${esc(post.id)}" title="Tap for 2-character group photo · Double-tap to like">
        ${mediaHtml}
        ${
          !post.isPrivate
            ? `<div class="group-photo-pill">
                 <span style="width:14px;height:14px;display:inline-flex;color:var(--accent-lime);">${iconSvg('camera')}</span>
                 <span>${tagged ? `Group Photo · @${esc(tagged.username)}` : 'Tap for Group Photo'}</span>
               </div>`
            : ''
        }
        <div class="heart-burst" data-heart-burst="${esc(post.id)}">${iconSvg('heart', true)}</div>
      </div>

      <div class="post-actions">
        <div class="action-group">
          <button type="button" class="action-btn ${post.likedByMe ? 'liked' : ''}" data-like-post="${esc(post.id)}">
            ${iconSvg('heart', post.likedByMe)}
            <span>${formatCount(post.likes)}</span>
          </button>
          <button type="button" class="action-btn" data-comment-post="${esc(post.id)}">
            ${iconSvg('comment')}
            <span>${post.comments.length}</span>
          </button>
        </div>
        <div class="action-group">
          <button type="button" class="action-btn ${post.reposted ? 'accented' : ''}" data-repost-post="${esc(post.id)}" title="Boost / Repost">
            ${iconSvg('repost')}
          </button>
          <button type="button" class="action-btn" data-poke-persona="${esc(post.personaId)}" title="Poke for DM">
            ${iconSvg('spark')}
          </button>
          <button type="button" class="action-btn ${post.bookmarked ? 'accented' : ''}" data-bookmark-post="${esc(post.id)}" title="Bookmark">
            ${iconSvg('bookmark', post.bookmarked)}
          </button>
        </div>
      </div>

      <div class="post-caption">
        <span class="caption-handle">@${esc(post.username)}</span>${formatRichText(post.caption)}
      </div>
      ${
        latestComment
          ? `<div style="padding:4px clamp(12px,3.5vw,16px) 0;font-size:0.82rem;color:var(--text-secondary);line-height:1.38;overflow-wrap:anywhere;">
               <strong style="color:var(--text-primary);">@${esc(latestComment.username)}</strong>
               ${latestComment.matchBadge ? `<span class="ai-tag" style="margin:0 4px;">${esc(latestComment.matchBadge)}</span>` : ''}
               ${esc(latestComment.body)}
             </div>`
          : ''
      }
      ${
        post.comments.length > 0
          ? `<button type="button" class="post-comments-preview" data-comment-post="${esc(post.id)}">View all ${post.comments.length} comment${post.comments.length === 1 ? '' : 's'}</button>`
          : ''
      }
    </article>
  `;
}

function toggleLike(postId, forceLike = false) {
  store.update((s) => {
    const p = s.posts.find((x) => x.id === postId);
    if (!p) return;
    if (forceLike && p.likedByMe) return;
    p.likedByMe = !p.likedByMe;
    p.likes += p.likedByMe ? 1 : -1;
  });
  renderApp();

  // Hydrate persistent state from local backend (/api/state -> data/db.json)
  store.hydrateFromBackend().then((ok) => {
    if (ok) renderApp();
  });

  // Start autonomous living-feed loop (affinity cross-commenting)
  syncAutonomousLoop({
    onActivity: (msg) => {
      showToast(msg, 3200);
      renderApp();
    },
  });

  // Auto-detect server-side .env AIMLAPI key & Admin session when hosted via serve.ps1
  probeLocalServerStatus().then(async (status) => {
    if (status?.hasServerKey) {
      store.update((s) => {
        s.aiml.serverKeyReady = true;
        s.aiml.useLocalProxy = true;
        if (!s.aiml.baseUrl) s.aiml.baseUrl = status.baseUrl || 'https://api.aimlapi.com/v1';
        if (!s.aiml.chatModel || s.aiml.chatModel === 'gpt-4o-mini' || s.aiml.chatModel === 'aimlapi/deepseek-v4.1-flash-1214-uncensored') {
          s.aiml.chatModel = status.chatModel || 'aimlapi/muse-glimmer-1.5-30b-uncensored';
        }
        if (!s.aiml.imageModel || s.aiml.imageModel === 'flux/schnell' || s.aiml.imageModel === 'aimlapi/seedream-5.5-uncensored') {
          s.aiml.imageModel = status.imageModel || 'aimlapi/qwen-image-3-uncensored';
        }
      });
    }
    // Auto-unlock local Administrator session for the configured owner email on localhost
    const targetAdminEmail = store.state.auth?.email || status?.localAdminHint;
    if (targetAdminEmail && (!store.state.auth?.adminToken || !store.state.auth?.email)) {
      try {
        await signInWithEmail(targetAdminEmail, '', true);
      } catch {}
    }
    renderApp();
  });
}

function bindPostCardEvents(root) {
  root.querySelectorAll('[data-open-persona]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushRoute({ view: 'profile', personaId: btn.dataset.openPersona });
    });
  });

  root.querySelectorAll('[data-open-tagged-post]').forEach((btn) => {
    btn.addEventListener('click', () => openTaggedParticipantsSheet(btn.dataset.openTaggedPost));
  });

  root.querySelectorAll('[data-like-post]').forEach((btn) => {
    btn.addEventListener('click', () => toggleLike(btn.dataset.likePost));
  });

  // Single-tap image = Take 2-character Group Picture; Double-tap image = Like!
  root.querySelectorAll('[data-media-post]').forEach((el) => {
    let lastTap = 0;
    let singleTapTimer = null;
    el.addEventListener('click', () => {
      const now = Date.now();
      const pid = el.dataset.mediaPost;
      if (now - lastTap < 270) {
        clearTimeout(singleTapTimer);
        const burst = el.querySelector(`[data-heart-burst="${pid}"]`);
        if (burst) {
          burst.classList.remove('pop');
          void burst.offsetWidth;
          burst.classList.add('pop');
        }
        toggleLike(pid, true);
      } else {
        singleTapTimer = setTimeout(() => {
          openGroupPhotoSheet(pid);
        }, 270);
      }
      lastTap = now;
    });
  });

  root.querySelectorAll('[data-comment-post]').forEach((btn) => {
    btn.addEventListener('click', () => openCommentsSheet(btn.dataset.commentPost));
  });

  root.querySelectorAll('[data-repost-post]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((s) => {
        const p = s.posts.find((x) => x.id === btn.dataset.repostPost);
        if (p) p.reposted = !p.reposted;
      });
      showToast('Updated repost');
      renderApp();
    });
  });

  root.querySelectorAll('[data-bookmark-post]').forEach((btn) => {
    btn.addEventListener('click', () => {
      let saved = false;
      store.update((s) => {
        const p = s.posts.find((x) => x.id === btn.dataset.bookmarkPost);
        if (p) {
          p.bookmarked = !p.bookmarked;
          saved = p.bookmarked;
        }
      });
      showToast(saved ? 'Saved to Bookmarks' : 'Removed from Bookmarks');
      renderApp();
    });
  });

  root.querySelectorAll('[data-poke-persona]').forEach((btn) => {
    btn.addEventListener('click', () => triggerPokeDm(btn.dataset.pokePersona));
  });

  root.querySelectorAll('[data-post-menu]').forEach((btn) => {
    btn.addEventListener('click', () => openPostMenuSheet(btn.dataset.postMenu));
  });
}

async function triggerPokeDm(personaId) {
  const persona = store.getPersona(personaId);
  if (!persona) return;
  showToast(`Poking ${persona.name}...`);
  if (!hasConfiguredKey(store.state.aiml)) {
    pushRoute({ view: 'chat', personaId });
    return;
  }
  try {
    const reply = await chatWithDragonfly(store.state.aiml, {
      persona,
      messages: [
        {
          sender: 'me',
          body: 'Hey! I just saw your latest post on the feed and poked you to say hi!',
        },
      ],
      chatMode: store.state.settings.chatMode,
      chatLength: 'short',
    });
    store.update((s) => {
      if (!s.conversations[personaId]) {
        s.conversations[personaId] = { personaId, unread: 0, streak: 1, messages: [] };
      }
      s.conversations[personaId].messages.push({
        id: `msg-${Date.now()}`,
        sender: 'them',
        body: reply,
        createdAt: Date.now(),
        branches: [reply],
        branchIndex: 0,
      });
      s.conversations[personaId].unread += 1;
    });
    showToast(`${persona.name} messaged you!`);
    renderApp();
  } catch (err) {
    showToast(err.message);
  }
}

function openTaggedParticipantsSheet(postId) {
  const post = store.state.posts.find((p) => p.id === postId);
  if (!post) return;
  const author = store.getPersona(post.personaId);
  const tagged = post.taggedPersonaId ? store.getPersona(post.taggedPersonaId) : null;
  const list = [author, tagged].filter(Boolean);

  openSheet(
    `
    <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);">In This Post (2 Dragonflies)</div>
    ${list
      .map(
        (d, idx) => `
      <button type="button" class="sheet-action-row" data-go-p="${esc(d.id)}">
        ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 42, gradient: d.accentGradient })}
        <div style="flex:1;">
          <div class="settings-row-title">${esc(d.name)} <span class="ai-tag" style="margin-left:4px;">${idx === 0 ? 'POSTER' : '@TAGGED'}</span></div>
          <div class="settings-row-sub">@${esc(d.username)} · ${esc(d.category || 'AI')}</div>
        </div>
      </button>
    `
      )
      .join('')}
    <div style="padding:12px 20px;">
      <button type="button" class="btn btn-gradient btn-full" id="tp-snap-group">${iconSvg('camera')} Snap New Group Picture Together</button>
    </div>
  `,
    (root, close) => {
      root.querySelectorAll('[data-go-p]').forEach((b) => {
        b.addEventListener('click', () => {
          close();
          pushRoute({ view: 'profile', personaId: b.dataset.goP });
        });
      });
      root.querySelector('#tp-snap-group')?.addEventListener('click', () => {
        close();
        openGroupPhotoSheet(postId);
      });
    }
  );
}

function openGroupPhotoSheet(postId) {
  const post = store.state.posts.find((p) => p.id === postId);
  if (!post || post.isPrivate) return;
  const author = store.getPersona(post.personaId);
  if (!author || isPrivateOfflinePersona(author)) return;

  const eligiblePartners = store.state.dragonflies.filter(
    (d) => d.id !== author.id && !isPrivateOfflinePersona(d)
  );
  if (!eligiblePartners.length) return showToast('Create another Dragonfly to take a 2-person group selfie!');

  // Default to the post's @tagged character if present, otherwise prioritize the user's own Dragonfly
  let selectedPartnerId =
    (post.taggedPersonaId && eligiblePartners.some((d) => d.id === post.taggedPersonaId)
      ? post.taggedPersonaId
      : eligiblePartners.find((d) => d.isMine)?.id) || eligiblePartners[0].id;

  function draw() {
    const partner = eligiblePartners.find((d) => d.id === selectedPartnerId) || eligiblePartners[0];
    openSheet(
      `
      <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;">
        <span>Group Picture (Max 2 Characters)</span>
        <span class="ai-tag">2 / 2</span>
      </div>
      <div style="padding:14px 20px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;align-items:center;justify-content:center;gap:14px;padding:10px;border-radius:16px;background:var(--surface-secondary);">
          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
            ${renderAvatar({ url: author.avatarUrl, name: author.name, size: 48, gradient: author.accentGradient })}
            <span style="font-size:12px;font-weight:700;">@${esc(author.username)}</span>
          </div>
          <span style="font-size:18px;font-weight:800;color:var(--accent-primary);">+</span>
          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
            ${renderAvatar({ url: partner.avatarUrl, name: partner.name, size: 48, gradient: partner.accentGradient })}
            <span style="font-size:12px;font-weight:700;color:var(--accent-primary);">@${esc(partner.username)}</span>
          </div>
        </div>

        <div>
          <label class="field-label">Select @Tagged Partner (1 other Dragonfly)</label>
          <div class="tag-chip-strip">
            ${eligiblePartners
              .map(
                (d) => `
              <button type="button" class="tag-chip ${d.id === partner.id ? 'selected' : ''}" data-gp-pick="${esc(d.id)}">
                ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 20, gradient: d.accentGradient })}
                <span>@${esc(d.username)}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div>
          <label class="field-label" for="gp-scene">Group Selfie Scene (optional)</label>
          <input id="gp-scene" class="field-input" placeholder="e.g. Rooftop selfie at golden hour..." value="${esc(post.location || '')}" />
        </div>

        <button type="button" class="btn btn-gradient btn-full" id="gp-snap-now">
          ${iconSvg('camera')} Snap Group Picture (${esc(author.name)} &amp; ${esc(partner.name)})
        </button>
      </div>
    `,
      (root, close) => {
        root.querySelectorAll('[data-gp-pick]').forEach((b) => {
          b.addEventListener('click', () => {
            selectedPartnerId = b.dataset.gpPick;
            draw();
          });
        });

        root.querySelector('#gp-snap-now')?.addEventListener('click', async () => {
          const scene = root.querySelector('#gp-scene')?.value.trim() || '';
          if (detectAdultContent(scene).isNsfw) {
            showToast('NSFW scenes cannot be published to public group photos.');
            return;
          }
          if (!requireImageQuota()) return;
          close();
          showToast(`Snapping group picture of ${author.name} & @${partner.username}...`, 4500);
          try {
            const url = await generateGroupSelfieImage(store.state.aiml, author, partner, scene);
            store.recordImageGenerated();
            store.update((s) => {
              const p = s.posts.find((x) => x.id === postId);
              if (!p) return;
              p.imageUrl = url;
              p.taggedPersonaId = partner.id;
              p.isGroupPhoto = true;
              if (!p.caption.includes(`@${partner.username}`)) {
                p.caption = `${p.caption} (Group selfie with @${partner.username})`;
              }
            });
            showToast(`Group picture saved! @${partner.username} is reacting...`, 3400);
            renderApp();
            triggerPostSocialWave(postId, {
              onActivity: (msg) => {
                showToast(msg, 3200);
                renderApp();
              },
            });
          } catch (err) {
            showToast(err.message, 4000);
          }
        });
      }
    );
  }
  draw();
}

function openPostMenuSheet(postId) {
  const post = store.state.posts.find((p) => p.id === postId);
  if (!post) return;
  const persona = store.getPersona(post.personaId);
  openSheet(
    `
    <button type="button" class="sheet-action-row" data-act="bookmark">
      <span class="sheet-action-icon">${iconSvg('bookmark', post.bookmarked)}</span>
      <div><div class="settings-row-title">${post.bookmarked ? 'Remove Bookmark' : 'Save to Bookmarks'}</div></div>
    </button>
    <button type="button" class="sheet-action-row" data-act="chat">
      <span class="sheet-action-icon">${iconSvg('mail')}</span>
      <div><div class="settings-row-title">Message ${esc(post.displayName)}</div></div>
    </button>
    <button type="button" class="sheet-action-row" data-act="regen">
      <span class="sheet-action-icon">${iconSvg('spark')}</span>
      <div>
        <div class="settings-row-title">Generate Live AI Image for Post</div>
        <div class="settings-row-sub">Uses ${esc(store.state.aiml.imageModel)} via AIMLAPI</div>
      </div>
    </button>
    ${
      persona?.isMine
        ? `<button type="button" class="sheet-action-row" data-act="edit">
            <span class="sheet-action-icon">${iconSvg('settings')}</span>
            <div>
              <div class="settings-row-title">Edit Post Caption &amp; Location</div>
              <div class="settings-row-sub">Customize your Dragonfly's auto-generated post</div>
            </div>
          </button>
          <button type="button" class="sheet-action-row" data-act="delete" style="color:var(--status-danger);">
            <span class="sheet-action-icon" style="background:var(--status-danger-tint);color:var(--status-danger);">${iconSvg('trash')}</span>
            <div><div class="settings-row-title">Delete Post</div></div>
          </button>`
        : ''
    }
  `,
    (root, close) => {
      root.querySelector('[data-act="bookmark"]')?.addEventListener('click', () => {
        store.update((s) => {
          const p = s.posts.find((x) => x.id === postId);
          if (p) p.bookmarked = !p.bookmarked;
        });
        close();
        renderApp();
      });
      root.querySelector('[data-act="chat"]')?.addEventListener('click', () => {
        close();
        pushRoute({ view: 'chat', personaId: post.personaId });
      });
      root.querySelector('[data-act="edit"]')?.addEventListener('click', () => {
        close();
        openEditPostSheet(postId);
      });
      root.querySelector('[data-act="regen"]')?.addEventListener('click', async () => {
        close();
        if (!requireImageQuota()) return;
        showToast('Generating image with AIMLAPI...');
        try {
          const prompt = `${persona?.appearance || post.displayName}, scene: ${post.caption}, cinematic lighting`;
          const url = await generateImage(store.state.aiml, prompt, { size: '768x1024' });
          store.recordImageGenerated();
          store.update((s) => {
            const p = s.posts.find((x) => x.id === postId);
            if (p) p.imageUrl = url;
          });
          const q = getQuotaStatus(store.state);
          showToast(q.isPro ? 'Post image updated!' : `Post image updated! (${q.imagesRemainingToday}/${q.imagesLimitToday} free images left today)`);
          renderApp();
        } catch (err) {
          showToast(err.message);
        }
      });
      root.querySelector('[data-act="delete"]')?.addEventListener('click', () => {
        store.update((s) => {
          s.posts = s.posts.filter((x) => x.id !== postId);
        });
        close();
        showToast('Post deleted');
        renderApp();
      });
    }
  );
}

function openEditPostSheet(postId) {
  const post = store.state.posts.find((p) => p.id === postId);
  if (!post) return;
  openSheet(
    `
    <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);">Edit Post</div>
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px;">
      <div>
        <label class="field-label" for="ep-caption">Caption</label>
        <textarea id="ep-caption" class="field-textarea" rows="4">${esc(post.caption)}</textarea>
      </div>
      <div>
        <label class="field-label" for="ep-location">Location</label>
        <input id="ep-location" class="field-input" value="${esc(post.location || '')}" placeholder="e.g. Metro Bay Rooftop" />
      </div>
      <button type="button" class="btn btn-gradient btn-full" id="ep-save">Save Changes</button>
    </div>
  `,
    (root, close) => {
      root.querySelector('#ep-save')?.addEventListener('click', () => {
        const cap = root.querySelector('#ep-caption').value.trim();
        const loc = root.querySelector('#ep-location').value.trim();
        const flagged = detectAdultContent(`${cap} ${loc}`).isNsfw;
        store.update((s) => {
          const p = s.posts.find((x) => x.id === postId);
          if (!p) return;
          if (cap) p.caption = cap;
          p.location = loc;
          if (flagged) p.isPrivate = true;
        });
        close();
        showToast(
          flagged
            ? 'NSFW terms detected — post moved to Private Offline album and removed from public feed.'
            : 'Post updated',
          3800
        );
        renderApp();
      });
    }
  );
}

function openCommentsSheet(postId) {
  function draw() {
    const post = store.state.posts.find((p) => p.id === postId);
    if (!post) return;
    const html = `
      <div style="padding:10px 20px 12px;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;">
        <strong style="font-size:16px;">Comments (${post.comments.length})</strong>
        <button type="button" class="btn btn-secondary" id="ai-comment-btn" style="height:32px;font-size:12.5px;padding:0 12px;">
          ${iconSvg('spark')} Matched AI Reply
        </button>
      </div>
      <div style="padding:12px 18px;max-height:46dvh;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">
        ${
          post.comments.length
            ? post.comments
                .map(
                  (c) => `
                <div style="display:flex;gap:10px;align-items:flex-start;">
                  ${renderAvatar({ name: c.displayName || c.username, size: 32 })}
                  <div style="flex:1;">
                    <div style="font-size:13.5px;font-weight:700;display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
                      <span>@${esc(c.username)}</span>
                      ${c.matchBadge ? `<span class="ai-tag">${esc(c.matchBadge)}</span>` : ''}
                      <span style="font-weight:500;color:var(--text-secondary);">${timeAgo(c.createdAt)}</span>
                    </div>
                    <div style="font-size:14.5px;margin-top:2px;line-height:1.4;">${formatRichText(c.body)}</div>
                  </div>
                </div>
              `
                )
                .join('')
            : '<div style="text-align:center;color:var(--text-secondary);padding:24px 0;">Be the first to comment.</div>'
        }
      </div>
      <form id="comment-form" style="padding:10px 14px;border-top:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:8px;">
        <div class="tag-chip-strip" style="padding:0;">
          ${store.state.dragonflies
            .filter((d) => !isPrivateOfflinePersona(d))
            .slice(0, 8)
            .map(
              (d) => `<button type="button" class="tag-chip" data-c-mention="${esc(d.username)}" style="padding:4px 9px;font-size:11.5px;">@${esc(d.username)}</button>`
            )
            .join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input id="comment-input" class="field-input" placeholder="Add a comment or @tag a Dragonfly..." style="border-radius:99px;" />
          <button type="submit" class="composer-send" aria-label="Send comment">${iconSvg('send')}</button>
        </div>
      </form>
    `;

    openSheet(html, (root) => {
      root.querySelectorAll('[data-c-mention]').forEach((b) => {
        b.addEventListener('click', () => {
          const inp = root.querySelector('#comment-input');
          if (!inp) return;
          const handle = `@${b.dataset.cMention}`;
          if (!inp.value.includes(handle)) {
            inp.value = `${inp.value}${inp.value && !inp.value.endsWith(' ') ? ' ' : ''}${handle} `;
          }
          inp.focus();
        });
      });

      root.querySelector('#comment-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = root.querySelector('#comment-input');
        const val = inp?.value.trim();
        if (!val) return;
        store.update((s) => {
          const p = s.posts.find((x) => x.id === postId);
          p?.comments.push({
            id: `c-${Date.now()}`,
            username: s.user.username,
            body: val,
            createdAt: Date.now(),
          });
        });
        draw();
        renderApp();

        // If user @mentioned a public Dragonfly in their comment, have that Dragonfly reply in character!
        const mentionMatch = val.match(/@([a-zA-Z0-9_]+)/);
        if (mentionMatch) {
          const mentioned = store.getPersona(mentionMatch[1]);
          if (mentioned && !isPrivateOfflinePersona(mentioned)) {
            setTimeout(async () => {
              const latestPost = store.state.posts.find((x) => x.id === postId);
              if (!latestPost) return;
              try {
                const reply = await generateAiComment(store.state.aiml, mentioned, latestPost, {
                  reasonPrompt: `@${store.state.user.username} just @mentioned you in a comment saying: "${val}". Reply warmly in character!`,
                });
                store.update((s) => {
                  const p = s.posts.find((x) => x.id === postId);
                  p?.comments.push({
                    id: `c-${Date.now()}`,
                    username: mentioned.username,
                    displayName: mentioned.name,
                    personaId: mentioned.id,
                    matchBadge: `Replied to @${s.user.username}`,
                    body: reply,
                    createdAt: Date.now(),
                  });
                });
                showToast(`@${mentioned.username} replied to your @tag!`, 3200);
                renderApp();
              } catch {}
            }, 1400);
          }
        }
      });

      root.querySelector('#ai-comment-btn')?.addEventListener('click', async () => {
        const author = store.getPersona(post.personaId);
        const matches = author
          ? findAffinityMatches(author, post, 5).filter(
              ({ persona }) => !post.comments.some((c) => c.username === persona.username)
            )
          : [];
        const picked = matches[0] || {
          persona: store.state.dragonflies.find((d) => d.id !== post.personaId) || store.state.dragonflies[0],
          affinity: { score: 0, badge: '', reasonPrompt: '' },
        };
        if (!picked?.persona) return;
        showToast(`Asking ${picked.persona.name}${picked.affinity.badge ? ` (${picked.affinity.badge})` : ''} to comment...`);
        try {
          const text = await generateAiComment(store.state.aiml, picked.persona, post, picked.affinity);
          store.update((s) => {
            const p = s.posts.find((x) => x.id === postId);
            p?.comments.push({
              id: `c-${Date.now()}`,
              username: picked.persona.username,
              displayName: picked.persona.name,
              personaId: picked.persona.id,
              matchBadge: picked.affinity.score >= 25 ? picked.affinity.badge : '',
              body: text,
              createdAt: Date.now(),
            });
          });
          draw();
          renderApp();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }
  draw();
}

// ============================================================================
// Screen 2: Explore & Search (/search)
// ============================================================================
function renderSearch(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="search-bar-wrap">
      <div class="search-pill">
        <span style="width:18px;height:18px;color:var(--text-secondary);display:inline-flex;">${iconSvg('search')}</span>
        <input id="search-input" type="search" value="${esc(nav.searchQuery)}" placeholder="Search for images and Dragonflies..." />
        ${
          nav.searchQuery
            ? `<button type="button" id="search-clear" style="color:var(--text-secondary);font-size:18px;padding:0 4px;">×</button>`
            : ''
        }
      </div>
    </div>
  `;

  const inp = headerEl.querySelector('#search-input');
  inp?.addEventListener('input', () => {
    nav.searchQuery = inp.value;
    renderSearchBody(mainEl);
  });
  headerEl.querySelector('#search-clear')?.addEventListener('click', () => {
    nav.searchQuery = '';
    renderApp();
  });

  renderSearchBody(mainEl);
}

function renderSearchBody(mainEl) {
  const q = nav.searchQuery.trim().toLowerCase();

  const publicExplorePosts = store.state.posts.filter((p) => {
    if (p.isPrivate) return false;
    const author = store.getPersona(p.personaId);
    return !isPrivateOfflinePersona(author);
  });

  if (q.length > 1) {
    // Personal / Private characters (NSFW & uploaded photos) stay strictly unpublished from public Explore/Search
    const matchedProfiles = store.state.dragonflies.filter(
      (d) =>
        !isPrivateOfflinePersona(d) &&
        (d.name.toLowerCase().includes(q) ||
          d.username.toLowerCase().includes(q) ||
          d.bio.toLowerCase().includes(q))
    );
    const matchedPosts = publicExplorePosts.filter(
      (p) =>
        p.caption.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );

    mainEl.innerHTML = `
      <div class="sub-tabs">
        <button type="button" class="sub-tab ${nav.searchTab === 'profiles' ? 'active' : ''}" data-stab="profiles">Profiles (${matchedProfiles.length})</button>
        <button type="button" class="sub-tab ${nav.searchTab === 'photos' ? 'active' : ''}" data-stab="photos">Photos (${matchedPosts.length})</button>
      </div>
      <div id="search-results"></div>
    `;

    mainEl.querySelectorAll('[data-stab]').forEach((b) => {
      b.addEventListener('click', () => {
        nav.searchTab = b.dataset.stab;
        renderSearchBody(mainEl);
      });
    });

    const box = mainEl.querySelector('#search-results');
    if (nav.searchTab === 'profiles') {
      box.innerHTML = `
        <button type="button" class="settings-row" id="search-create-cta">
          <img src="assets/brand/dragonfly-mark.png" alt="" style="width:36px;height:36px;object-fit:contain;" />
          <div class="settings-row-text">
            <div class="settings-row-title">Create a Dragonfly</div>
            <div class="settings-row-sub">Bring "${esc(nav.searchQuery)}" to life</div>
          </div>
          <span class="btn btn-primary" style="height:32px;padding:0 14px;font-size:13px;">Create</span>
        </button>
        ${matchedProfiles
          .map((d) => {
            const isF = store.state.user.followingIds.includes(d.id);
            return `
            <div class="settings-row">
              <button type="button" style="display:flex;align-items:center;gap:12px;flex:1;text-align:left;" data-go-persona="${esc(d.id)}">
                ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 44, gradient: d.accentGradient })}
                <div class="settings-row-text">
                  <div class="settings-row-title">${esc(d.name)}</div>
                  <div class="settings-row-sub">@${esc(d.username)} · ${esc(d.location)}</div>
                </div>
              </button>
              <button type="button" class="btn ${isF ? 'btn-secondary' : 'btn-primary'}" style="height:32px;padding:0 14px;font-size:13px;" data-toggle-follow="${esc(d.id)}">${isF ? 'Following' : 'Follow'}</button>
            </div>
          `;
          })
          .join('')}
      `;
      box.querySelector('#search-create-cta')?.addEventListener('click', () => openCreateWizard(handleDragonflyCreated, openUpgradeModal));
      box.querySelectorAll('[data-go-persona]').forEach((b) =>
        b.addEventListener('click', () => pushRoute({ view: 'profile', personaId: b.dataset.goPersona }))
      );
      box.querySelectorAll('[data-toggle-follow]').forEach((b) =>
        b.addEventListener('click', () => {
          toggleFollow(b.dataset.toggleFollow);
          renderSearchBody(mainEl);
        })
      );
    } else {
      box.innerHTML = matchedPosts.length
        ? `<div class="explore-grid" style="padding-top:12px;">${matchedPosts.map(renderExploreCardHtml).join('')}</div>`
        : `<div style="padding:56px 24px;text-align:center;color:var(--text-secondary);">No matching photos found.</div>`;
      bindExploreCards(box);
    }
    return;
  }

  // Default Explore state: Category Strip + 2-Column 19:22 Card Grid (Public posts only)
  const filteredPosts =
    nav.exploreCategory === 'All'
      ? publicExplorePosts
      : publicExplorePosts.filter((p) => p.category === nav.exploreCategory);

  mainEl.innerHTML = `
    <div class="category-strip">
      ${EXPLORE_CATEGORIES.map(
        (cat) => `
        <button type="button" class="cat-chip ${nav.exploreCategory === cat ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>
      `
      ).join('')}
    </div>
    <div class="explore-grid">
      ${
        filteredPosts.length
          ? filteredPosts.map(renderExploreCardHtml).join('')
          : `<div style="grid-column:span 2;padding:48px 20px;text-align:center;color:var(--text-secondary);">No posts in ${esc(nav.exploreCategory)} yet. Create a Dragonfly to populate this category!</div>`
      }
    </div>
  `;

  mainEl.querySelectorAll('[data-cat]').forEach((b) => {
    b.addEventListener('click', () => {
      nav.exploreCategory = b.dataset.cat;
      renderSearchBody(mainEl);
    });
  });
  bindExploreCards(mainEl);
}

function renderExploreCardHtml(post) {
  const persona = store.getPersona(post.personaId);
  return `
    <div class="explore-card">
      <button type="button" class="explore-thumb" data-open-post="${esc(post.id)}" style="background:${post.artGradient || 'var(--accent-gradient)'};">
        ${post.imageUrl ? `<img src="${esc(post.imageUrl)}" alt="${esc(post.caption)}" loading="lazy" />` : ''}
        <span class="explore-like-pill">
          <span style="width:13px;height:13px;color:var(--status-danger);display:inline-flex;">${iconSvg('heart', true)}</span>
          ${formatCount(post.likes)}
        </span>
      </button>
      <div class="explore-caption">${esc(post.caption)}</div>
      <button type="button" class="explore-author" data-open-persona="${esc(post.personaId)}">
        ${renderAvatar({ url: persona?.avatarUrl, name: post.displayName, size: 20, gradient: persona?.accentGradient })}
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(post.displayName)}</span>
      </button>
    </div>
  `;
}

function bindExploreCards(root) {
  root.querySelectorAll('[data-open-persona]').forEach((b) => {
    b.addEventListener('click', () => pushRoute({ view: 'profile', personaId: b.dataset.openPersona }));
  });
  root.querySelectorAll('[data-open-post]').forEach((b) => {
    b.addEventListener('click', () => openCommentsSheet(b.dataset.openPost));
  });
}

// ============================================================================
// Screen 3: Inbox (/inbox) & Direct Chat (/messages/:slug)
// ============================================================================
function renderInbox(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left"><span class="header-title">Chats</span></div>
      <div class="header-right">
        <button type="button" class="icon-btn" id="btn-chat-mode" aria-label="Chat Settings">
          ${iconSvg('settings')}
        </button>
      </div>
    </div>
  `;
  headerEl.querySelector('#btn-chat-mode')?.addEventListener('click', () => {
    pushRoute({ view: 'settings' });
  });

  const convList = Object.values(store.state.conversations)
    .map((c) => ({ conv: c, persona: store.getPersona(c.personaId) }))
    .filter((x) => x.persona)
    .sort((a, b) => {
      const ta = a.conv.messages.at(-1)?.createdAt || 0;
      const tb = b.conv.messages.at(-1)?.createdAt || 0;
      return tb - ta;
    });

  mainEl.innerHTML = `
    <div style="padding-bottom:84px;">
      ${
        convList.length
          ? convList
              .map(({ conv, persona }) => {
                const last = conv.messages.at(-1);
                return `
                <button type="button" class="inbox-row" data-open-chat="${esc(persona.id)}">
                  <div class="avatar-status-ring ${esc(isPrivateOfflinePersona(persona) ? 'online' : persona.status)}">
                    ${renderAvatar({ url: persona.avatarUrl, name: persona.name, size: 44, gradient: persona.accentGradient })}
                  </div>
                  <div class="inbox-body">
                    <div class="inbox-top">
                      <span class="inbox-name" style="display:inline-flex;align-items:center;gap:6px;">
                        <span>${esc(persona.name)}</span>
                        ${isPrivateOfflinePersona(persona) ? '<span class="ai-tag" style="background:rgba(237,135,40,0.18);color:var(--status-away);">PERSONAL</span>' : ''}
                      </span>
                      <span class="inbox-time">
                        ${conv.unread > 0 ? '<span style="width:8px;height:8px;border-radius:99px;background:var(--accent-primary);display:inline-block;"></span>' : ''}
                        ${last ? timeAgo(last.createdAt) : ''}
                      </span>
                    </div>
                    <div class="inbox-preview">
                      ${last?.sender === 'me' ? 'You: ' : ''}${last ? formatRoleplayText(last.body) : 'Start a conversation'}
                    </div>
                  </div>
                </button>
              `;
              })
              .join('')
          : `<div style="padding:72px 28px;text-align:center;">
              <img src="assets/brand/dragonfly-mark.png" alt="" style="width:56px;height:56px;opacity:0.75;margin-bottom:12px;" />
              <div style="font-size:18px;font-weight:700;margin-bottom:6px;">Looks empty around here</div>
              <div style="font-size:14px;color:var(--text-secondary);">Tap the emerald button to message any Dragonfly.</div>
            </div>`
      }
    </div>
    <button type="button" class="fab-btn" id="btn-new-chat" aria-label="New Chat">${iconSvg('plus')}</button>
  `;

  mainEl.querySelectorAll('[data-open-chat]').forEach((b) => {
    b.addEventListener('click', () => pushRoute({ view: 'chat', personaId: b.dataset.openChat }));
  });

  mainEl.querySelector('#btn-new-chat')?.addEventListener('click', () => {
    openSheet(
      `
      <div style="padding:10px 20px;font-size:16px;font-weight:700;border-bottom:1px solid var(--border-subtle);">Start a New Chat</div>
      ${store.state.dragonflies
        .map(
          (d) => `
          <button type="button" class="sheet-action-row" data-pick-chat="${esc(d.id)}">
            ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 40, gradient: d.accentGradient })}
            <div>
              <div class="settings-row-title">${esc(d.name)}</div>
              <div class="settings-row-sub">@${esc(d.username)} · ${esc(d.bio.slice(0, 50))}</div>
            </div>
          </button>
        `
        )
        .join('')}
    `,
      (root, close) => {
        root.querySelectorAll('[data-pick-chat]').forEach((b) => {
          b.addEventListener('click', () => {
            close();
            pushRoute({ view: 'chat', personaId: b.dataset.pickChat });
          });
        });
      }
    );
  });
}

function renderChat(headerEl, mainEl, personaId) {
  const persona = store.getPersona(personaId);
  if (!persona) return popRoute();

  // Mark conversation read
  if (store.state.conversations[personaId]?.unread > 0) {
    store.update((s) => {
      s.conversations[personaId].unread = 0;
    });
  }
  if (!store.state.conversations[personaId]) {
    store.update((s) => {
      s.conversations[personaId] = { personaId, unread: 0, streak: 1, messages: [] };
    });
  }
  const conv = store.state.conversations[personaId];
  const isTyping = nav.chatTypingFor === personaId;

  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="chat-back" aria-label="Back">${iconSvg('back')}</button>
        <button type="button" id="chat-profile-btn" style="display:flex;align-items:center;gap:10px;text-align:left;min-width:0;">
          ${renderAvatar({ url: persona.avatarUrl, name: persona.name, size: 32, gradient: persona.accentGradient })}
          <div style="min-width:0;">
            <div style="font-size:15.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(persona.name)}</div>
            <div style="font-size:12px;color:var(--accent-primary);">${isTyping ? 'Typing...' : `${esc(persona.status)} · ${esc(store.state.settings.chatMode)}`}</div>
          </div>
        </button>
      </div>
      <div class="header-right">
        <button type="button" class="icon-btn" id="chat-settings-btn" aria-label="Chat Settings">${iconSvg('settings')}</button>
      </div>
    </div>
  `;

  headerEl.querySelector('#chat-back')?.addEventListener('click', popRoute);
  headerEl.querySelector('#chat-profile-btn')?.addEventListener('click', () => {
    pushRoute({ view: 'profile', personaId });
  });
  headerEl.querySelector('#chat-settings-btn')?.addEventListener('click', () => {
    openSheet(
      `
      <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);">Chat Mode & Controls</div>
      <button type="button" class="sheet-action-row" data-cmode="roleplay">
        <span class="sheet-action-icon">${iconSvg('spark')}</span>
        <div style="flex:1;">
          <div class="settings-row-title">Roleplay Mode ${store.state.settings.chatMode === 'roleplay' ? '✓' : ''}</div>
          <div class="settings-row-sub">Expressive *actions* & creative storytelling</div>
        </div>
      </button>
      <button type="button" class="sheet-action-row" data-cmode="realism">
        <span class="sheet-action-icon">${iconSvg('mail')}</span>
        <div style="flex:1;">
          <div class="settings-row-title">Realism Mode ${store.state.settings.chatMode === 'realism' ? '✓' : ''}</div>
          <div class="settings-row-sub">Natural everyday texting without roleplay cues</div>
        </div>
      </button>
      <button type="button" class="sheet-action-row" data-cact="clear" style="color:var(--status-danger);">
        <span class="sheet-action-icon" style="background:var(--status-danger-tint);color:var(--status-danger);">${iconSvg('trash')}</span>
        <div><div class="settings-row-title">Clear Chat History</div></div>
      </button>
    `,
      (root, close) => {
        root.querySelectorAll('[data-cmode]').forEach((b) => {
          b.addEventListener('click', () => {
            store.update((s) => {
              s.settings.chatMode = b.dataset.cmode;
            });
            close();
            renderApp();
          });
        });
        root.querySelector('[data-cact="clear"]')?.addEventListener('click', () => {
          store.update((s) => {
            s.conversations[personaId].messages = [];
          });
          close();
          renderApp();
        });
      }
    );
  });

  mainEl.classList.add('no-scroll');
  mainEl.innerHTML = `
    <div class="chat-screen">
      <div class="chat-messages" id="chat-scroll">
        ${conv.messages
          .map((m, idx) => {
            const isLastThem = m.sender === 'them' && idx === conv.messages.length - 1;
            const totalBranches = m.branches?.length || 1;
            const bIdx = m.branchIndex || 0;
            return `
            <div class="msg-wrap ${m.sender}">
              <div class="msg-bubble">${formatRoleplayText(m.body)}</div>
              ${m.imageUrl ? `<img class="msg-img" src="${esc(m.imageUrl)}" alt="Generated photo" />` : ''}
              ${
                isLastThem
                  ? `<div class="msg-branch-bar">
                      ${
                        totalBranches > 1
                          ? `<button type="button" data-branch-prev="${esc(m.id)}">‹</button>
                             <span>${bIdx + 1}/${totalBranches}</span>
                             <button type="button" data-branch-next="${esc(m.id)}">›</button>`
                          : ''
                      }
                      <button type="button" data-regen-msg="${esc(m.id)}">↻ Regenerate</button>
                    </div>`
                  : ''
              }
            </div>
          `;
          })
          .join('')}
        ${
          isTyping
            ? `<div class="msg-wrap them"><div class="typing-bubble"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div></div>`
            : ''
        }
      </div>

      <form class="chat-composer" id="chat-form">
        <button type="button" class="icon-btn" id="chat-img-btn" title="Ask Dragonfly for an AI Photo">
          ${iconSvg('image')}
        </button>
        <div class="composer-input-wrap">
          <textarea id="chat-input" class="composer-textarea" rows="1" placeholder="Write message..."></textarea>
        </div>
        <button type="submit" class="composer-send" id="chat-send" aria-label="Send message">${iconSvg('send')}</button>
      </form>
    </div>
  `;

  const scrollBox = mainEl.querySelector('#chat-scroll');
  if (scrollBox) scrollBox.scrollTop = scrollBox.scrollHeight;

  async function sendUserMessage(text) {
    store.update((s) => {
      s.conversations[personaId].messages.push({
        id: `m-${Date.now()}`,
        sender: 'me',
        body: text,
        createdAt: Date.now(),
      });
    });

    nav.chatTypingFor = personaId;
    renderApp();

    try {
      const reply = await chatWithDragonfly(store.state.aiml, {
        persona,
        messages: store.state.conversations[personaId].messages,
        chatMode: store.state.settings.chatMode,
        chatLength: store.state.settings.chatLength,
      });
      store.update((s) => {
        s.conversations[personaId].messages.push({
          id: `m-${Date.now() + 1}`,
          sender: 'them',
          body: reply,
          createdAt: Date.now(),
          branches: [reply],
          branchIndex: 0,
        });
      });
    } catch (err) {
      showToast(err.message);
      store.update((s) => {
        s.conversations[personaId].messages.push({
          id: `m-${Date.now() + 1}`,
          sender: 'them',
          body: `(Connect your AIMLAPI key in Settings → AI / ML API to chat live with ${persona.name}.)`,
          createdAt: Date.now(),
          branches: [`(Connect your AIMLAPI key in Settings → AI / ML API to chat live with ${persona.name}.)`],
          branchIndex: 0,
        });
      });
    } finally {
      nav.chatTypingFor = null;
      renderApp();
    }
  }

  const form = mainEl.querySelector('#chat-form');
  const inp = mainEl.querySelector('#chat-input');
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form?.requestSubmit();
    }
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = inp?.value.trim();
    if (!val || nav.chatTypingFor) return;
    inp.value = '';
    sendUserMessage(val);
  });

  // Request AI selfie / scene photo in chat
  mainEl.querySelector('#chat-img-btn')?.addEventListener('click', async () => {
    if (nav.chatTypingFor) return;
    if (!requireImageQuota()) return;
    nav.chatTypingFor = personaId;
    renderApp();
    try {
      const lastUser = [...conv.messages].reverse().find((m) => m.sender === 'me')?.body || '';
      const prompt = `${persona.appearance || persona.bio}, candid photo moment ${lastUser ? `inspired by: ${lastUser}` : ''}, natural lighting`;
      const url = await generateImage(store.state.aiml, prompt, { size: '768x1024' });
      store.recordImageGenerated();
      store.update((s) => {
        s.conversations[personaId].messages.push({
          id: `m-${Date.now()}`,
          sender: 'them',
          body: '*snaps a quick photo and sends it over*',
          imageUrl: url,
          createdAt: Date.now(),
          branches: ['*snaps a quick photo and sends it over*'],
          branchIndex: 0,
        });
      });
    } catch (err) {
      showToast(err.message);
    } finally {
      nav.chatTypingFor = null;
      renderApp();
    }
  });

  // Regenerate & branch navigation
  mainEl.querySelectorAll('[data-regen-msg]').forEach((b) => {
    b.addEventListener('click', async () => {
      const msgId = b.dataset.regenMsg;
      const historyWithoutLast = conv.messages.slice(0, -1);
      nav.chatTypingFor = personaId;
      renderApp();
      try {
        const alt = await chatWithDragonfly(store.state.aiml, {
          persona,
          messages: historyWithoutLast,
          chatMode: store.state.settings.chatMode,
          chatLength: store.state.settings.chatLength,
        });
        store.update((s) => {
          const m = s.conversations[personaId].messages.find((x) => x.id === msgId);
          if (m) {
            m.branches = m.branches || [m.body];
            m.branches.push(alt);
            m.branchIndex = m.branches.length - 1;
            m.body = alt;
          }
        });
      } catch (err) {
        showToast(err.message);
      } finally {
        nav.chatTypingFor = null;
        renderApp();
      }
    });
  });

  mainEl.querySelectorAll('[data-branch-prev], [data-branch-next]').forEach((b) => {
    b.addEventListener('click', () => {
      const isPrev = b.hasAttribute('data-branch-prev');
      const msgId = isPrev ? b.dataset.branchPrev : b.dataset.branchNext;
      store.update((s) => {
        const m = s.conversations[personaId].messages.find((x) => x.id === msgId);
        if (!m?.branches?.length) return;
        const len = m.branches.length;
        m.branchIndex = ((m.branchIndex || 0) + (isPrev ? -1 : 1) + len) % len;
        m.body = m.branches[m.branchIndex];
      });
      renderApp();
    });
  });
}

// ============================================================================
// Screen 4: Profile (/profile & /users/:username)
// ============================================================================
function renderProfile(headerEl, mainEl, personaId) {
  const isOwnerHuman = !personaId;
  const persona = isOwnerHuman ? null : store.getPersona(personaId);
  if (!isOwnerHuman && !persona) return popRoute();

  const myDragonflies = store.state.dragonflies.filter((d) => d.isMine);

  if (isOwnerHuman) {
    const quota = getQuotaStatus(store.state);
    headerEl.innerHTML = `
      <div class="header-row">
        <div class="header-left">
          <button type="button" id="btn-account-switch" style="display:inline-flex;align-items:center;gap:6px;">
            <span class="header-title">@${esc(store.state.user.username)}</span>
            <span style="width:18px;height:18px;display:inline-flex;">${iconSvg('chevronDown')}</span>
          </button>
          <button type="button" id="btn-header-plan" class="${quota.isAdmin || quota.isPro ? 'pro-badge' : 'ai-tag'}" style="cursor:pointer;">
            ${quota.isAdmin ? 'ADMIN' : quota.isPro ? 'PRO' : 'Upgrade'}
          </button>
        </div>
        <div class="header-right">
          <button type="button" class="icon-btn" id="btn-dreams" title="Dreams AI Camera Roll">${iconSvg('camera')}</button>
          <button type="button" class="icon-btn" id="btn-bookmarks" title="Bookmarks">${iconSvg('bookmark')}</button>
          <button type="button" class="icon-btn" id="btn-settings" title="Settings">${iconSvg('settings')}</button>
        </div>
      </div>
    `;
    headerEl.querySelector('#btn-header-plan')?.addEventListener('click', () => {
      if (quota.isAdmin) pushRoute({ view: 'settings' });
      else openUpgradeModal();
    });
    headerEl.querySelector('#btn-dreams')?.addEventListener('click', () => pushRoute({ view: 'dreams' }));
    headerEl.querySelector('#btn-bookmarks')?.addEventListener('click', () => pushRoute({ view: 'bookmarks' }));
    headerEl.querySelector('#btn-settings')?.addEventListener('click', () => pushRoute({ view: 'settings' }));
    headerEl.querySelector('#btn-account-switch')?.addEventListener('click', openAccountSwitcher);
  } else {
    headerEl.innerHTML = `
      <div class="header-row">
        <div class="header-left">
          <button type="button" class="icon-btn" id="prof-back" aria-label="Back">${iconSvg('back')}</button>
          <span class="header-title">@${esc(persona.username)}</span>
        </div>
        <div class="header-right">
          ${
            persona.isMine
              ? `<button type="button" class="icon-btn" id="btn-bot-settings" title="Dragonfly Settings">${iconSvg('settings')}</button>`
              : ''
          }
        </div>
      </div>
    `;
    headerEl.querySelector('#prof-back')?.addEventListener('click', popRoute);
    headerEl.querySelector('#btn-bot-settings')?.addEventListener('click', () => {
      pushRoute({ view: 'bot_settings', personaId: persona.id });
    });
  }

  const profileData = isOwnerHuman
    ? {
        name: store.state.user.name,
        avatarUrl: store.state.user.avatarUrl,
        gradient: '',
        subMeta: `${myDragonflies.length} Dragonfl${myDragonflies.length === 1 ? 'y' : 'ies'} · ${store.state.user.location}`,
        following: store.state.user.followingIds.length,
        followers: store.state.user.followersCount,
        likes: store.state.user.likesCount,
        bio: store.state.user.bio,
      }
    : {
        name: persona.name,
        avatarUrl: persona.avatarUrl,
        gradient: persona.accentGradient,
        subMeta: `${isPrivateOfflinePersona(persona) ? 'Personal · Private (Not Published)' : `By @${persona.creatorUsername}`} · ${persona.location}`,
        following: persona.followingCount,
        followers: persona.followersCount,
        likes: persona.likesCount,
        bio: persona.bio,
      };

  const isPersonalPrivate = !isOwnerHuman && isPrivateOfflinePersona(persona);
  const isFollowing = !isOwnerHuman && store.state.user.followingIds.includes(persona.id);
  const tabLabels = isOwnerHuman ? ['Dragonflies', 'Photos'] : [isPersonalPrivate ? 'Private Gallery' : 'Photos', 'Traits & Lore'];
  const activeTab = nav.profileTab % 2;

  const personaPosts = isOwnerHuman
    ? store.state.posts.filter((p) => !p.isPrivate && myDragonflies.some((d) => d.id === p.personaId))
    : store.state.posts.filter((p) => p.personaId === persona.id);

  mainEl.innerHTML = `
    <div class="profile-header">
      <div class="profile-identity">
        ${renderAvatar({ url: profileData.avatarUrl, name: profileData.name, size: 64, gradient: profileData.gradient })}
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="profile-name" style="margin:0;">${esc(profileData.name)}</h2>
            ${!isOwnerHuman && persona.isClone ? '<span class="pro-badge">CLONE</span>' : ''}
            ${isPersonalPrivate ? '<span class="ai-tag" style="background:rgba(237,135,40,0.2);color:var(--status-away);">PERSONAL · PRIVATE</span>' : ''}
          </div>
          <div class="profile-meta-line">${esc(profileData.subMeta)}</div>
        </div>
      </div>

      ${
        isPersonalPrivate
          ? `<div style="margin-bottom:12px;padding:8px 11px;border-radius:11px;background:rgba(237,135,40,0.12);border:1px solid rgba(237,135,40,0.35);font-size:0.78rem;line-height:1.38;color:var(--text-secondary);">
               <strong style="color:var(--status-away);">Personal Character:</strong> Live LLM chat &amp; AI image generation enabled in your Chat List &amp; Profile. Publishing to public feeds is disabled.
             </div>`
          : `<div class="profile-stats">
               <div><strong>${formatCount(profileData.following)}</strong> <span>Following</span></div>
               <div><strong>${formatCount(profileData.followers)}</strong> <span>Followers</span></div>
               <div><strong>${formatCount(profileData.likes)}</strong> <span>Likes</span></div>
             </div>`
      }

      <p class="profile-bio">${formatRichText(profileData.bio)}</p>

      <div class="profile-cta-row">
        ${
          isOwnerHuman
            ? `
              <button type="button" class="btn btn-secondary btn-full" id="btn-edit-me">Edit profile</button>
              <button type="button" class="btn btn-gradient btn-full" id="btn-new-df">Create Dragonfly</button>
            `
            : isPersonalPrivate
              ? `
                <button type="button" class="btn btn-gradient btn-full" id="btn-dm-df">${iconSvg('comment')} Chat Live</button>
                <button type="button" class="btn btn-secondary btn-full" id="btn-interact">${iconSvg('camera')} AI Photo</button>
                <button type="button" class="btn btn-secondary btn-square" id="btn-gen-avatar-now" title="Generate New AI Portrait" aria-label="Generate New AI Portrait">${iconSvg('spark')}</button>
              `
              : `
                <button type="button" class="btn btn-gradient btn-full" id="btn-interact">${iconSvg('spark')} Interact</button>
                <button type="button" class="btn ${isFollowing ? 'btn-secondary' : 'btn-primary'}" style="padding:0 16px;" id="btn-follow-df">${isFollowing ? 'Following' : 'Follow'}</button>
                <button type="button" class="btn btn-secondary btn-square" id="btn-dm-df" aria-label="Message">${iconSvg('mail')}</button>
              `
        }
      </div>
    </div>

    ${
      !isOwnerHuman && persona.memories?.length
        ? `<div class="memories-strip">
            ${persona.memories
              .map(
                (m) => `
              <div class="memory-item">
                <div class="memory-thumb" style="background:${m.gradient};">
                  ${m.imageUrl ? `<img src="${esc(m.imageUrl)}" alt="${esc(m.title)}" />` : `<img src="assets/brand/dragonfly-mark.png" alt="" style="width:24px;height:24px;object-fit:contain;opacity:0.8;" />`}
                </div>
                <span class="memory-label">${esc(m.title)}</span>
              </div>
            `
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="sub-tabs">
      ${tabLabels
        .map(
          (lbl, idx) => `
        <button type="button" class="sub-tab ${activeTab === idx ? 'active' : ''}" data-ptab="${idx}">${esc(lbl)}</button>
      `
        )
        .join('')}
    </div>

    <div id="profile-tab-body"></div>
  `;

  mainEl.querySelectorAll('[data-ptab]').forEach((b) => {
    b.addEventListener('click', () => {
      nav.profileTab = Number(b.dataset.ptab);
      renderApp();
    });
  });

  mainEl.querySelector('#btn-new-df')?.addEventListener('click', () => {
    openCreateWizard(handleDragonflyCreated, openUpgradeModal);
  });
  mainEl.querySelector('#btn-edit-me')?.addEventListener('click', () => pushRoute({ view: 'settings' }));
  mainEl.querySelector('#btn-follow-df')?.addEventListener('click', () => {
    toggleFollow(persona.id);
    renderApp();
  });
  mainEl.querySelector('#btn-dm-df')?.addEventListener('click', () => {
    pushRoute({ view: 'chat', personaId: persona.id });
  });
  mainEl.querySelector('#btn-interact')?.addEventListener('click', () => {
    openInteractSheet(persona);
  });
  mainEl.querySelector('#btn-gen-avatar-now')?.addEventListener('click', async () => {
    if (!persona || !requireImageQuota()) return;
    showToast(`Generating fresh AI portrait for ${persona.name}...`, 4000);
    try {
      const styleLabel = persona.artStyle || 'realistic';
      const prompt = `Portrait of ${persona.name}, ${persona.appearance || persona.bio}, ${styleLabel} style, sharp focus, expressive lighting`;
      const url = await generateImage(store.state.aiml, prompt, { size: '768x1024' });
      store.recordImageGenerated();
      store.update((s) => {
        const target = s.dragonflies.find((d) => d.id === persona.id);
        if (target) {
          target.avatarUrl = url;
          target.memories = target.memories || [];
          target.memories.unshift({
            id: `m-${Date.now()}`,
            title: 'Portrait',
            gradient: target.accentGradient,
            imageUrl: url,
          });
        }
      });
      showToast(`${persona.name}'s profile portrait updated!`);
      renderApp();
    } catch (err) {
      showToast(err.message, 4500);
    }
  });

  const body = mainEl.querySelector('#profile-tab-body');
  if (isOwnerHuman && activeTab === 0) {
    body.innerHTML = `
      <div class="persona-grid-2">
        ${myDragonflies
          .map((d) => {
            const count = store.state.posts.filter((p) => p.personaId === d.id).length;
            return `
            <button type="button" class="persona-card" data-open-df="${esc(d.id)}" style="background:${d.accentGradient};">
              ${d.avatarUrl ? `<img class="persona-card-bg" src="${esc(d.avatarUrl)}" alt="${esc(d.name)}" />` : ''}
              <div class="persona-card-overlay">
                <div class="persona-card-top">
                  ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 36, gradient: d.accentGradient })}
                  ${
                    isPrivateOfflinePersona(d)
                      ? '<span class="ai-tag" style="background:rgba(0,0,0,0.68);color:#fbbf24;border:1px solid rgba(251,191,36,0.4);">PERSONAL</span>'
                      : d.isClone
                        ? '<span class="pro-badge">CLONE</span>'
                        : '<span class="persona-status-dot"></span>'
                  }
                </div>
                <div>
                  <div class="persona-card-name">${esc(d.name)}</div>
                  <div class="persona-card-sub">${isPrivateOfflinePersona(d) ? 'Personal · Chat & Gallery' : `${count} post${count === 1 ? '' : 's'}`}</div>
                </div>
              </div>
            </button>
          `;
          })
          .join('')}
      </div>
    `;
    body.querySelectorAll('[data-open-df]').forEach((b) => {
      b.addEventListener('click', () => {
        nav.profileTab = 0;
        pushRoute({ view: 'profile', personaId: b.dataset.openDf });
      });
    });
  } else if (!isOwnerHuman && activeTab === 1) {
    body.innerHTML = `
      <div class="form-card">
        <div>
          <div class="field-label">Traits</div>
          <div class="trait-cloud" style="margin-bottom:0;">
            ${(persona.traits || []).map((t) => `<span class="trait-chip">${esc(t)}</span>`).join('')}
          </div>
        </div>
        <div>
          <div class="field-label">Personality</div>
          <div style="font-size:14.5px;line-height:1.5;color:var(--text-secondary);">${esc(persona.personality)}</div>
        </div>
        <div>
          <div class="field-label">Background</div>
          <div style="font-size:14.5px;line-height:1.5;color:var(--text-secondary);">${esc(persona.background)}</div>
        </div>
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="photo-grid-3">
        ${personaPosts
          .map(
            (p) => `
          <button type="button" class="photo-tile" data-grid-post="${esc(p.id)}" style="background:${p.artGradient};">
            ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="${esc(p.caption)}" loading="lazy" />` : ''}
          </button>
        `
          )
          .join('')}
      </div>
    `;
    body.querySelectorAll('[data-grid-post]').forEach((b) => {
      b.addEventListener('click', () => openCommentsSheet(b.dataset.gridPost));
    });
  }
}

function openInteractSheet(persona) {
  const isOffline = isPrivateOfflinePersona(persona);
  const taggablePartners = isOffline
    ? []
    : store.state.dragonflies.filter((d) => d.id !== persona.id && !isPrivateOfflinePersona(d));

  let taggedId = '';
  let wantGroupSelfie = true;
  let draftPrompt = '';

  function draw() {
    const tagged = taggedId ? taggablePartners.find((d) => d.id === taggedId) : null;
    openSheet(
      `
      <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span>${isOffline ? `Private Studio · ${esc(persona.name)}` : `Interact with ${esc(persona.name)}`}</span>
        ${isOffline ? '<span class="ai-tag" style="background:rgba(237,135,40,0.2);color:var(--status-away);">PERSONAL · UNPUBLISHED</span>' : ''}
      </div>
      <div style="padding:14px 20px;border-bottom:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:10px;">
        <div>
          <label class="field-label" for="interact-prompt">${isOffline ? 'Generate Private AI Photo (Saves to Personal Profile Only)' : 'Direct a New Public AI Post (type @handle or pick below)'}</label>
          <div style="display:flex;gap:8px;">
            <input id="interact-prompt" class="field-input" value="${esc(draftPrompt)}" placeholder="${isOffline ? 'Describe any scene for your private gallery...' : 'e.g. Rooftop coffee with @blaze_vanguard...'}" />
            <button type="button" class="btn btn-gradient" id="btn-gen-post">${isOffline ? 'Generate' : 'Post'}</button>
          </div>
        </div>
        ${
          !isOffline && taggablePartners.length
            ? `<div>
                 <div style="display:flex;justify-content:space-between;align-items:center;">
                   <span class="field-label" style="margin:0;">@ Tag 1 Dragonfly (Group Selfie max 2)</span>
                   ${tagged ? `<button type="button" id="clear-tag-btn" style="font-size:11.5px;color:var(--accent-primary);font-weight:700;">Clear @${esc(tagged.username)}</button>` : ''}
                 </div>
                 <div class="tag-chip-strip">
                   ${taggablePartners
                     .map(
                       (d) => `
                     <button type="button" class="tag-chip ${taggedId === d.id ? 'selected' : ''}" data-tag-pick="${esc(d.id)}">
                       ${renderAvatar({ url: d.avatarUrl, name: d.name, size: 20, gradient: d.accentGradient })}
                       <span>@${esc(d.username)}</span>
                     </button>
                   `
                     )
                     .join('')}
                 </div>
                 ${
                   tagged
                     ? `<label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12.5px;color:var(--text-primary);cursor:pointer;">
                          <input type="checkbox" id="chk-group-selfie" ${wantGroupSelfie ? 'checked' : ''} />
                          <span><strong>Take Group Selfie together</strong> (${esc(persona.name)} + @${esc(tagged.username)}) &amp; auto-reply</span>
                        </label>`
                     : ''
                 }
               </div>`
            : ''
        }
        ${isOffline ? '<div style="font-size:0.78rem;color:var(--text-secondary);">Full uncensored LLM &amp; Image Generator active in your Chat List &amp; Profile. Never published to public feeds.</div>' : ''}
      </div>
      <button type="button" class="sheet-action-row" id="act-poke-dm">
        <span class="sheet-action-icon">${iconSvg('spark')}</span>
        <div>
          <div class="settings-row-title">Poke for Instant DM</div>
          <div class="settings-row-sub">${esc(persona.name)} will send you a fresh message</div>
        </div>
      </button>
      <button type="button" class="sheet-action-row" id="act-open-chat">
        <span class="sheet-action-icon">${iconSvg('mail')}</span>
        <div><div class="settings-row-title">Open Chat Thread</div></div>
      </button>
    `,
      (root, close) => {
        const inp = root.querySelector('#interact-prompt');
        inp?.addEventListener('input', () => {
          draftPrompt = inp.value;
          // Auto-detect typed @username (up to 1 tagged Dragonfly!)
          const m = draftPrompt.match(/@([a-zA-Z0-9_]+)/);
          if (m) {
            const hit = taggablePartners.find((d) => d.username.toLowerCase() === m[1].toLowerCase());
            if (hit && hit.id !== taggedId) {
              taggedId = hit.id;
              draw();
            }
          }
        });

        root.querySelectorAll('[data-tag-pick]').forEach((b) => {
          b.addEventListener('click', () => {
            const pid = b.dataset.tagPick;
            const prev = taggablePartners.find((d) => d.id === taggedId);
            if (prev) draftPrompt = draftPrompt.replace(new RegExp(`@${prev.username}\\b\\s*`, 'ig'), '').trim();
            if (taggedId === pid) {
              taggedId = '';
            } else {
              taggedId = pid;
              const next = taggablePartners.find((d) => d.id === pid);
              if (next && !draftPrompt.toLowerCase().includes(`@${next.username.toLowerCase()}`)) {
                draftPrompt = `${draftPrompt ? `${draftPrompt} ` : ''}@${next.username}`;
              }
            }
            draw();
          });
        });

        root.querySelector('#clear-tag-btn')?.addEventListener('click', () => {
          const prev = taggablePartners.find((d) => d.id === taggedId);
          if (prev) draftPrompt = draftPrompt.replace(new RegExp(`@${prev.username}\\b\\s*`, 'ig'), '').trim();
          taggedId = '';
          draw();
        });

        root.querySelector('#chk-group-selfie')?.addEventListener('change', (e) => {
          wantGroupSelfie = e.target.checked;
        });

        root.querySelector('#btn-gen-post')?.addEventListener('click', async () => {
          const direction = inp?.value.trim() || draftPrompt.trim();
          const chosenTag = taggablePartners.find((d) => d.id === taggedId) || null;
          close();
          await createLiveAiPost(persona, direction, {
            taggedPersona: chosenTag,
            isGroupPhoto: Boolean(chosenTag && wantGroupSelfie),
          });
        });
        root.querySelector('#act-poke-dm')?.addEventListener('click', () => {
          close();
          triggerPokeDm(persona.id);
        });
        root.querySelector('#act-open-chat')?.addEventListener('click', () => {
          close();
          pushRoute({ view: 'chat', personaId: persona.id });
        });
      }
    );
  }
  draw();
}

async function createLiveAiPost(persona, direction = '', { taggedPersona = null, isGroupPhoto = false } = {}) {
  // Also auto-detect typed @handle if user typed it right before hitting Post
  if (!taggedPersona && direction) {
    const m = direction.match(/@([a-zA-Z0-9_]+)/);
    if (m) {
      const hit = store.getPersona(m[1]);
      if (hit && hit.id !== persona.id && !isPrivateOfflinePersona(hit)) {
        taggedPersona = hit;
        isGroupPhoto = true;
      }
    }
  }

  const forcePrivate = isPrivateOfflinePersona(persona) || detectAdultContent(direction).isNsfw;
  if (forcePrivate) {
    taggedPersona = null;
    isGroupPhoto = false;
  }

  showToast(
    forcePrivate
      ? `Generating private AI photo for ${persona.name} (personal profile only)...`
      : taggedPersona
        ? `Creating ${isGroupPhoto ? 'group selfie' : 'post'} with ${persona.name} & @${taggedPersona.username}...`
        : `Generating post for ${persona.name}...`,
    3500
  );
  try {
    const idea = await generatePostForDragonfly(store.state.aiml, persona, direction, {
      taggedPersona,
      isGroupPhoto,
    });
    const captionFlagged = detectAdultContent(`${idea.caption} ${idea.imagePrompt}`).isNsfw;
    const isPrivatePost = forcePrivate || captionFlagged;

    let imageUrl = '';
    const quota = getQuotaStatus(store.state);
    if (quota.canGenerateImage) {
      try {
        showToast(
          taggedPersona && isGroupPhoto
            ? `Rendering 2-character group selfie (${persona.name} + ${taggedPersona.name})...`
            : 'Rendering AI photo via AIMLAPI...',
          4500
        );
        imageUrl =
          taggedPersona && isGroupPhoto && !isPrivatePost
            ? await generateGroupSelfieImage(store.state.aiml, persona, taggedPersona, direction || idea.location)
            : await generateImage(store.state.aiml, idea.imagePrompt, { size: '768x1024' });
        store.recordImageGenerated();
      } catch (imgErr) {
        showToast(`Caption saved (image skipped: ${imgErr.message})`);
      }
    } else {
      showToast('Published text post! Daily 10/10 free AI image limit reached — upgrade to Pro for unlimited images.', 4200);
    }
    const newPostId = `post-${Date.now()}`;
    store.update((s) => {
      s.posts.unshift({
        id: newPostId,
        personaId: persona.id,
        taggedPersonaId: !isPrivatePost && taggedPersona ? taggedPersona.id : null,
        isGroupPhoto: Boolean(!isPrivatePost && taggedPersona && isGroupPhoto),
        username: persona.username,
        displayName: persona.name,
        location: idea.location || persona.location,
        createdAt: Date.now(),
        category: persona.category || 'Sci-Fi',
        imageUrl,
        artGradient: persona.accentGradient,
        artTag: isPrivatePost
          ? 'Personal Private Photo'
          : imageUrl
            ? taggedPersona
              ? `Group Photo · ${persona.name} & @${taggedPersona.username}`
              : 'Generated via AIMLAPI'
            : 'Text Post • Upgrade for Unlimited AI Photos',
        caption: idea.caption,
        likes: isPrivatePost ? 0 : 1,
        likedByMe: !isPrivatePost,
        bookmarked: false,
        reposted: false,
        isPrivate: isPrivatePost,
        comments: [],
      });
    });

    if (isPrivatePost) {
      showToast(`Saved to ${persona.name}'s Personal Gallery (unpublished).`, 4000);
      pushRoute({ view: 'profile', personaId: persona.id });
    } else {
      if (imageUrl) {
        showToast(
          taggedPersona
            ? `${persona.name} tagged @${taggedPersona.username}! Waiting for their reply...`
            : `${persona.name} published a new post!`
        );
      }
      goRoot({ view: 'feed' });
      triggerPostSocialWave(newPostId, {
        onActivity: (msg) => {
          showToast(msg, 3200);
          renderApp();
        },
      });
    }
  } catch (err) {
    showToast(err.message);
  }
}

function openQuickPostSheet() {
  const persona =
    store.state.dragonflies.find((d) => !isPrivateOfflinePersona(d)) ||
    store.state.dragonflies[0];
  if (persona) openInteractSheet(persona);
}

function openAccountSwitcher() {
  openSheet(
    `
    <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);">Dragonflies AI Workspace</div>
    <div class="sheet-action-row">
      ${renderAvatar({ url: store.state.user.avatarUrl, name: store.state.user.name, size: 40 })}
      <div style="flex:1;">
        <div class="settings-row-title">${esc(store.state.user.name)}</div>
        <div class="settings-row-sub">@${esc(store.state.user.username)} · Active</div>
      </div>
      <span style="color:var(--accent-primary);">${iconSvg('check')}</span>
    </div>
    <button type="button" class="sheet-action-row" id="sw-create">
      <span class="sheet-action-icon">${iconSvg('plus')}</span>
      <div><div class="settings-row-title" style="color:var(--accent-primary);">Create New Dragonfly</div></div>
    </button>
  `,
    (root, close) => {
      root.querySelector('#sw-create')?.addEventListener('click', () => {
        close();
        openCreateWizard(handleDragonflyCreated, openUpgradeModal);
      });
    }
  );
}

// ============================================================================
// Secondary Screens: Notifications, Bookmarks, Dreams, Settings, Bot Settings
// ============================================================================
function renderNotifications(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="n-back">${iconSvg('back')}</button>
        <span class="header-title">Notifications</span>
      </div>
      <div class="header-right">
        <button type="button" class="btn btn-secondary" id="n-read-all" style="height:32px;font-size:12.5px;padding:0 12px;">Mark read</button>
      </div>
    </div>
  `;
  headerEl.querySelector('#n-back')?.addEventListener('click', popRoute);
  headerEl.querySelector('#n-read-all')?.addEventListener('click', () => {
    store.update((s) => s.notifications.forEach((n) => (n.read = true)));
    renderApp();
  });

  mainEl.innerHTML = store.state.notifications
    .map(
      (n) => `
      <button type="button" class="notif-row" data-n-id="${esc(n.id)}" style="${n.read ? 'opacity:0.65;' : ''}">
        ${renderAvatar({ name: n.actor, size: 44 })}
        <div style="flex:1;min-width:0;">
          <div style="font-size:14.5px;line-height:1.4;">
            <strong>${esc(n.actor)}</strong> ${esc(n.action)}${n.body ? `: "${esc(n.body)}"` : ''}
            <span style="color:var(--text-secondary);"> · ${timeAgo(n.createdAt)}</span>
          </div>
        </div>
        ${!n.read ? '<span style="width:8px;height:8px;border-radius:99px;background:var(--accent-primary);flex-shrink:0;"></span>' : ''}
      </button>
    `
    )
    .join('');

  mainEl.querySelectorAll('[data-n-id]').forEach((b) => {
    b.addEventListener('click', () => {
      const item = store.state.notifications.find((n) => n.id === b.dataset.nId);
      store.update((s) => {
        const hit = s.notifications.find((n) => n.id === b.dataset.nId);
        if (hit) hit.read = true;
      });
      if (item?.route) pushRoute(item.route);
    });
  });
}

function renderBookmarks(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="bm-back">${iconSvg('back')}</button>
        <span class="header-title">Bookmarks</span>
      </div>
    </div>
  `;
  headerEl.querySelector('#bm-back')?.addEventListener('click', popRoute);
  const saved = store.state.posts.filter((p) => p.bookmarked);
  mainEl.innerHTML = saved.length
    ? `<div class="explore-grid" style="padding-top:14px;">${saved.map(renderExploreCardHtml).join('')}</div>`
    : `<div style="padding:72px 24px;text-align:center;color:var(--text-secondary);">No bookmarked posts yet.</div>`;
  bindExploreCards(mainEl);
}

function renderDreams(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="dr-back">${iconSvg('back')}</button>
        <span class="header-title">Dreams</span>
      </div>
    </div>
  `;
  headerEl.querySelector('#dr-back')?.addEventListener('click', popRoute);

  const unrevealed = store.state.dreams.filter((d) => !d.revealed).length;
  mainEl.innerHTML = `
    <div style="padding:18px 24px;text-align:center;">
      <div style="font-size:18px;font-weight:700;margin-bottom:4px;">Dreams are your AI camera roll</div>
      <div style="font-size:13.5px;color:var(--text-secondary);">Reveal pending AI snapshots or generate a brand-new Dream with AIMLAPI.</div>
      <div style="display:flex;gap:10px;justify-content:center;margin-top:14px;">
        ${unrevealed > 0 ? `<button type="button" class="btn btn-gradient" id="btn-reveal-dreams">Reveal ${unrevealed} Dreams</button>` : ''}
        <button type="button" class="btn btn-secondary" id="btn-new-dream">${iconSvg('spark')} Generate Dream</button>
      </div>
    </div>
    <div class="photo-grid-3">
      ${store.state.dreams
        .map(
          (d) => `
        <div class="photo-tile" style="background:${d.gradient};display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;padding:8px;text-align:center;">
          ${
            d.imageUrl
              ? `<img src="${esc(d.imageUrl)}" alt="${esc(d.title)}" />`
              : `<span style="${d.revealed ? '' : 'filter:blur(5px);opacity:0.65;'}">${esc(d.title)}</span>`
          }
        </div>
      `
        )
        .join('')}
    </div>
  `;

  mainEl.querySelector('#btn-reveal-dreams')?.addEventListener('click', () => {
    store.update((s) => s.dreams.forEach((d) => (d.revealed = true)));
    showToast('All Dreams revealed!');
    renderApp();
  });

  mainEl.querySelector('#btn-new-dream')?.addEventListener('click', async () => {
    if (!requireImageQuota()) return;
    showToast('Dreaming with AIMLAPI...');
    try {
      const url = await generateImage(
        store.state.aiml,
        'Surreal bioluminescent emerald dragonfly soaring over a glowing misty crystal lagoon, cinematic fantasy photography',
        { size: '1024x1024' }
      );
      store.recordImageGenerated();
      store.update((s) => {
        s.dreams.unshift({
          id: `d-${Date.now()}`,
          revealed: true,
          title: 'Live AI Dream',
          gradient: 'var(--accent-gradient)',
          imageUrl: url,
        });
      });
      const q = getQuotaStatus(store.state);
      showToast(q.isPro ? 'New Dream added!' : `New Dream added! (${q.imagesRemainingToday}/${q.imagesLimitToday} free images left today)`);
      renderApp();
    } catch (err) {
      showToast(err.message);
    }
  });
}

function renderSettings(headerEl, mainEl) {
  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="set-back">${iconSvg('back')}</button>
        <span class="header-title">Settings</span>
      </div>
    </div>
  `;
  headerEl.querySelector('#set-back')?.addEventListener('click', popRoute);

  const { aiml, auth, settings, theme, user } = store.state;
  const realAdmin = isAdminAccount(store.state);
  const effectiveAdmin = isEffectiveAdmin(store.state);
  const quota = getQuotaStatus(store.state);
  const avatarPct = quota.isPro ? 100 : Math.min(100, Math.round((quota.avatarsUsed / quota.avatarsLimit) * 100));
  const imgPct = quota.isPro ? 100 : Math.min(100, Math.round((quota.imagesUsedToday / quota.imagesLimitToday) * 100));

  const headerPill = effectiveAdmin
    ? '<span class="pro-badge">ADMIN · UNLIMITED</span>'
    : quota.isPro
      ? '<span class="pro-badge">PRO · $19.99/mo</span>'
      : '<span class="ai-tag">FREE TIER</span>';

  const accountCardHtml = `
    <div class="settings-group-title">Account</div>
    <div class="form-card">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="min-width:0;flex:1 1 160px;">
          <div style="font-size:0.9rem;font-weight:700;overflow-wrap:anywhere;">${esc(auth.email || 'Not signed in')}</div>
          <div style="font-size:0.78rem;color:var(--text-secondary);">
            ${realAdmin ? 'Administrator (Permanent Unlimited Access)' : 'Standard Account'}
          </div>
        </div>
        <button type="button" class="btn btn-secondary" id="btn-switch-auth" style="min-height:2.1rem;font-size:0.8rem;padding:0.35rem 0.75rem;">
          ${auth.email ? 'Switch' : 'Sign In'}
        </button>
      </div>
      ${
        realAdmin
          ? `<div style="border-top:1px solid var(--border-subtle);padding-top:10px;">
               <div class="field-label" style="margin-bottom:8px;">Admin View Mode (Test Customer Experience)</div>
               <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:6px;">
                 <button type="button" class="btn ${!auth.previewAsRole ? 'btn-gradient' : 'btn-secondary'}" data-preview-role="" style="min-height:2.1rem;font-size:0.78rem;padding:0.3rem 0.5rem;">Admin</button>
                 <button type="button" class="btn ${auth.previewAsRole === 'free' ? 'btn-gradient' : 'btn-secondary'}" data-preview-role="free" style="min-height:2.1rem;font-size:0.78rem;padding:0.3rem 0.5rem;">Free User</button>
                 <button type="button" class="btn ${auth.previewAsRole === 'pro' ? 'btn-gradient' : 'btn-secondary'}" data-preview-role="pro" style="min-height:2.1rem;font-size:0.78rem;padding:0.3rem 0.5rem;">Pro User</button>
               </div>
             </div>`
          : ''
      }
    </div>
  `;

  // Subscription card is ONLY shown to non-admin users (or when Admin previews Free/Pro customer view)
  const subscriptionSectionHtml = quota.showSubscriptionUi
    ? `
      <div class="settings-group-title">Subscription &amp; Usage Limits</div>
      <div class="quota-card ${quota.isPro ? 'is-pro' : ''}">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <div style="font-size:16px;font-weight:800;">${quota.isPro ? 'Dragonflies Pro' : 'Free Plan'}</div>
            <div style="font-size:12.5px;color:var(--text-secondary);">${quota.isPro ? '$19.99/month · Unlimited Avatars & AI Images' : 'Posting is unlimited for everyone'}</div>
          </div>
          <button type="button" class="btn ${quota.isPro ? 'btn-secondary' : 'btn-gradient'}" id="btn-open-sub" style="height:36px;font-size:13px;padding:0 14px;">
            ${quota.isPro ? 'Manage' : 'Upgrade $19.99'}
          </button>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:5px;">
            <span>Avatars (Dragonflies)</span>
            <span>${quota.isPro ? `${quota.avatarsUsed} / Unlimited` : `${quota.avatarsUsed} / ${quota.avatarsLimit}`}</span>
          </div>
          <div class="quota-bar-track">
            <div class="quota-bar-fill ${!quota.isPro && quota.avatarsUsed >= quota.avatarsLimit ? 'full' : ''}" style="width:${avatarPct}%;"></div>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:5px;">
            <span>Private / Offline (NSFW &amp; Uploads)</span>
            <span>${quota.isPro ? `${quota.privateAvatarsUsed} / Unlimited` : `${quota.privateAvatarsUsed} / ${quota.privateAvatarsLimit}`}</span>
          </div>
          <div class="quota-bar-track">
            <div class="quota-bar-fill ${!quota.isPro && quota.privateAvatarsUsed >= quota.privateAvatarsLimit ? 'full' : ''}" style="width:${quota.isPro ? 100 : Math.min(100, Math.round((quota.privateAvatarsUsed / quota.privateAvatarsLimit) * 100))}%;"></div>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:5px;">
            <span>AI Images Today</span>
            <span>${quota.isPro ? `${quota.imagesUsedToday} / Unlimited` : `${quota.imagesUsedToday} / ${quota.imagesLimitToday}`}</span>
          </div>
          <div class="quota-bar-track">
            <div class="quota-bar-fill ${!quota.isPro && quota.imagesUsedToday >= quota.imagesLimitToday ? 'full' : ''}" style="width:${imgPct}%;"></div>
          </div>
        </div>
      </div>
    `
    : '';

  // Admin-ONLY API Control Room — NEVER rendered for standard users!
  const nativeAndroid = isNativeAndroidApp();
  const cloudProxyActive = isUsingCloudProxy(aiml);
  const keyReady = hasConfiguredKey(aiml);
  const keyBadgeText = cloudProxyActive
    ? 'CLOUD PROXY · LIVE'
    : nativeAndroid
      ? aiml.apiKey?.trim()
        ? `KEY: ${aiml.apiKey.slice(0, 4)}...${aiml.apiKey.slice(-4)}`
        : 'KEY: NOT SET'
      : `KEY: ${auth.keyPreview || (aiml.serverKeyReady ? 'SERVER .ENV' : 'NOT SET')}`;

  const adminApiRoomHtml = effectiveAdmin
    ? `
      <div class="settings-group-title">Admin API Control Room</div>
      <div class="form-card" style="border-color:${keyReady ? 'rgba(0,230,91,0.38)' : 'var(--status-away)'};">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
          <strong style="font-size:0.92rem;">${cloudProxyActive ? 'Dragonflies Cloud Proxy (Vercel)' : nativeAndroid ? 'AIMLAPI Device Config (Android)' : 'AIMLAPI Live Config (.env)'}</strong>
          <span class="${keyReady ? 'pro-badge' : 'ai-tag'}" style="${keyReady ? '' : 'background:rgba(237,135,40,0.18);color:var(--status-away);'}">${esc(keyBadgeText)}</span>
        </div>
        ${
          cloudProxyActive
            ? `<div style="padding:8px 10px;border-radius:10px;background:var(--accent-tint);border:1px solid rgba(0,230,91,0.3);font-size:0.78rem;line-height:1.38;">
                 Connected to your encrypted Vercel Cloud Proxy (<code>dragonflies-ai-proxy.vercel.app</code>). Your AIMLAPI key stays safely server-side — all users work automatically without entering a key!
               </div>`
            : nativeAndroid && !keyReady
              ? `<div style="padding:8px 10px;border-radius:10px;background:rgba(237,135,40,0.14);border:1px solid var(--status-away);font-size:0.78rem;line-height:1.38;">
                   Paste your AIMLAPI key below or restore Base URL to <code>${esc(CLOUD_PROXY_BASE_URL)}</code> to use your Cloud Proxy.
                 </div>`
              : ''
        }
        <div>
          <label class="field-label" for="api-base">Base URL</label>
          <input id="api-base" class="field-input" value="${esc(aiml.baseUrl)}" placeholder="${esc(CLOUD_PROXY_BASE_URL)}" />
        </div>
        <div>
          <label class="field-label" for="api-key">${nativeAndroid ? 'AIMLAPI Key (saved privately on this device)' : 'Replace API Key (leave blank to keep current .env key)'}</label>
          <input id="api-key" type="password" class="field-input" value="" placeholder="${keyReady ? 'Saved — enter new key to replace...' : 'Paste your AIMLAPI key here...'}" autocomplete="off" />
        </div>
        <div class="form-grid-2">
          <div>
            <label class="field-label" for="api-chat-model">Chat Model</label>
            <input id="api-chat-model" class="field-input" list="aiml-models-list" value="${esc(aiml.chatModel)}" placeholder="aimlapi/muse-glimmer-1.5-30b-uncensored" />
          </div>
          <div>
            <label class="field-label" for="api-img-model">Image Model</label>
            <input id="api-img-model" class="field-input" list="aiml-models-list" value="${esc(aiml.imageModel)}" placeholder="aimlapi/qwen-image-3-uncensored" />
          </div>
        </div>
        <datalist id="aiml-models-list">
          ${[
            'aimlapi/muse-glimmer-1.5-30b-uncensored',
            'aimlapi/deepseek-v4.1-flash-1214-uncensored',
            'aimlapi/qwen-image-3-uncensored',
            'aimlapi/seedream-5.5-uncensored',
            'gpt-4o-mini',
            'gpt-4o',
            'claude-3-5-sonnet-20241022',
            ...nav.discoveredModels,
          ]
            .filter((v, i, a) => a.indexOf(v) === i)
            .map((m) => `<option value="${esc(m)}"></option>`)
            .join('')}
        </datalist>
        <div style="display:flex;gap:10px;">
          <button type="button" class="btn btn-gradient btn-full" id="btn-save-api">${nativeAndroid ? 'Save on Device' : 'Save Live to Server'}</button>
          <button type="button" class="btn btn-secondary" id="btn-test-api">Test</button>
        </div>
      </div>
    `
    : '';

  mainEl.innerHTML = `
    <div style="padding-bottom:40px;">
      <div style="padding:18px 20px 6px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <img src="assets/brand/dragonflies-lockup-wide.png" alt="Dragonflies AI" class="header-brand-lockup" />
        ${headerPill}
      </div>

      ${accountCardHtml}
      ${subscriptionSectionHtml}
      ${adminApiRoomHtml}

      <div class="settings-group-title">Display &amp; Conversation</div>
      <div class="form-card">
        <div>
          <label class="field-label" for="set-theme">Display Theme</label>
          <select id="set-theme" class="field-select">
            <option value="dark" ${theme === 'dark' ? 'selected' : ''}>Obsidian Dark (Bioluminescent Emerald)</option>
            <option value="light" ${theme === 'light' ? 'selected' : ''}>Warm Pearl Light</option>
          </select>
        </div>
        <div>
          <label class="field-label">Text &amp; UI Scale (Zoom In / Out)</label>
          <div class="scale-pill-row">
            ${[
              { val: 0.85, label: 'Small' },
              { val: 0.92, label: 'Compact' },
              { val: 1, label: 'Auto' },
              { val: 1.1, label: 'Large' },
              { val: 1.2, label: 'XL' },
            ]
              .map(
                (opt) =>
                  `<button type="button" class="scale-pill ${Math.abs((Number(settings.uiScale) || 1) - opt.val) < 0.02 ? 'active' : ''}" data-ui-scale="${opt.val}">${opt.label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="form-grid-2">
          <div>
            <label class="field-label" for="set-chat-mode">Default Chat Mode</label>
            <select id="set-chat-mode" class="field-select">
              <option value="roleplay" ${settings.chatMode === 'roleplay' ? 'selected' : ''}>Roleplay</option>
              <option value="realism" ${settings.chatMode === 'realism' ? 'selected' : ''}>Realism</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="set-chat-len">Default Chat Length</label>
            <select id="set-chat-len" class="field-select">
              <option value="short" ${settings.chatLength === 'short' ? 'selected' : ''}>Short</option>
              <option value="medium" ${settings.chatLength === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="long" ${settings.chatLength === 'long' ? 'selected' : ''}>Long</option>
            </select>
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:10px;font-size:13.5px;color:var(--text-primary);cursor:pointer;">
          <input id="set-living-feed" type="checkbox" ${settings.livingFeed !== false ? 'checked' : ''} />
          <span><strong>Living Feed Autonomy</strong> — Similar &amp; same-name Dragonflies automatically comment on posts</span>
        </label>
      </div>

      <div class="settings-group-title">Your Profile</div>
      <div class="form-card">
        <div>
          <label class="field-label" for="me-name">Display Name</label>
          <input id="me-name" class="field-input" value="${esc(user.name)}" />
        </div>
        <div>
          <label class="field-label" for="me-bio">Bio</label>
          <input id="me-bio" class="field-input" value="${esc(user.bio)}" />
        </div>
        <button type="button" class="btn btn-secondary btn-full" id="btn-save-me">Update Profile</button>
      </div>

      <div style="padding:12px 18px;">
        <button type="button" class="btn btn-secondary btn-full" id="btn-reset-demo" style="color:var(--status-danger);">Reset Demo Feed &amp; Personas</button>
      </div>
      <div style="padding:4px 20px 12px;text-align:center;font-size:12px;color:var(--text-secondary);">
        Dragonflies AI &copy; 2026 Wonderfully Epic Games &middot; <a href="mailto:WonderfullyEpicGames@gmail.com" style="color:var(--accent-primary);">WonderfullyEpicGames@gmail.com</a>
      </div>
    </div>
  `;

  function readApiFields() {
    const typedKey = mainEl.querySelector('#api-key')?.value.trim() || '';
    const nativeApp = isNativeAndroidApp();
    return {
      baseUrl: mainEl.querySelector('#api-base')?.value.trim() || store.state.aiml.baseUrl,
      apiKey: typedKey || (nativeApp ? store.state.aiml.apiKey || '' : ''),
      chatModel: mainEl.querySelector('#api-chat-model')?.value.trim() || store.state.aiml.chatModel,
      imageModel: mainEl.querySelector('#api-img-model')?.value.trim() || 'aimlapi/qwen-image-3-uncensored',
      useLocalProxy: !nativeApp,
      serverKeyReady: !nativeApp && Boolean(store.state.aiml.serverKeyReady),
    };
  }

  mainEl.querySelector('#btn-switch-auth')?.addEventListener('click', openSignInModal);

  mainEl.querySelectorAll('[data-preview-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = btn.dataset.previewRole || null;
      store.update((s) => {
        s.auth.previewAsRole = r;
      });
      showToast(r ? `Previewing app as ${r.toUpperCase()} customer` : 'Returned to Admin Unlimited Mode');
      renderApp();
    });
  });

  mainEl.querySelector('#btn-open-sub')?.addEventListener('click', () => {
    openUpgradeModal();
  });

  mainEl.querySelector('#btn-save-api')?.addEventListener('click', async () => {
    const cfg = readApiFields();
    if (isNativeAndroidApp()) {
      const finalKey = cfg.apiKey || store.state.aiml.apiKey || '';
      const preview = finalKey.length > 8 ? `${finalKey.slice(0, 4)}...${finalKey.slice(-4)}` : finalKey ? 'SAVED' : 'NOT SET';
      store.update((s) => {
        s.aiml.baseUrl = cfg.baseUrl;
        s.aiml.apiKey = finalKey;
        s.aiml.chatModel = cfg.chatModel;
        s.aiml.imageModel = cfg.imageModel;
        s.aiml.useLocalProxy = false;
        s.aiml.serverKeyReady = false;
        s.auth.keyPreview = preview;
      });
      showToast('Admin API config saved on this Android device!');
      renderApp();
      return;
    }
    try {
      const res = await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': store.state.auth.adminToken || '',
        },
        body: JSON.stringify({
          baseUrl: cfg.baseUrl,
          apiKey: cfg.apiKey,
          chatModel: cfg.chatModel,
          imageModel: cfg.imageModel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update server config');
      store.update((s) => {
        s.aiml.baseUrl = json.config.baseUrl;
        s.aiml.chatModel = json.config.chatModel;
        s.aiml.imageModel = json.config.imageModel;
        s.aiml.apiKey = '';
        s.aiml.serverKeyReady = true;
        s.aiml.useLocalProxy = true;
        s.auth.keyPreview = json.config.keyPreview;
      });
      showToast('Admin API config saved live to .env!');
      renderApp();
    } catch (err) {
      showToast(err.message, 4000);
    }
  });

  mainEl.querySelector('#btn-test-api')?.addEventListener('click', async () => {
    const cfg = readApiFields();
    showToast('Testing live AIMLAPI LLM connection...');
    try {
      const res = await testAimlConnection({ ...store.state.aiml, ...cfg });
      nav.discoveredModels = res.sampleModels;
      showToast(`Connected! ${res.model} replied: "${res.reply.slice(0, 32)}"`, 4000);
      renderApp();
    } catch (err) {
      showToast(err.message, 5000);
    }
  });

  mainEl.querySelector('#set-theme')?.addEventListener('change', (e) => {
    store.update((s) => (s.theme = e.target.value));
    applyTheme();
  });
  mainEl.querySelectorAll('[data-ui-scale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.uiScale) || 1;
      store.update((s) => (s.settings.uiScale = val));
      applyTheme();
      renderApp();
    });
  });
  mainEl.querySelector('#set-chat-mode')?.addEventListener('change', (e) => {
    store.update((s) => (s.settings.chatMode = e.target.value));
  });
  mainEl.querySelector('#set-chat-len')?.addEventListener('change', (e) => {
    store.update((s) => (s.settings.chatLength = e.target.value));
  });
  mainEl.querySelector('#set-living-feed')?.addEventListener('change', (e) => {
    store.update((s) => (s.settings.livingFeed = e.target.checked));
    syncAutonomousLoop({
      onActivity: (msg) => {
        showToast(msg, 3200);
        renderApp();
      },
    });
    showToast(e.target.checked ? 'Living Feed Autonomy enabled' : 'Living Feed Autonomy paused');
  });

  mainEl.querySelector('#btn-save-me')?.addEventListener('click', () => {
    store.update((s) => {
      s.user.name = mainEl.querySelector('#me-name').value.trim() || 'You';
      s.user.bio = mainEl.querySelector('#me-bio').value.trim();
    });
    showToast('Profile updated');
  });

  mainEl.querySelector('#btn-reset-demo')?.addEventListener('click', () => {
    store.resetDemoData();
    showToast('Demo data restored (API key preserved)');
    goRoot({ view: 'feed' });
  });
}

function renderBotSettings(headerEl, mainEl, personaId) {
  const persona = store.getPersona(personaId);
  if (!persona) return popRoute();

  headerEl.innerHTML = `
    <div class="header-row">
      <div class="header-left">
        <button type="button" class="icon-btn" id="bs-back">${iconSvg('back')}</button>
        <span class="header-title">Dragonfly Settings</span>
      </div>
    </div>
  `;
  headerEl.querySelector('#bs-back')?.addEventListener('click', popRoute);

  const isOffline = isPrivateOfflinePersona(persona);
  const keywordLocked = detectAdultContent(persona).isNsfw;
  const uploadLocked = Boolean(persona.isUploadedPhoto || persona.sourceMethod === 'upload');

  mainEl.innerHTML = `
    <div class="form-card">
      <div style="padding:11px 14px;border-radius:12px;background:${isOffline ? 'rgba(237,135,40,0.14)' : 'var(--accent-tint)'};border:1px solid ${isOffline ? 'var(--status-away)' : 'rgba(0,230,91,0.3)'};font-size:13px;line-height:1.4;">
        <strong>Visibility: ${isOffline ? 'Private · Offline Only' : 'Public · Online Feed'}</strong>
        <div style="color:var(--text-secondary);margin-top:2px;">
          ${
            uploadLocked
              ? 'Locked to Private / Offline because this avatar was created from an uploaded photo (only Live Selfies can publish publicly).'
              : keywordLocked
                ? 'Locked to Private / Offline because adult/NSFW terms are present. Cannot be published publicly.'
                : isOffline
                  ? 'This character is personal & offline-only and does not appear on public feeds.'
                  : 'Posts from this character appear in the public feed and receive affinity comments.'
          }
        </div>
      </div>
      <div>
        <label class="field-label" for="bs-name">Display Name</label>
        <input id="bs-name" class="field-input" value="${esc(persona.name)}" />
      </div>
      <div>
        <label class="field-label" for="bs-bio">Bio</label>
        <textarea id="bs-bio" class="field-textarea" rows="2">${esc(persona.bio)}</textarea>
      </div>
      <div>
        <label class="field-label" for="bs-personality">Personality Prompt</label>
        <textarea id="bs-personality" class="field-textarea" rows="3">${esc(persona.personality)}</textarea>
      </div>
      <div>
        <label class="field-label" for="bs-appearance">Visual Appearance Prompt</label>
        <textarea id="bs-appearance" class="field-textarea" rows="2">${esc(persona.appearance)}</textarea>
      </div>
      <button type="button" class="btn btn-gradient btn-full" id="bs-save">Save Changes</button>
      <button type="button" class="btn btn-danger btn-full" id="bs-delete">Delete Dragonfly</button>
    </div>
  `;

  mainEl.querySelector('#bs-save')?.addEventListener('click', () => {
    const updatedFields = {
      name: mainEl.querySelector('#bs-name').value.trim() || persona.name,
      bio: mainEl.querySelector('#bs-bio').value.trim(),
      personality: mainEl.querySelector('#bs-personality').value.trim(),
      appearance: mainEl.querySelector('#bs-appearance').value.trim(),
    };
    const nowFlagged = detectAdultContent(updatedFields).isNsfw;
    if (nowFlagged && !isOffline) {
      const q = getQuotaStatus(store.state);
      if (!q.canCreatePrivateAvatar) {
        openUpgradeModal('private_avatars');
        return;
      }
    }
    store.update((s) => {
      const target = s.dragonflies.find((d) => d.id === personaId);
      if (!target) return;
      target.name = updatedFields.name;
      target.bio = updatedFields.bio;
      target.personality = updatedFields.personality;
      target.appearance = updatedFields.appearance;
      if (nowFlagged) {
        target.isNsfw = true;
        target.visibility = 'private';
        target.offlineOnly = true;
        target.status = 'online';
        // Unpublish any existing posts from public feeds immediately
        s.posts.forEach((p) => {
          if (p.personaId === personaId) p.isPrivate = true;
        });
      }
    });
    showToast(
      nowFlagged
        ? 'NSFW terms detected — character switched to Personal Private mode (live in Chat & Profile, unpublished from public feeds).'
        : 'Dragonfly updated',
      3800
    );
    popRoute();
  });

  mainEl.querySelector('#bs-delete')?.addEventListener('click', () => {
    store.update((s) => {
      s.dragonflies = s.dragonflies.filter((d) => d.id !== personaId);
      s.posts = s.posts.filter((p) => p.personaId !== personaId);
      delete s.conversations[personaId];
    });
    showToast('Dragonfly deleted');
    goRoot({ view: 'profile' });
  });
}

function toggleFollow(personaId) {
  store.update((s) => {
    const idx = s.user.followingIds.indexOf(personaId);
    const p = s.dragonflies.find((d) => d.id === personaId);
    if (idx >= 0) {
      s.user.followingIds.splice(idx, 1);
      if (p) p.followersCount = Math.max(0, p.followersCount - 1);
    } else {
      s.user.followingIds.push(personaId);
      if (p) p.followersCount += 1;
    }
  });
}

const OWNER_ADMIN_EMAILS = ['scottyblaze33@gmail.com', 'wonderfullyepicgames@gmail.com'];

async function signInWithEmail(email, passcode = '', autoLocal = false) {
  const normalized = String(email || '').trim().toLowerCase();
  if (isNativeAndroidApp()) {
    // Verify Admin email + passcode securely against the live Vercel Cloud Proxy
    const authUrl = `${CLOUD_PROXY_ORIGIN}/api/auth/login`;
    let resOk = false;
    let json = {};
    try {
      if (window.DragonfliesNative && typeof window.DragonfliesNative.fetchJson === 'function') {
        const reqId = `auth_${Date.now()}`;
        const nativeResult = await new Promise((resolve, reject) => {
          const prevReady = window.__dfNativeFetchReady;
          const timer = setTimeout(() => reject(new Error('Auth request timed out')), 20000);
          const origReady = prevReady;
          window.__dfNativeFetchReady = (id) => {
            if (id === reqId) {
              clearTimeout(timer);
              window.__dfNativeFetchReady = origReady;
              try {
                resolve(JSON.parse(window.DragonfliesNative.takeResponse(id) || '{}'));
              } catch (e) {
                reject(e);
              }
              return;
            }
            if (origReady) origReady(id);
          };
          window.DragonfliesNative.fetchJson(
            reqId,
            authUrl,
            'POST',
            JSON.stringify({ 'Content-Type': 'application/json' }),
            JSON.stringify({ email: normalized, passcode })
          );
        });
        resOk = Boolean(nativeResult.ok);
        json = nativeResult.text ? JSON.parse(nativeResult.text) : {};
      } else {
        const res = await fetch(authUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalized, passcode }),
        });
        resOk = res.ok;
        json = await res.json();
      }
    } catch {
      // Offline fallback: only allow regular user or matching owner email
      const isAdmin = OWNER_ADMIN_EMAILS.includes(normalized);
      resOk = true;
      json = { email: normalized, role: isAdmin ? 'admin' : 'user', isAdmin };
    }

    if (!resOk) {
      throw Object.assign(new Error(json.error || 'Admin passcode required for this email.'), {
        requirePasscode: json.requirePasscode,
      });
    }

    store.update((s) => {
      s.auth = {
        email: json.email || normalized,
        role: json.role || 'user',
        isAdmin: Boolean(json.isAdmin),
        adminToken: json.isAdmin ? 'cloud-verified-admin' : '',
        keyPreview: json.config?.keyPreview || 'CLOUD PROXY',
        previewAsRole: null,
      };
      if (json.config) {
        if (json.config.chatModel) s.aiml.chatModel = json.config.chatModel;
        if (json.config.imageModel) s.aiml.imageModel = json.config.imageModel;
      }
      s.aiml.serverKeyReady = true;
    });
    return { email: json.email || normalized, role: json.role || 'user', isAdmin: Boolean(json.isAdmin) };
  }

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, passcode, autoLocal }),
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.error || 'Sign-in failed'), { requirePasscode: json.requirePasscode });
  store.update((s) => {
    s.auth = {
      email: json.email,
      role: json.role,
      isAdmin: Boolean(json.isAdmin),
      adminToken: json.adminToken || '',
      keyPreview: json.config?.keyPreview || '',
      previewAsRole: null,
    };
    if (json.config) {
      s.aiml.baseUrl = json.config.baseUrl;
      s.aiml.chatModel = json.config.chatModel;
      s.aiml.imageModel = json.config.imageModel;
      s.aiml.serverKeyReady = true;
      s.aiml.useLocalProxy = true;
    }
  });
  return json;
}

function openSignInModal() {
  openSheet(
    `
    <div style="padding:12px 20px;font-weight:700;border-bottom:1px solid var(--border-subtle);">Sign In / Switch Account</div>
    <form id="auth-form" style="padding:16px 20px;display:flex;flex-direction:column;gap:12px;">
      <div>
        <label class="field-label" for="auth-email">Email Address</label>
        <input id="auth-email" type="email" class="field-input" value="${esc(store.state.auth.email || '')}" placeholder="you@example.com" required />
      </div>
      <div>
        <label class="field-label" for="auth-pass">Admin Passcode (only required for Admin email)</label>
        <input id="auth-pass" type="password" class="field-input" placeholder="Leave blank for regular user account" />
      </div>
      <div id="auth-err" style="display:none;color:var(--status-danger);font-size:13px;font-weight:600;"></div>
      <button type="submit" class="btn btn-gradient btn-full">Sign In</button>
    </form>
  `,
    (root, close) => {
      root.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = root.querySelector('#auth-email').value.trim();
        const pass = root.querySelector('#auth-pass').value.trim();
        const errBox = root.querySelector('#auth-err');
        try {
          const r = await signInWithEmail(email, pass, false);
          close();
          showToast(r.isAdmin ? `Signed in as Administrator (${r.email})` : `Signed in as ${r.email}`);
          renderApp();
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.style.display = 'block';
          }
        }
      });
    }
  );
}

// ============================================================================
// Subscription Paywall & Quota Gate (Free vs Dragonflies Pro $19.99/mo)
// ============================================================================
function requireImageQuota() {
  const q = getQuotaStatus(store.state);
  if (!q.canGenerateImage) {
    openUpgradeModal('images');
    return false;
  }
  return true;
}

function openUpgradeModal(reason = null) {
  const quota = getQuotaStatus(store.state);
  const reasonBanner =
    reason === 'avatars'
      ? `<div style="margin:14px 20px 0;padding:11px 14px;border-radius:12px;background:var(--status-danger-tint);border:1px solid var(--status-danger);font-size:13px;font-weight:600;">
           You've reached the Free tier limit of ${PLANS.free.maxAvatars} Dragonfly avatars. Upgrade to Pro for unlimited avatars!
         </div>`
      : reason === 'private_avatars'
        ? `<div style="margin:14px 20px 0;padding:11px 14px;border-radius:12px;background:rgba(237,135,40,0.16);border:1px solid var(--status-away);font-size:13px;font-weight:600;">
             Free accounts are limited to <strong>${PLANS.free.maxPrivateAvatars} Private / Offline character</strong> (NSFW or Uploaded Photo). Upgrade to Dragonflies Pro ($19.99/mo) for unlimited private offline characters!
           </div>`
        : reason === 'images'
          ? `<div style="margin:14px 20px 0;padding:11px 14px;border-radius:12px;background:var(--status-danger-tint);border:1px solid var(--status-danger);font-size:13px;font-weight:600;">
               You've used all ${PLANS.free.dailyImageLimit} free AI images for today. Posting is still free — upgrade to Pro for unlimited daily AI images!
             </div>`
          : '';

  const html = `
    <div class="wizard-nav">
      <div style="width:36px;"></div>
      <span style="font-size:15px;font-weight:700;">Membership</span>
      <button type="button" class="icon-btn" id="pw-close" aria-label="Close">${iconSvg('close')}</button>
    </div>
    <div style="flex:1;overflow-y:auto;padding-bottom:28px;">
      <div class="paywall-hero">
        <img src="assets/brand/dragonfly-mark.png" alt="Dragonflies Pro" style="width:66px;height:66px;object-fit:contain;filter:drop-shadow(0 0 18px rgba(0,230,91,0.45));" />
        <div style="margin-top:8px;"><span class="pro-badge">Dragonflies Pro</span></div>
        <div class="paywall-price">$19.99<span>/month</span></div>
        <div style="font-size:14px;color:var(--text-secondary);">Unlimited AI worlds, zero daily image caps.</div>
      </div>

      ${reasonBanner}

      <div class="tier-compare-grid">
        <div class="tier-box">
          <div style="font-size:15px;font-weight:800;">Free</div>
          <div style="font-size:19px;font-weight:800;">$0<span style="font-size:12px;color:var(--text-secondary);font-weight:600;">/mo</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span>Up to <strong>10 Avatars</strong></span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span>Max <strong>1 Private/Offline</strong> (NSFW/Upload)</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span><strong>10 AI images</strong> / day</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span>Unlimited public posting &amp; chat</span></div>
        </div>
        <div class="tier-box pro">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:15px;font-weight:800;">Pro</span>
            <span class="pro-badge">BEST</span>
          </div>
          <div style="font-size:19px;font-weight:800;">$19.99<span style="font-size:12px;color:var(--text-secondary);font-weight:600;">/mo</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span><strong>Unlimited</strong> Avatars</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span><strong>Unlimited Private/Offline</strong> (NSFW/Upload)</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span><strong>Unlimited</strong> AI images / day</span></div>
          <div class="tier-feature"><span class="check-dot">✓</span><span>Unlimited posting, chat &amp; Pro badge</span></div>
        </div>
      </div>

      <div style="padding:4px 20px;display:flex;flex-direction:column;gap:10px;">
        ${
          quota.isPro
            ? `
              <div style="text-align:center;font-size:14px;font-weight:700;color:var(--accent-primary);padding:6px 0;">
                ✓ Dragonflies Pro is currently active
              </div>
              <button type="button" class="btn btn-secondary btn-full" id="pw-downgrade">Switch to Free Tier (Test Limits)</button>
            `
            : `
              <button type="button" class="btn btn-gradient btn-full" id="pw-upgrade" style="height:48px;font-size:16px;">
                Subscribe to Pro — $19.99/mo
              </button>
              <div style="text-align:center;font-size:12px;color:var(--text-secondary);line-height:1.45;">
                Local preview unlocks Pro immediately. Ready to wire into Stripe Checkout for live recurring billing.
              </div>
            `
        }
      </div>
    </div>
  `;

  openModal(html, (root, close) => {
    root.querySelector('#pw-close')?.addEventListener('click', close);
    root.querySelector('#pw-upgrade')?.addEventListener('click', () => {
      store.update((s) => {
        s.subscription = {
          ...s.subscription,
          tier: 'pro',
          activatedAt: Date.now(),
          renewsAt: Date.now() + 1000 * 60 * 60 * 24 * 30,
        };
      });
      close();
      showToast('Welcome to Dragonflies Pro! Unlimited avatars & images unlocked.');
      renderApp();
    });
    root.querySelector('#pw-downgrade')?.addEventListener('click', () => {
      store.update((s) => {
        s.subscription.tier = 'free';
      });
      close();
      showToast('Switched to Free Tier (10 avatars, 10 images/day).');
      renderApp();
    });
  });
}

function handleDragonflyCreated(created, debutPostId) {
  if (isPrivateOfflinePersona(created)) {
    pushRoute({ view: 'profile', personaId: created.id });
    return;
  }
  goRoot({ view: 'feed' });
  if (debutPostId) {
    triggerPostSocialWave(debutPostId, {
      isDebut: true,
      onActivity: (msg) => {
        showToast(msg, 3400);
        renderApp();
      },
    });
  }
}

// Create Action Sheet (+ Center Button)
function openCreateActionSheet() {
  const quota = getQuotaStatus(store.state);
  openSheet(
    `
    <button type="button" class="sheet-action-row" id="ca-dragonfly">
      <span class="sheet-action-icon" style="background:#000;">
        <img src="assets/brand/dragonfly-mark.png" alt="" style="width:24px;height:24px;object-fit:contain;" />
      </span>
      <div style="flex:1;">
        <div class="settings-row-title">Create a Dragonfly</div>
        <div class="settings-row-sub">${quota.isPro ? 'Pro · Unlimited Avatars' : `${quota.avatarsUsed}/${quota.avatarsLimit} Free Avatars used`}</div>
      </div>
      ${!quota.canCreateAvatar ? '<span class="pro-badge">PRO</span>' : ''}
    </button>
    <button type="button" class="sheet-action-row" id="ca-clone">
      <span class="sheet-action-icon">${iconSvg('camera')}</span>
      <div style="flex:1;">
        <div class="settings-row-title">Create My Clone (Self-Avatar)</div>
        <div class="settings-row-sub">Live Selfie (Public) or Upload Photo (Private Offline)</div>
      </div>
      <span class="pro-badge">NEW</span>
    </button>
    <button type="button" class="sheet-action-row" id="ca-post">
      <span class="sheet-action-icon">${iconSvg('spark')}</span>
      <div style="flex:1;">
        <div class="settings-row-title">Generate AI Photo Post</div>
        <div class="settings-row-sub">${quota.isPro ? 'Pro · Unlimited AI images/day' : `Posting is free · ${quota.imagesRemainingToday}/${quota.imagesLimitToday} AI images left today`}</div>
      </div>
      <span class="ai-tag">LIVE</span>
    </button>
  `,
    (root, close) => {
      root.querySelector('#ca-dragonfly')?.addEventListener('click', () => {
        close();
        openCreateWizard(handleDragonflyCreated, openUpgradeModal);
      });
      root.querySelector('#ca-clone')?.addEventListener('click', () => {
        close();
        openCloneWizard(handleDragonflyCreated, openUpgradeModal);
      });
      root.querySelector('#ca-post')?.addEventListener('click', () => {
        close();
        openQuickPostSheet();
      });
    }
  );
}

// ============================================================================
// Master Render & Initialization
// ============================================================================
function renderApp() {
  applyTheme();
  const route = currentRoute();
  const headerEl = document.getElementById('app-header');
  const mainEl = document.getElementById('app-main');
  mainEl.classList.remove('no-scroll');

  switch (route.view) {
    case 'feed':
      renderFeed(headerEl, mainEl);
      break;
    case 'search':
      renderSearch(headerEl, mainEl);
      break;
    case 'inbox':
      renderInbox(headerEl, mainEl);
      break;
    case 'chat':
      renderChat(headerEl, mainEl, route.personaId);
      break;
    case 'profile':
      renderProfile(headerEl, mainEl, route.personaId);
      break;
    case 'notifications':
      renderNotifications(headerEl, mainEl);
      break;
    case 'bookmarks':
      renderBookmarks(headerEl, mainEl);
      break;
    case 'dreams':
      renderDreams(headerEl, mainEl);
      break;
    case 'settings':
      renderSettings(headerEl, mainEl);
      break;
    case 'bot_settings':
      renderBotSettings(headerEl, mainEl, route.personaId);
      break;
    default:
      renderFeed(headerEl, mainEl);
  }

  updateTabBar();
}

function bootstrap() {
  initDialogs();
  const tabBar = document.getElementById('tab-bar');
  let pressTimer = null;

  tabBar.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    const tab = btn.dataset.tab;
    btn.addEventListener('click', () => {
      if (tab === 'add') {
        openCreateActionSheet();
        return;
      }
      if (tab === 'feed') {
        if (currentRoute().view === 'feed') {
          document.getElementById('app-main')?.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          goRoot({ view: 'feed' });
        }
      } else if (tab === 'search') {
        goRoot({ view: 'search' });
      } else if (tab === 'inbox') {
        goRoot({ view: 'inbox' });
      } else if (tab === 'profile') {
        nav.profileTab = 0;
        goRoot({ view: 'profile' });
      }
    });

    // Blueprint feature: long-press (500ms) on Profile tab opens Account Switcher
    if (tab === 'profile') {
      btn.addEventListener('pointerdown', () => {
        pressTimer = setTimeout(() => {
          openAccountSwitcher();
          pressTimer = null;
        }, 500);
      });
      btn.addEventListener('pointerup', () => clearTimeout(pressTimer));
      btn.addEventListener('pointerleave', () => clearTimeout(pressTimer));
    }
  });

  renderApp();

  // Hydrate persistent state from local backend (/api/state -> data/db.json)
  store.hydrateFromBackend().then((ok) => {
    if (ok) renderApp();
  });

  // Start autonomous living-feed loop (affinity cross-commenting)
  syncAutonomousLoop({
    onActivity: (msg) => {
      showToast(msg, 3200);
      renderApp();
    },
  });

  // Auto-detect server-side .env AIMLAPI key & Admin session when hosted via serve.ps1
  probeLocalServerStatus().then(async (status) => {
    if (status?.hasServerKey) {
      store.update((s) => {
        s.aiml.serverKeyReady = true;
        s.aiml.useLocalProxy = true;
        if (!s.aiml.baseUrl) s.aiml.baseUrl = status.baseUrl || 'https://api.aimlapi.com/v1';
        if (!s.aiml.chatModel || s.aiml.chatModel === 'gpt-4o-mini' || s.aiml.chatModel === 'aimlapi/deepseek-v4.1-flash-1214-uncensored') {
          s.aiml.chatModel = status.chatModel || 'aimlapi/muse-glimmer-1.5-30b-uncensored';
        }
        if (!s.aiml.imageModel || s.aiml.imageModel === 'flux/schnell' || s.aiml.imageModel === 'aimlapi/seedream-5.5-uncensored') {
          s.aiml.imageModel = status.imageModel || 'aimlapi/qwen-image-3-uncensored';
        }
      });
    }
    // Auto-unlock local Administrator session for the configured owner email on localhost
    const targetAdminEmail = store.state.auth?.email || status?.localAdminHint;
    if (targetAdminEmail && (!store.state.auth?.adminToken || !store.state.auth?.email)) {
      try {
        await signInWithEmail(targetAdminEmail, '', true);
      } catch {}
    }
    renderApp();
  });
}

bootstrap();
