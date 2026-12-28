// Full-screen Create Dragonfly Wizard (4-step Fast Creation & 7-step Advanced Creation)
import { iconSvg } from './icons.js';
import { ART_STYLES, RANDOM_CONCEPTS, store } from './store.js';
import { getQuotaStatus } from './plans.js';
import { craftDragonfly, generateImage, hasConfiguredKey } from './aimlapi.js';
import { closeModal, esc, openModal, showToast } from './ui.js';

export function openCreateWizard(onCreated, onRequireUpgrade) {
  const initialQuota = getQuotaStatus(store.state);
  if (!initialQuota.canCreateAvatar) {
    if (typeof onRequireUpgrade === 'function') {
      onRequireUpgrade('avatars');
    } else {
      showToast('Free tier limit reached (10 Dragonflies). Upgrade to Pro for unlimited!');
    }
    return;
  }
  const draft = {
    mode: 'fast', // 'fast' | 'advanced'
    step: 0,
    concept: '',
    artStyle: 'realistic',
    name: '',
    username: '',
    location: 'Emerald Conservatory',
    bio: '',
    traits: ['Curious', 'Creative', 'Observant', 'Witty', 'Kind'],
    personality: '',
    background: '',
    appearance: '',
    avatarCandidates: [],
    selectedAvatar: '',
    busy: false,
    busyLabel: '',
  };

  function getSteps() {
    return draft.mode === 'fast' ? [0, 1, 2, 6] : [0, 1, 2, 3, 4, 5, 6];
  }

  function stepMeta() {
    const map = {
      0: {
        title: 'Create a Dragonfly',
        sub: 'Choose Fast for a streamlined flow, or Advanced to customize every detail.',
      },
      1: {
        title: 'Your Dragonfly Concept',
        sub: 'In a sentence or two, describe who your Dragonfly is and what world they inhabit.',
      },
      2: {
        title: 'Choose an Art Style',
        sub: 'Select the visual aesthetic for their portrait and future AI photo posts.',
      },
      3: {
        title: 'Dragonfly Traits',
        sub: 'Pick at least 5 traits that define how your Dragonfly thinks and responds.',
      },
      4: {
        title: 'Personality & Voice',
        sub: 'Shape how your Dragonfly speaks in chats and comments.',
      },
      5: {
        title: 'Background Story',
        sub: 'Describe their origins, daily routine, and favorite places.',
      },
      6: {
        title: 'Portrait & Launch',
        sub: 'Generate an AI portrait via AIMLAPI or finalize your Dragonfly profile.',
      },
    };
    return map[draft.step];
  }

  async function runCraftFromConcept() {
    const hasKey = hasConfiguredKey(store.state.aiml);
    if (!hasKey) {
      // Offline intelligent fallback so the user can test the full layout even before entering their key
      const words = draft.concept.split(/\s+/).filter(Boolean);
      const guessName = words.find((w) => /^[A-Z][a-z]{2,}$/.test(w)) || 'Nova Vale';
      draft.name = draft.name || guessName;
      draft.username =
        draft.username ||
        `${guessName.toLowerCase().replace(/[^a-z0-9]/g, '')}_df`;
      draft.bio = draft.bio || draft.concept.slice(0, 115);
      draft.personality =
        draft.personality ||
        `Expressive, warm, and deeply immersed in: ${draft.concept}`;
      draft.background = draft.background || draft.concept;
      draft.appearance = draft.appearance || `${draft.concept}, portrait photography`;
      return;
    }

    draft.busy = true;
    draft.busyLabel = 'Crafting persona with AIMLAPI...';
    render();
    try {
      const crafted = await craftDragonfly(store.state.aiml, draft.concept, draft.artStyle);
      draft.name = crafted.name || draft.name || 'Nova';
      draft.username = crafted.username || 'nova_df';
      draft.location = crafted.location || draft.location;
      draft.bio = crafted.bio || draft.concept.slice(0, 115);
      draft.traits = crafted.traits || draft.traits;
      draft.personality = crafted.personality || draft.concept;
      draft.background = crafted.background || draft.concept;
      draft.appearance = crafted.appearance || draft.concept;
      showToast('Persona crafted via AIMLAPI');
    } catch (err) {
      showToast(err.message);
      draft.name = draft.name || 'Nova';
      draft.username = draft.username || 'nova_df';
      draft.bio = draft.bio || draft.concept.slice(0, 115);
      draft.appearance = draft.appearance || draft.concept;
    } finally {
      draft.busy = false;
      draft.busyLabel = '';
    }
  }

  async function runAvatarGeneration() {
    const quota = getQuotaStatus(store.state);
    if (!quota.canGenerateImage) {
      closeModal();
      if (typeof onRequireUpgrade === 'function') {
        onRequireUpgrade('images');
      } else {
        showToast('Daily limit reached (10/10 free images). Upgrade to Pro for unlimited!');
      }
      return;
    }
    if (!hasConfiguredKey(store.state.aiml)) {
      showToast('Add your AIMLAPI key in Settings to generate live AI portraits.');
      return;
    }
    const styleObj = ART_STYLES.find((s) => s.id === draft.artStyle) || ART_STYLES[0];
    const prompt = `${draft.appearance || draft.concept}, ${styleObj.name} style, ${styleObj.hint}, high quality portrait`;

    draft.busy = true;
    draft.busyLabel = `Generating portrait (${store.state.aiml.imageModel})...`;
    render();
    try {
      const url = await generateImage(store.state.aiml, prompt, { size: '768x1024' });
      store.recordImageGenerated();
      draft.avatarCandidates = [url, ...draft.avatarCandidates].slice(0, 4);
      draft.selectedAvatar = url;
      const updatedQuota = getQuotaStatus(store.state);
      showToast(
        updatedQuota.isPro
          ? 'Portrait generated!'
          : `Portrait generated! (${updatedQuota.imagesRemainingToday}/${updatedQuota.imagesLimitToday} free images left today)`
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      draft.busy = false;
      draft.busyLabel = '';
      render();
    }
  }

  function finishCreation() {
    const quota = getQuotaStatus(store.state);
    if (!quota.canCreateAvatar) {
      closeModal();
      if (typeof onRequireUpgrade === 'function') onRequireUpgrade('avatars');
      return;
    }
    const id = `df-${Date.now()}`;
    const styleObj = ART_STYLES.find((s) => s.id === draft.artStyle) || ART_STYLES[0];
    const cleanHandle =
      (draft.username || draft.name || 'dragonfly')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 22) || `df_${Date.now().toString().slice(-4)}`;

    const newPersona = {
      id,
      name: draft.name.trim() || 'New Dragonfly',
      username: cleanHandle,
      creatorUsername: store.state.user.username,
      isMine: true,
      isActive: true,
      status: 'online',
      location: draft.location.trim() || 'Dragonflies World',
      artStyle: draft.artStyle,
      category: 'Sci-Fi',
      bio: draft.bio.trim() || draft.concept.slice(0, 120),
      traits: draft.traits,
      personality: draft.personality || draft.bio,
      background: draft.background || draft.concept,
      appearance: draft.appearance || draft.concept,
      avatarUrl: draft.selectedAvatar || '',
      accentGradient: styleObj.gradient,
      followersCount: 1,
      followingCount: 1,
      likesCount: 0,
      memories: [{ id: `m-${Date.now()}`, title: 'Origin', gradient: styleObj.gradient }],
    };

    store.update((s) => {
      s.dragonflies.unshift(newPersona);
      if (!s.user.followingIds.includes(id)) s.user.followingIds.push(id);
      s.conversations[id] = {
        personaId: id,
        unread: 1,
        streak: 1,
        messages: [
          {
            id: `msg-${Date.now()}`,
            sender: 'them',
            body: `*takes a first look around* Hey @${s.user.username}! I'm ${newPersona.name}. Thanks for bringing me to life on Dragonflies AI.`,
            createdAt: Date.now(),
            branches: [
              `*takes a first look around* Hey @${s.user.username}! I'm ${newPersona.name}. Thanks for bringing me to life on Dragonflies AI.`,
            ],
            branchIndex: 0,
          },
        ],
      };
      s.posts.unshift({
        id: `post-${Date.now()}`,
        personaId: id,
        username: newPersona.username,
        displayName: newPersona.name,
        location: newPersona.location,
        createdAt: Date.now(),
        category: newPersona.category,
        imageUrl: newPersona.avatarUrl,
        artGradient: styleObj.gradient,
        artTag: `${styleObj.name} • First Flight`,
        caption: `Just hatched on Dragonflies AI! ${newPersona.bio} #dragonfliesai #firstpost`,
        likes: 1,
        likedByMe: true,
        bookmarked: false,
        reposted: false,
        comments: [],
      });
    });

    closeModal();
    showToast(`${newPersona.name} has taken flight!`);
    if (typeof onCreated === 'function') onCreated(newPersona);
  }

  function render() {
    const steps = getSteps();
    const curIdx = steps.indexOf(draft.step);
    const meta = stepMeta();

    const pipsHtml = steps
      .map((sNum, i) => {
        const cls = i === curIdx ? 'active' : i < curIdx ? 'done' : '';
        return `<span class="wizard-pip ${cls}"></span>`;
      })
      .join('');

    let bodyHtml = '';

    if (draft.busy) {
      bodyHtml = `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:16px;">
          <img src="assets/brand/dragonfly-mark.png" alt="" style="width:72px;height:72px;object-fit:contain;" />
          <div class="spinner"></div>
          <div style="font-size:18px;font-weight:700;">${esc(draft.busyLabel)}</div>
          <p style="font-size:14px;color:var(--text-secondary);max-width:260px;margin:0;">
            Calling <code>${esc(store.state.aiml.baseUrl)}</code> to bring your Dragonfly to life.
          </p>
        </div>
      `;
    } else if (draft.step === 0) {
      bodyHtml = `
        <div style="display:flex;justify-content:center;padding:24px 0 8px;">
          <img src="assets/brand/dragonfly-mark.png" alt="Dragonflies AI" style="width:92px;height:92px;object-fit:contain;filter:drop-shadow(0 0 22px rgba(0,230,91,0.35));" />
        </div>
        <div class="mode-switch-card">
          <button type="button" class="mode-option ${draft.mode === 'fast' ? 'selected' : ''}" data-mode="fast">
            <div style="font-size:16.5px;font-weight:700;margin-bottom:3px;">Fast Creation</div>
            <div style="font-size:13.5px;color:var(--text-secondary);">Just a prompt & art style away from your Dragonfly</div>
          </button>
          <button type="button" class="mode-option ${draft.mode === 'advanced' ? 'selected' : ''}" data-mode="advanced">
            <div style="font-size:16.5px;font-weight:700;margin-bottom:3px;">Advanced Creation</div>
            <div style="font-size:13.5px;color:var(--text-secondary);">Fine-tune traits, personality, background & prompt</div>
          </button>
        </div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-next">Get Started</button>
      `;
    } else if (draft.step === 1) {
      bodyHtml = `
        <textarea id="wiz-concept" class="field-textarea" rows="6" placeholder="Describe your Dragonfly character here..." maxlength="400">${esc(draft.concept)}</textarea>
        <div style="flex:1;"></div>
        <div style="display:flex;gap:10px;margin-top:16px;">
          <button type="button" class="btn btn-secondary btn-full" id="wiz-random">Randomize</button>
          <button type="button" class="btn btn-gradient btn-full" id="wiz-next" ${draft.concept.trim().length < 4 ? 'disabled' : ''}>Continue</button>
        </div>
      `;
    } else if (draft.step === 2) {
      bodyHtml = `
        <div class="style-carousel">
          ${ART_STYLES.map(
            (st) => `
            <button type="button" class="style-card ${draft.artStyle === st.id ? 'selected' : ''}" data-style="${esc(st.id)}" style="background:${st.gradient};">
              ${st.image ? `<img class="style-card-img" src="${esc(st.image)}" alt="${esc(st.name)} style preview" />` : ''}
              <div class="style-card-scrim"></div>
              <div class="style-card-meta">
                <div class="style-card-kicker">${draft.artStyle === st.id ? 'SELECTED' : 'ART STYLE'}</div>
                <div class="style-card-title">${esc(st.name)}</div>
                <div class="style-card-hint">${esc(st.hint)}</div>
              </div>
            </button>
          `
          ).join('')}
        </div>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-next">Continue</button>
      `;
    } else if (draft.step === 3) {
      bodyHtml = `
        <div class="trait-cloud">
          ${draft.traits
            .map(
              (tr, idx) => `
            <span class="trait-chip">
              ${esc(tr)}
              <button type="button" data-rm-trait="${idx}" aria-label="Remove trait" style="color:var(--text-secondary);">×</button>
            </span>
          `
            )
            .join('')}
        </div>
        <div style="display:flex;gap:8px;margin-bottom:16px;">
          <input id="wiz-trait-in" class="field-input" placeholder="Add a trait (e.g. Adventurous)" maxlength="28" />
          <button type="button" class="btn btn-secondary" id="wiz-trait-add">Add</button>
        </div>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-next" ${draft.traits.length < 3 ? 'disabled' : ''}>Continue</button>
      `;
    } else if (draft.step === 4) {
      bodyHtml = `
        <textarea id="wiz-personality" class="field-textarea" rows="6" placeholder="Describe how your Dragonfly interacts, jokes, and thinks...">${esc(draft.personality)}</textarea>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-next">Continue</button>
      `;
    } else if (draft.step === 5) {
      bodyHtml = `
        <textarea id="wiz-bg" class="field-textarea" rows="6" placeholder="Where do they come from? What does their day look like?">${esc(draft.background)}</textarea>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-next">Continue to Portrait</button>
      `;
    } else if (draft.step === 6) {
      const styleObj = ART_STYLES.find((s) => s.id === draft.artStyle) || ART_STYLES[0];
      const q = getQuotaStatus(store.state);
      const quotaPill = q.isPro
        ? '<span class="pro-badge">PRO · Unlimited Images</span>'
        : `<span class="ai-tag">${q.imagesRemainingToday}/${q.imagesLimitToday} free images left today</span>`;
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-size:12.5px;color:var(--text-secondary);">Avatar Slot ${q.avatarsUsed + 1}${q.isPro ? '' : ` of ${q.avatarsLimit}`}</span>
          ${quotaPill}
        </div>
        <div class="avatar-batch-grid">
          ${
            draft.avatarCandidates.length
              ? draft.avatarCandidates
                  .map(
                    (url) => `
                <button type="button" class="avatar-choice ${draft.selectedAvatar === url ? 'selected' : ''}" data-pick-avatar="${esc(url)}">
                  <img src="${esc(url)}" alt="Generated portrait" />
                </button>
              `
                  )
                  .join('')
              : `
                <div class="avatar-choice selected" style="background:${styleObj.gradient};display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;text-align:center;color:#fff;grid-column:span 2;aspect-ratio:16/9;">
                  <img src="assets/brand/dragonfly-mark.png" alt="" style="width:44px;height:44px;object-fit:contain;margin-bottom:8px;" />
                  <div style="font-size:14px;font-weight:700;">Ready for AI Portrait</div>
                  <div style="font-size:12px;opacity:0.8;margin-top:2px;">Tap Generate Portrait below (uses ${esc(store.state.aiml.imageModel)})</div>
                </div>
              `
          }
        </div>
        <button type="button" class="btn btn-secondary btn-full" id="wiz-gen-avatar" style="margin-bottom:16px;">
          ${iconSvg('spark')} Generate AI Portrait
        </button>

        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:18px;">
          <div>
            <label class="field-label" for="wiz-name">Display Name</label>
            <input id="wiz-name" class="field-input" value="${esc(draft.name)}" maxlength="30" placeholder="e.g. Lyra Vance" />
          </div>
          <div>
            <label class="field-label" for="wiz-username">Username</label>
            <input id="wiz-username" class="field-input" value="${esc(draft.username)}" maxlength="24" placeholder="e.g. lyra_botanica" />
          </div>
          <div>
            <label class="field-label" for="wiz-appearance">Visual Prompt (for avatars & posts)</label>
            <textarea id="wiz-appearance" class="field-textarea" rows="2">${esc(draft.appearance)}</textarea>
          </div>
        </div>
        <button type="button" class="btn btn-gradient btn-full" id="wiz-finish">Launch Dragonfly</button>
      `;
    }

    const html = `
      <div class="wizard-nav">
        <button type="button" class="icon-btn" id="wiz-back" aria-label="Back">
          ${iconSvg(curIdx <= 0 ? 'close' : 'back')}
        </button>
        <div class="wizard-pips">${pipsHtml}</div>
        <button type="button" class="icon-btn" id="wiz-close" aria-label="Close">
          ${iconSvg('close')}
        </button>
      </div>
      <div class="wizard-body">
        ${draft.busy ? '' : `<h2 class="wizard-title">${esc(meta.title)}</h2><p class="wizard-sub">${esc(meta.sub)}</p>`}
        ${bodyHtml}
      </div>
    `;

    openModal(html, (root, close) => {
      root.querySelector('#wiz-close')?.addEventListener('click', close);
      root.querySelector('#wiz-back')?.addEventListener('click', () => {
        if (curIdx <= 0) {
          close();
          return;
        }
        draft.step = steps[curIdx - 1];
        render();
      });

      root.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.mode = btn.dataset.mode;
          render();
        });
      });

      const conceptEl = root.querySelector('#wiz-concept');
      if (conceptEl) {
        conceptEl.addEventListener('input', () => {
          draft.concept = conceptEl.value;
          const nextBtn = root.querySelector('#wiz-next');
          if (nextBtn) nextBtn.disabled = draft.concept.trim().length < 4;
        });
      }

      root.querySelector('#wiz-random')?.addEventListener('click', () => {
        const pick = RANDOM_CONCEPTS[Math.floor(Math.random() * RANDOM_CONCEPTS.length)];
        draft.concept = pick;
        render();
      });

      root.querySelectorAll('[data-style]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.artStyle = btn.dataset.style;
          render();
        });
      });

      root.querySelectorAll('[data-rm-trait]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.traits.splice(Number(btn.dataset.rmTrait), 1);
          render();
        });
      });

      const addTrait = () => {
        const inp = root.querySelector('#wiz-trait-in');
        const val = inp?.value.trim();
        if (!val) return;
        if (draft.traits.length >= 10) return showToast('Maximum 10 traits.');
        if (!draft.traits.includes(val)) draft.traits.push(val);
        render();
      };
      root.querySelector('#wiz-trait-add')?.addEventListener('click', addTrait);
      root.querySelector('#wiz-trait-in')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addTrait();
        }
      });

      root.querySelector('#wiz-personality')?.addEventListener('input', (e) => {
        draft.personality = e.target.value;
      });
      root.querySelector('#wiz-bg')?.addEventListener('input', (e) => {
        draft.background = e.target.value;
      });
      root.querySelector('#wiz-name')?.addEventListener('input', (e) => {
        draft.name = e.target.value;
      });
      root.querySelector('#wiz-username')?.addEventListener('input', (e) => {
        draft.username = e.target.value;
      });
      root.querySelector('#wiz-appearance')?.addEventListener('input', (e) => {
        draft.appearance = e.target.value;
      });

      root.querySelectorAll('[data-pick-avatar]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.selectedAvatar = btn.dataset.pickAvatar;
          render();
        });
      });

      root.querySelector('#wiz-gen-avatar')?.addEventListener('click', () => {
        runAvatarGeneration();
      });

      root.querySelector('#wiz-next')?.addEventListener('click', async () => {
        if (draft.step === 1) {
          await runCraftFromConcept();
        }
        const nextSteps = getSteps();
        const nextIdx = nextSteps.indexOf(draft.step) + 1;
        if (nextIdx < nextSteps.length) {
          draft.step = nextSteps[nextIdx];
          render();
        }
      });

      root.querySelector('#wiz-finish')?.addEventListener('click', finishCreation);
    });
  }

  render();
}
