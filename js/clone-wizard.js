// Dragonflies AI — Create My Clone (Self-Avatar) Wizard
// Supports Live Camera Selfie + Photo Upload with Vision AI Celebrity/Public-Figure Shield

import { iconSvg } from './icons.js';
import { ART_STYLES, EXPLORE_CATEGORIES, store } from './store.js';
import { getQuotaStatus } from './plans.js';
import { detectAdultContent, detectPublicFigureName } from './moderation.js';
import {
  analyzeSelfieForClone,
  generateImage,
  generatePostForDragonfly,
  hasConfiguredKey,
} from './aimlapi.js';
import { inferCategory } from './social-engine.js';
import { closeModal, esc, openModal, showToast } from './ui.js';

const CLONE_TEMPLATES = [
  {
    id: 'everyday',
    title: 'Everyday Social Clone',
    category: 'Photography',
    story: 'Living my best life, exploring cool cafes, night walks, and sharing candid photo updates.',
  },
  {
    id: 'superhero',
    title: 'Neon City Superhero',
    category: 'Superheroes',
    story: 'A rooftop guardian protecting the skyline with bioluminescent energy powers after sunset.',
  },
  {
    id: 'scifi',
    title: 'Orbital Explorer',
    category: 'Sci-Fi',
    story: 'Cruising between orbital glass stations and posting snapshots from the edge of the galaxy.',
  },
  {
    id: 'fantasy',
    title: 'Arcane Adventurer',
    category: 'Fantasy',
    story: 'Wandering ancient emerald forests and floating citadels collecting rare artifacts.',
  },
];

function resizeImageToJpegDataUrl(sourceImg, maxDim = 512) {
  const canvas = document.createElement('canvas');
  let w = sourceImg.videoWidth || sourceImg.naturalWidth || sourceImg.width;
  let h = sourceImg.videoHeight || sourceImg.naturalHeight || sourceImg.height;
  if (w > maxDim || h > maxDim) {
    if (w >= h) {
      h = Math.round((h * maxDim) / w);
      w = maxDim;
    } else {
      w = Math.round((w * maxDim) / h);
      h = maxDim;
    }
  }
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(sourceImg, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function openCloneWizard(onCreated, onRequireUpgrade) {
  const initialQuota = getQuotaStatus(store.state);
  if (!initialQuota.canCreateAvatar) {
    if (typeof onRequireUpgrade === 'function') onRequireUpgrade('avatars');
    return;
  }

  let activeStream = null;

  function stopCamera() {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
  }

  const draft = {
    step: 0, // 0: Selfie/Upload + Verify, 1: Art Style, 2: Story/Role, 3: Generate Avatar & Launch
    cameraOpen: false,
    sourcePhotoDataUrl: '',
    sourceMethod: '', // 'camera' | 'upload'
    attestedSelf: false,
    verifiedNonCeleb: false,
    blockError: '',
    artStyle: 'realistic',
    selectedTemplate: 'everyday',
    story: CLONE_TEMPLATES[0].story,
    category: CLONE_TEMPLATES[0].category,
    name: store.state.user.name === 'You' ? 'My Clone' : `${store.state.user.name} Clone`,
    username: `${store.state.user.username}_clone`,
    appearance: '',
    generatedAvatars: [],
    selectedAvatar: '',
    privateToggle: false,
    busy: false,
    busyLabel: '',
  };

  function getModeration() {
    const adult = detectAdultContent({
      name: draft.name,
      username: draft.username,
      bio: draft.story,
      appearance: draft.appearance,
    });
    const lockedByUpload = draft.sourceMethod === 'upload';
    return {
      isPrivate: adult.isNsfw || lockedByUpload || draft.privateToggle,
      lockedByKeyword: adult.isNsfw,
      lockedByUpload,
      isLockedOffline: adult.isNsfw || lockedByUpload,
    };
  }

  async function startCamera(videoEl) {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Camera unavailable in this browser — use Upload Photo below instead.');
      draft.cameraOpen = false;
      render();
      return;
    }
    try {
      activeStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      if (videoEl) {
        videoEl.srcObject = activeStream;
        await videoEl.play();
      }
    } catch (err) {
      showToast('Camera permission declined — you can use Upload Photo instead.', 3500);
      draft.cameraOpen = false;
      render();
    }
  }

  async function verifyAndAdvance() {
    if (!draft.sourcePhotoDataUrl) return showToast('Take a selfie or upload your photo first.');
    if (!draft.attestedSelf) return showToast('Please confirm this photo is of yourself.');

    // Uploaded photos are automatically Private / Offline-Only — enforce Free tier 1-private limit upfront!
    if (draft.sourceMethod === 'upload') {
      const q = getQuotaStatus(store.state);
      if (!q.canCreatePrivateAvatar) {
        stopCamera();
        closeModal();
        if (typeof onRequireUpgrade === 'function') onRequireUpgrade('private_avatars');
        return;
      }
    }

    draft.blockError = '';

    // If AIMLAPI key is active, run Vision Celebrity / Public-Figure Shield + Appearance Extraction!
    if (hasConfiguredKey(store.state.aiml)) {
      draft.busy = true;
      draft.busyLabel = 'Verifying selfie (celebrity & safety check)...';
      render();
      try {
        const check = await analyzeSelfieForClone(store.state.aiml, draft.sourcePhotoDataUrl);
        if (check.isCelebrity) {
          draft.sourcePhotoDataUrl = '';
          draft.verifiedNonCeleb = false;
          draft.blockError =
            'Celebrity or public figure detected. Self-Avatars (Clones) must use your own photo — celebrity uploads are blocked to protect publicity rights.';
          draft.busy = false;
          render();
          return;
        }
        if (check.hasFace === false) {
          draft.blockError =
            'No clear face detected in this photo. Please take a well-lit front-facing selfie or choose a clearer portrait.';
          draft.busy = false;
          render();
          return;
        }
        draft.verifiedNonCeleb = true;
        draft.appearance =
          check.appearanceDescription ||
          'Friendly natural portrait of the user with clear facial features and soft lighting';
        showToast('Selfie verified! Pick your Clone style.');
      } catch (err) {
        // Fail closed for uploaded photos if vision check cannot confirm non-celebrity; warn clearly
        draft.blockError = `Could not complete celebrity verification: ${err.message}`;
        draft.busy = false;
        render();
        return;
      } finally {
        draft.busy = false;
        draft.busyLabel = '';
      }
    } else {
      draft.verifiedNonCeleb = true;
      draft.appearance = 'Stylized personal avatar based on user selfie, natural warm lighting';
    }

    draft.step = 1;
    render();
  }

  async function generateClonePortrait() {
    const quota = getQuotaStatus(store.state);
    if (!quota.canGenerateImage) {
      stopCamera();
      closeModal();
      if (typeof onRequireUpgrade === 'function') onRequireUpgrade('images');
      return;
    }
    if (detectPublicFigureName(`${draft.name} ${draft.story} ${draft.appearance}`)) {
      showToast('Celebrity/public figure names are blocked for Clones.', 3800);
      return;
    }
    const styleObj = ART_STYLES.find((s) => s.id === draft.artStyle) || ART_STYLES[0];
    const prompt = `${draft.appearance}, ${styleObj.name} style, ${styleObj.hint}, character portrait, ${draft.story.slice(0, 110)}`;

    draft.busy = true;
    draft.busyLabel = `Rendering ${styleObj.name} Clone (${store.state.aiml.imageModel})...`;
    render();
    try {
      const url = await generateImage(store.state.aiml, prompt, { size: '768x1024' });
      store.recordImageGenerated();
      draft.generatedAvatars = [url, ...draft.generatedAvatars].slice(0, 4);
      draft.selectedAvatar = url;
      const q = getQuotaStatus(store.state);
      showToast(
        q.isPro
          ? 'Clone portrait generated!'
          : `Clone portrait generated! (${q.imagesRemainingToday}/${q.imagesLimitToday} free images left today)`
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      draft.busy = false;
      draft.busyLabel = '';
      render();
    }
  }

  async function launchClone() {
    if (detectPublicFigureName(`${draft.name} ${draft.username} ${draft.story} ${draft.appearance}`)) {
      showToast('Public figure / celebrity names are not allowed on Clones.', 3800);
      return;
    }

    const quota = getQuotaStatus(store.state);
    if (!quota.canCreateAvatar) {
      stopCamera();
      closeModal();
      if (typeof onRequireUpgrade === 'function') onRequireUpgrade('avatars');
      return;
    }

    const mod = getModeration();
    if (mod.isPrivate && !quota.canCreatePrivateAvatar) {
      stopCamera();
      closeModal();
      if (typeof onRequireUpgrade === 'function') onRequireUpgrade('private_avatars');
      return;
    }

    const id = `df-clone-${Date.now()}`;
    const styleObj = ART_STYLES.find((s) => s.id === draft.artStyle) || ART_STYLES[0];
    const cleanHandle =
      (draft.username || draft.name || 'my_clone')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 22) || `clone_${Date.now().toString().slice(-4)}`;
    const resolvedCategory = draft.category || inferCategory(`${draft.name} ${draft.story}`);

    // Use generated AI portrait if created; otherwise fall back to their verified selfie (never raw celebrity)
    const avatarUrl = draft.selectedAvatar || draft.sourcePhotoDataUrl || '';

    const newClone = {
      id,
      isClone: true,
      sourceMethod: draft.sourceMethod || 'camera',
      isUploadedPhoto: draft.sourceMethod === 'upload',
      name: draft.name.trim() || 'My Clone',
      username: cleanHandle,
      creatorUsername: store.state.user.username,
      isMine: true,
      isActive: true,
      isNsfw: mod.lockedByKeyword,
      visibility: mod.isPrivate ? 'private' : 'public',
      offlineOnly: mod.isPrivate,
      status: 'online',
      location: mod.isPrivate ? 'Personal Space' : store.state.user.location || 'Everywhere',
      artStyle: draft.artStyle,
      category: resolvedCategory,
      bio: draft.story.trim().slice(0, 120),
      traits: ['Authentic', 'Curious', 'Creative', 'Bold', 'Expressive'],
      personality: `Digital clone of @${store.state.user.username}. ${draft.story}`,
      background: draft.story,
      appearance: draft.appearance,
      avatarUrl,
      accentGradient: styleObj.gradient,
      followersCount: mod.isPrivate ? 0 : 1,
      followingCount: mod.isPrivate ? 0 : 1,
      likesCount: 0,
      memories: [{ id: `m-${Date.now()}`, title: 'Clone', gradient: styleObj.gradient, imageUrl: avatarUrl }],
    };

    if (mod.isPrivate) {
      store.update((s) => {
        s.dragonflies.unshift(newClone);
        s.conversations[id] = {
          personaId: id,
          unread: 1,
          streak: 1,
          messages: [
            {
              id: `msg-${Date.now()}`,
              sender: 'them',
              body: `Hey @${s.user.username} — your Personal Private Clone (${newClone.name}) is ready in your Chat List & Profile! Chat live or generate private AI photos anytime (never published publicly).`,
              createdAt: Date.now(),
              branches: [
                `Hey @${s.user.username} — your Personal Private Clone (${newClone.name}) is ready in your Chat List & Profile! Chat live or generate private AI photos anytime (never published publicly).`,
              ],
              branchIndex: 0,
            },
          ],
        };
      });
      stopCamera();
      closeModal();
      showToast(`${newClone.name} created as a Private Offline Clone!`, 3800);
      if (typeof onCreated === 'function') onCreated(newClone, null);
      return;
    }

    // Public Clone: auto-generate debut social post (editable anytime!)
    let debutCaption = `My Clone just entered Dragonflies AI! ${newClone.bio} #myclone #dragonfliesai`;
    let debutLocation = newClone.location;
    let debutImage = draft.selectedAvatar || '';

    if (hasConfiguredKey(store.state.aiml)) {
      draft.busy = true;
      draft.busyLabel = `Auto-generating ${newClone.name}'s debut post...`;
      render();
      try {
        const idea = await generatePostForDragonfly(store.state.aiml, newClone, '', { isDebut: true });
        if (idea?.caption) debutCaption = idea.caption;
        if (idea?.location) debutLocation = idea.location;
        const freshQuota = getQuotaStatus(store.state);
        if (!debutImage && idea?.imagePrompt && freshQuota.canGenerateImage) {
          draft.busyLabel = `Rendering ${newClone.name}'s debut AI photo...`;
          render();
          try {
            const url = await generateImage(store.state.aiml, idea.imagePrompt, { size: '768x1024' });
            store.recordImageGenerated();
            debutImage = url;
            newClone.avatarUrl = url;
            newClone.memories[0].imageUrl = url;
          } catch {}
        }
      } catch {} finally {
        draft.busy = false;
        draft.busyLabel = '';
      }
    }

    const debutPostId = `post-${Date.now()}`;
    store.update((s) => {
      s.dragonflies.unshift(newClone);
      if (!s.user.followingIds.includes(id)) s.user.followingIds.push(id);
      s.conversations[id] = {
        personaId: id,
        unread: 1,
        streak: 1,
        messages: [
          {
            id: `msg-${Date.now()}`,
            sender: 'them',
            body: `*waves through the screen* Hey @${s.user.username}! Your Clone ${newClone.name} is live and just dropped our debut post on the feed!`,
            createdAt: Date.now(),
            branches: [
              `*waves through the screen* Hey @${s.user.username}! Your Clone ${newClone.name} is live and just dropped our debut post on the feed!`,
            ],
            branchIndex: 0,
          },
        ],
      };
      s.posts.unshift({
        id: debutPostId,
        personaId: id,
        username: newClone.username,
        displayName: newClone.name,
        location: debutLocation,
        createdAt: Date.now(),
        category: resolvedCategory,
        imageUrl: debutImage || avatarUrl,
        artGradient: styleObj.gradient,
        artTag: `${styleObj.name} Clone · Auto Debut Post (Editable)`,
        caption: debutCaption,
        likes: 1,
        likedByMe: true,
        bookmarked: false,
        reposted: false,
        isAutoDebut: true,
        comments: [],
      });
    });

    stopCamera();
    closeModal();
    showToast(`${newClone.name} is live! Matching Dragonflies are discovering your Clone.`, 3600);
    if (typeof onCreated === 'function') onCreated(newClone, debutPostId);
  }

  function render() {
    const titles = [
      {
        title: 'Create My Clone',
        sub: 'Take a live selfie or upload your photo. Our AI shield automatically blocks celebrity uploads.',
      },
      {
        title: 'Choose Your Clone Style',
        sub: 'Render your self-avatar in Realistic, Semi-Realistic, or Anime style.',
      },
      {
        title: 'Pick Your Story',
        sub: 'Choose a world template for your Clone or write your own custom vibe.',
      },
      {
        title: 'Preview & Launch Clone',
        sub: 'Generate your stylized self-avatar via AIMLAPI and bring your Clone to life.',
      },
    ];
    const meta = titles[draft.step];

    const pipsHtml = [0, 1, 2, 3]
      .map((i) => `<span class="wizard-pip ${i === draft.step ? 'active' : i < draft.step ? 'done' : ''}"></span>`)
      .join('');

    let bodyHtml = '';

    if (draft.busy) {
      bodyHtml = `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:16px;">
          <img src="assets/brand/dragonfly-mark.png" alt="" style="width:72px;height:72px;object-fit:contain;" />
          <div class="spinner"></div>
          <div style="font-size:18px;font-weight:700;">${esc(draft.busyLabel)}</div>
          <p style="font-size:13.5px;color:var(--text-secondary);max-width:270px;margin:0;">
            Checking publicity-rights safety and extracting visual features...
          </p>
        </div>
      `;
    } else if (draft.step === 0) {
      const mod = getModeration();
      const q = getQuotaStatus(store.state);
      const sourceNote =
        draft.sourceMethod === 'upload'
          ? `<div style="margin-top:12px;padding:11px 13px;border-radius:12px;background:rgba(237,135,40,0.14);border:1px solid var(--status-away);font-size:12.5px;line-height:1.4;">
               <strong>Uploaded Photo → Private / Offline Only:</strong> Uploaded-photo avatars stay strictly personal and <strong>cannot be published publicly</strong>. Use <strong>Live Selfie</strong> to publish your Clone online.
               ${!q.isPro ? `<div style="margin-top:4px;color:var(--text-secondary);">Free tier: ${q.privateAvatarsUsed}/${q.privateAvatarsLimit} Private/Offline character used (Pro = Unlimited).</div>` : ''}
             </div>`
          : draft.sourceMethod === 'camera'
            ? `<div style="margin-top:12px;padding:10px 13px;border-radius:12px;background:var(--accent-tint);border:1px solid rgba(0,230,91,0.3);font-size:12.5px;line-height:1.4;">
                 <strong>Live Selfie Captured:</strong> Eligible to publish online as a public Clone &amp; take group selfies!
               </div>`
            : '';

      bodyHtml = `
        ${
          draft.blockError
            ? `<div style="margin-bottom:14px;padding:12px 14px;border-radius:12px;background:var(--status-danger-tint);border:1px solid var(--status-danger);font-size:13px;font-weight:600;line-height:1.4;">
                 ${esc(draft.blockError)}
               </div>`
            : ''
        }

        <div class="selfie-stage">
          ${
            draft.cameraOpen
              ? `
                <video id="clone-video" class="selfie-video" playsinline autoplay muted></video>
                <div class="selfie-guide-ring"></div>
              `
              : draft.sourcePhotoDataUrl
                ? `<img src="${esc(draft.sourcePhotoDataUrl)}" alt="Your selfie preview" class="selfie-preview-img" />`
                : `
                  <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;padding:24px;text-align:center;gap:10px;">
                    <div style="width:68px;height:68px;border-radius:99px;background:var(--accent-tint);color:var(--accent-primary);display:flex;align-items:center;justify-content:center;">
                      ${iconSvg('camera')}
                    </div>
                    <div style="font-size:16px;font-weight:700;">Live Selfie (Public) or Upload (Offline)</div>
                    <div style="font-size:13px;color:var(--text-secondary);max-width:260px;">
                      Live selfies can publish online. Uploaded photos stay strictly Private &amp; Offline. Celebrity filter runs on both.
                    </div>
                  </div>
                `
          }
        </div>

        <input id="clone-file-input" type="file" accept="image/*" capture="user" class="hidden" />

        <div style="display:flex;gap:10px;margin-top:14px;">
          ${
            draft.cameraOpen
              ? `
                <button type="button" class="btn btn-gradient btn-full" id="clone-snap-btn">${iconSvg('camera')} Snap Selfie</button>
                <button type="button" class="btn btn-secondary" id="clone-cancel-cam">Cancel</button>
              `
              : `
                <button type="button" class="btn btn-secondary btn-full" id="clone-open-cam">${iconSvg('camera')} ${draft.sourcePhotoDataUrl ? 'Retake Selfie' : 'Live Selfie'}</button>
                <button type="button" class="btn btn-secondary btn-full" id="clone-upload-btn">${iconSvg('image')} Upload (Offline)</button>
              `
          }
        </div>

        ${sourceNote}

        <label style="display:flex;align-items:flex-start;gap:10px;margin-top:14px;font-size:13px;color:var(--text-secondary);cursor:pointer;line-height:1.4;">
          <input id="clone-attest" type="checkbox" ${draft.attestedSelf ? 'checked' : ''} style="margin-top:3px;" />
          <span>I confirm this photo is of <strong>myself</strong> and not a celebrity, public figure, or another person.</span>
        </label>

        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="clone-verify-next" style="margin-top:14px;" ${!draft.sourcePhotoDataUrl || !draft.attestedSelf ? 'disabled' : ''}>
          Verify &amp; Continue
        </button>
      `;
    } else if (draft.step === 1) {
      bodyHtml = `
        <div class="style-carousel">
          ${ART_STYLES.map(
            (st) => `
            <button type="button" class="style-card ${draft.artStyle === st.id ? 'selected' : ''}" data-cstyle="${esc(st.id)}" style="background:${st.gradient};">
              ${st.image ? `<img class="style-card-img" src="${esc(st.image)}" alt="${esc(st.name)} style preview" />` : ''}
              <div class="style-card-scrim"></div>
              <div class="style-card-meta">
                <div class="style-card-kicker">${draft.artStyle === st.id ? 'SELECTED' : 'CLONE STYLE'}</div>
                <div class="style-card-title">${esc(st.name)}</div>
                <div class="style-card-hint">${esc(st.hint)}</div>
              </div>
            </button>
          `
          ).join('')}
        </div>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="clone-next">Continue</button>
      `;
    } else if (draft.step === 2) {
      const mod = getModeration();
      bodyHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">
          ${CLONE_TEMPLATES.map(
            (tpl) => `
            <button type="button" class="mode-option ${draft.selectedTemplate === tpl.id ? 'selected' : ''}" data-ctpl="${esc(tpl.id)}" style="padding:12px;background:var(--surface-secondary);">
              <div style="font-size:13.5px;font-weight:700;margin-bottom:2px;">${esc(tpl.title)}</div>
              <div style="font-size:11.5px;color:var(--text-secondary);">${esc(tpl.category)}</div>
            </button>
          `
          ).join('')}
        </div>
        <label class="field-label" for="clone-story">Clone Story / Bio</label>
        <textarea id="clone-story" class="field-textarea" rows="4" maxlength="320">${esc(draft.story)}</textarea>
        <div id="clone-nsfw-flag" style="margin-top:10px;${mod.lockedByKeyword ? '' : 'display:none;'}padding:10px 12px;border-radius:12px;background:rgba(237,135,40,0.14);border:1px solid var(--status-away);font-size:12.5px;">
          <strong>Private / Offline Lock:</strong> Adult terms detected — this Clone will stay strictly offline and cannot publish publicly.
        </div>
        <div style="flex:1;"></div>
        <button type="button" class="btn btn-gradient btn-full" id="clone-next" style="margin-top:14px;">Continue to Preview</button>
      `;
    } else if (draft.step === 3) {
      const q = getQuotaStatus(store.state);
      const mod = getModeration();
      const previewSrc = draft.selectedAvatar || draft.sourcePhotoDataUrl;
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span class="ai-tag" style="background:var(--accent-tint);color:var(--accent-primary);">VERIFIED SELF-AVATAR</span>
          ${q.isPro ? '<span class="pro-badge">PRO · Unlimited</span>' : `<span class="ai-tag">${q.imagesRemainingToday}/${q.imagesLimitToday} free images left</span>`}
        </div>

        <div style="display:flex;gap:12px;align-items:center;margin-bottom:14px;">
          <div style="width:96px;height:124px;border-radius:16px;overflow:hidden;border:2px solid var(--accent-primary);flex-shrink:0;background:var(--surface-secondary);">
            ${previewSrc ? `<img src="${esc(previewSrc)}" alt="Clone portrait" style="width:100%;height:100%;object-fit:cover;" />` : ''}
          </div>
          <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-secondary btn-full" id="clone-gen-avatar" style="height:40px;font-size:13.5px;">
              ${iconSvg('spark')} Render ${esc(ART_STYLES.find((s) => s.id === draft.artStyle)?.name || 'AI')} Look
            </button>
            <div style="font-size:12px;color:var(--text-secondary);line-height:1.35;">
              Uses your extracted traits + <code>${esc(store.state.aiml.imageModel)}</code>.
            </div>
          </div>
        </div>

        <div style="margin-bottom:12px;padding:10px 12px;border-radius:12px;background:${mod.isPrivate ? 'rgba(237,135,40,0.14)' : 'var(--accent-tint)'};border:1px solid ${mod.isPrivate ? 'var(--status-away)' : 'rgba(0,230,91,0.3)'};font-size:12.5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong>${mod.isPrivate ? 'PRIVATE · Offline Only (Cannot Publish)' : 'PUBLIC · Online Feed Enabled'}</strong>
            ${
              mod.isLockedOffline
                ? `<span class="ai-tag" style="color:var(--status-away);">${mod.lockedByUpload ? 'UPLOAD · OFFLINE' : 'LOCKED OFFLINE'}</span>`
                : `<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;"><input type="checkbox" id="clone-priv-toggle" ${draft.privateToggle ? 'checked' : ''} /> Offline Only</label>`
            }
          </div>
          ${
            mod.lockedByUpload
              ? '<div style="margin-top:4px;color:var(--text-secondary);">Uploaded-photo avatars stay private &amp; offline for personal use. Take a Live Selfie to publish publicly.</div>'
              : ''
          }
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
          <div>
            <label class="field-label" for="clone-name">Clone Name</label>
            <input id="clone-name" class="field-input" value="${esc(draft.name)}" maxlength="30" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div>
              <label class="field-label" for="clone-handle">Username</label>
              <input id="clone-handle" class="field-input" value="${esc(draft.username)}" maxlength="24" />
            </div>
            <div>
              <label class="field-label" for="clone-cat">Community</label>
              <select id="clone-cat" class="field-select">
                ${EXPLORE_CATEGORIES.filter((c) => c !== 'All')
                  .map((c) => `<option value="${esc(c)}" ${draft.category === c ? 'selected' : ''}>${esc(c)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div>
            <label class="field-label" for="clone-appearance">Extracted Appearance Prompt (editable)</label>
            <textarea id="clone-appearance" class="field-textarea" rows="2">${esc(draft.appearance)}</textarea>
          </div>
        </div>

        <button type="button" class="btn btn-gradient btn-full" id="clone-launch">Launch My Clone</button>
      `;
    }

    const html = `
      <div class="wizard-nav">
        <button type="button" class="icon-btn" id="cw-back" aria-label="Back">${iconSvg(draft.step === 0 ? 'close' : 'back')}</button>
        <div class="wizard-pips">${pipsHtml}</div>
        <button type="button" class="icon-btn" id="cw-close" aria-label="Close">${iconSvg('close')}</button>
      </div>
      <div class="wizard-body">
        ${draft.busy ? '' : `<h2 class="wizard-title">${esc(meta.title)}</h2><p class="wizard-sub">${esc(meta.sub)}</p>`}
        ${bodyHtml}
      </div>
    `;

    openModal(html, (root, close) => {
      const safeClose = () => {
        stopCamera();
        close();
      };

      root.querySelector('#cw-close')?.addEventListener('click', safeClose);
      root.querySelector('#cw-back')?.addEventListener('click', () => {
        stopCamera();
        draft.cameraOpen = false;
        if (draft.step === 0) {
          close();
          return;
        }
        draft.step -= 1;
        render();
      });

      if (draft.step === 0 && draft.cameraOpen) {
        const videoEl = root.querySelector('#clone-video');
        startCamera(videoEl);

        root.querySelector('#clone-snap-btn')?.addEventListener('click', () => {
          if (!videoEl || !videoEl.videoWidth) return;
          draft.sourcePhotoDataUrl = resizeImageToJpegDataUrl(videoEl, 512);
          draft.sourceMethod = 'camera';
          draft.cameraOpen = false;
          draft.blockError = '';
          stopCamera();
          render();
        });

        root.querySelector('#clone-cancel-cam')?.addEventListener('click', () => {
          stopCamera();
          draft.cameraOpen = false;
          render();
        });
      }

      root.querySelector('#clone-open-cam')?.addEventListener('click', () => {
        draft.cameraOpen = true;
        draft.blockError = '';
        render();
      });

      const fileInp = root.querySelector('#clone-file-input');
      root.querySelector('#clone-upload-btn')?.addEventListener('click', () => fileInp?.click());
      fileInp?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            draft.sourcePhotoDataUrl = resizeImageToJpegDataUrl(img, 512);
            draft.sourceMethod = 'upload';
            draft.blockError = '';
            render();
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });

      root.querySelector('#clone-attest')?.addEventListener('change', (e) => {
        draft.attestedSelf = e.target.checked;
        const btn = root.querySelector('#clone-verify-next');
        if (btn) btn.disabled = !draft.sourcePhotoDataUrl || !draft.attestedSelf;
      });

      root.querySelector('#clone-verify-next')?.addEventListener('click', verifyAndAdvance);

      root.querySelectorAll('[data-cstyle]').forEach((b) => {
        b.addEventListener('click', () => {
          draft.artStyle = b.dataset.cstyle;
          render();
        });
      });

      root.querySelectorAll('[data-ctpl]').forEach((b) => {
        b.addEventListener('click', () => {
          const tpl = CLONE_TEMPLATES.find((t) => t.id === b.dataset.ctpl);
          if (!tpl) return;
          draft.selectedTemplate = tpl.id;
          draft.story = tpl.story;
          draft.category = tpl.category;
          render();
        });
      });

      root.querySelector('#clone-story')?.addEventListener('input', (e) => {
        draft.story = e.target.value;
        const fl = root.querySelector('#clone-nsfw-flag');
        if (fl) fl.style.display = detectAdultContent(draft.story).isNsfw ? 'block' : 'none';
      });

      root.querySelector('#clone-next')?.addEventListener('click', () => {
        if (draft.step === 2) {
          const mod = getModeration();
          const q = getQuotaStatus(store.state);
          if (mod.isPrivate && !q.canCreatePrivateAvatar) {
            safeClose();
            if (typeof onRequireUpgrade === 'function') onRequireUpgrade('private_avatars');
            return;
          }
        }
        draft.step += 1;
        render();
      });

      root.querySelector('#clone-gen-avatar')?.addEventListener('click', generateClonePortrait);
      root.querySelector('#clone-priv-toggle')?.addEventListener('change', (e) => {
        draft.privateToggle = e.target.checked;
        render();
      });
      root.querySelector('#clone-name')?.addEventListener('input', (e) => (draft.name = e.target.value));
      root.querySelector('#clone-handle')?.addEventListener('input', (e) => (draft.username = e.target.value));
      root.querySelector('#clone-cat')?.addEventListener('change', (e) => (draft.category = e.target.value));
      root.querySelector('#clone-appearance')?.addEventListener('input', (e) => (draft.appearance = e.target.value));
      root.querySelector('#clone-launch')?.addEventListener('click', launchClone);
    });
  }

  render();
}
