/* ==========================================================================
   KHONIAGARAN — Living Motion-Graphic Telegram Mini App Engine (v2.0)
   ========================================================================== */
(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.setHeaderColor('#05060b');
      tg.setBackgroundColor('#05060b');
      if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    } catch (_) {}
  }

  // ==================== UTILITIES ====================
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const toFa = (v) => String(v ?? '').replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
  const normDigits = (s) =>
    String(s || '')
      .replace(/[۰-۹]/g, (c) => String(FA_DIGITS.indexOf(c)))
      .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  const normFa = (s) =>
    normDigits(s)
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\u200c\u0640\u064B-\u065F\u0670]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const fmtTime = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return '۰:۰۰';
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return toFa(`${m}:${r < 10 ? '0' : ''}${r}`);
  };

  const haptic = (kind = 'selection') => {
    try {
      const h = tg && tg.HapticFeedback;
      if (!h) return;
      if (kind === 'selection') h.selectionChanged();
      else if (kind === 'light' || kind === 'medium' || kind === 'heavy') h.impactOccurred(kind);
      else if (kind === 'success') h.notificationOccurred('success');
    } catch (_) {}
  };

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const $ = (id) => document.getElementById(id);

  let toastTimer = null;
  const showToast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  };

  // ==================== SIGNATURE MODE PALETTES ====================
  const MODE_AURA = {
    shour: [[34, 62, 138], [218, 174, 86]],
    abuata: [[92, 54, 138], [226, 168, 92]],
    bayat_tork: [[36, 114, 128], [240, 198, 108]],
    afshari: [[138, 44, 68], [226, 172, 92]],
    dashti: [[42, 94, 112], [214, 178, 112]],
    bayat_kord: [[126, 62, 42], [234, 186, 94]],
    mahour: [[164, 108, 36], [248, 214, 126]],
    homayoun: [[118, 38, 86], [236, 192, 98]],
    bayat_esfahan: [[28, 118, 136], [232, 188, 102]],
    segah: [[68, 52, 146], [222, 182, 104]],
    chahargah: [[154, 52, 46], [246, 198, 96]],
    nava: [[44, 88, 98], [214, 182, 116]],
    rast_panjgah: [[122, 84, 38], [242, 206, 118]],
  };

  const SHORT_MODE_NAME = {
    shour: 'شور',
    abuata: 'ابوعطا',
    bayat_tork: 'بیات ترک',
    afshari: 'افشاری',
    dashti: 'دشتی',
    bayat_kord: 'بیات کرد',
    mahour: 'ماهور',
    homayoun: 'همایون',
    bayat_esfahan: 'اصفهان',
    segah: 'سه‌گاه',
    chahargah: 'چهارگاه',
    nava: 'نوا',
    rast_panjgah: 'راست‌پنجگاه',
  };

  const MOODS = [
    { id: 'all', label: 'همهٔ گنجینه' },
    { id: 'audio', label: 'پخش کامل' },
    { id: 'night', label: 'شبانه' },
    { id: 'love', label: 'عاشقانه' },
    { id: 'sorrow', label: 'سوگ و حزن' },
    { id: 'epic', label: 'حماسی' },
    { id: 'hope', label: 'امید و صبح' },
  ];

  // ==================== APP STATE ====================
  const state = {
    catalog: null,
    reels: [],
    byId: new Map(),
    radifMap: new Map(),
    view: 'hall',
    mood: 'all',
    customScope: null, // { label, ids }
    hallList: [],
    hallIdx: 0,
    favs: new Set(),
    astroIdx: 7, // Homayoun default
    astroDeg: 0,
    falReel: null,
    // Player
    playerOpen: false,
    spotlightOpen: false,
    spotFilter: 'all',
    playingReel: null,
    queue: [],
    queueIdx: -1,
    isPlaying: false,
    pendingSeek: null,
    vortexMode: false,
  };

  // ==================== 60FPS LIVING AMBIENT CANVAS ENGINE ====================
  const ambient = (() => {
    const canvas = $('ambientCanvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    let w = 0, h = 0, dpr = 1;
    const cur = { r1: 34, g1: 68, b1: 138, r2: 218, g2: 174, b2: 86 };
    const tgt = { r1: 34, g1: 68, b1: 138, r2: 218, g2: 174, b2: 86 };
    const motes = [];
    const MOTE_COUNT = 34;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function initMotes() {
      motes.length = 0;
      for (let i = 0; i < MOTE_COUNT; i++) {
        motes.push({
          x: Math.random() * (w || 400),
          y: Math.random() * (h || 800),
          r: 0.7 + Math.random() * 1.9,
          vy: 0.14 + Math.random() * 0.34,
          vx: (Math.random() - 0.5) * 0.16,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.18 + Math.random() * 0.55,
        });
      }
    }

    function setPalette(p1, p2) {
      if (Array.isArray(p1) && p1.length === 3) {
        tgt.r1 = p1[0]; tgt.g1 = p1[1]; tgt.b1 = p1[2];
      }
      if (Array.isArray(p2) && p2.length === 3) {
        tgt.r2 = p2[0]; tgt.g2 = p2[1]; tgt.b2 = p2[2];
      }
    }

    let cssTick = 0;
    function frame(ts) {
      const t = ts * 0.001;
      const lerp = 0.042;
      cur.r1 += (tgt.r1 - cur.r1) * lerp;
      cur.g1 += (tgt.g1 - cur.g1) * lerp;
      cur.b1 += (tgt.b1 - cur.b1) * lerp;
      cur.r2 += (tgt.r2 - cur.r2) * lerp;
      cur.g2 += (tgt.g2 - cur.g2) * lerp;
      cur.b2 += (tgt.b2 - cur.b2) * lerp;

      if ((++cssTick & 7) === 0) {
        const rs = document.documentElement.style;
        rs.setProperty('--aura-r', String(Math.round(cur.r1)));
        rs.setProperty('--aura-g', String(Math.round(cur.g1)));
        rs.setProperty('--aura-b', String(Math.round(cur.b1)));
        rs.setProperty('--aura2-r', String(Math.round(cur.r2)));
        rs.setProperty('--aura2-g', String(Math.round(cur.g2)));
        rs.setProperty('--aura2-b', String(Math.round(cur.b2)));
      }

      // Base velvet obsidian
      ctx.fillStyle = '#05060b';
      ctx.fillRect(0, 0, w, h);

      // Nebula 1 — Adaptive primary jewel glow behind Mehrab
      const cx1 = w * (0.5 + Math.sin(t * 0.27) * 0.12);
      const cy1 = h * (0.36 + Math.cos(t * 0.21) * 0.05);
      const rad1 = Math.max(w, h) * 0.62;
      const g1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, rad1);
      g1.addColorStop(0, `rgba(${cur.r1 | 0},${cur.g1 | 0},${cur.b1 | 0},0.46)`);
      g1.addColorStop(0.5, `rgba(${cur.r1 | 0},${cur.g1 | 0},${cur.b1 | 0},0.14)`);
      g1.addColorStop(1, 'rgba(5,6,11,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      // Nebula 2 — Secondary warm golden-amber counterweight
      const cx2 = w * (0.5 - Math.cos(t * 0.23) * 0.22);
      const cy2 = h * (0.72 + Math.sin(t * 0.19) * 0.06);
      const rad2 = Math.max(w, h) * 0.52;
      const g2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, rad2);
      g2.addColorStop(0, `rgba(${cur.r2 | 0},${cur.g2 | 0},${cur.b2 | 0},0.22)`);
      g2.addColorStop(0.55, `rgba(${cur.r2 | 0},${cur.g2 | 0},${cur.b2 | 0},0.05)`);
      g2.addColorStop(1, 'rgba(5,6,11,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);

      // Living silk golden sound-wave ribbon along horizon when audio plays
      if (state.isPlaying && !state.playerOpen) {
        const baseY = h * 0.78;
        ctx.save();
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath();
          const amp = layer === 0 ? 11 : 7;
          const freq = layer === 0 ? 0.011 : 0.017;
          const speed = layer === 0 ? 1.8 : -1.3;
          for (let x = 0; x <= w; x += 12) {
            const env = Math.sin((x / w) * Math.PI);
            const y = baseY + Math.sin(x * freq + t * speed) * amp * env + Math.cos(x * 0.006 - t * 0.9) * 5 * env;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = layer === 0 ? 'rgba(246, 212, 130, 0.20)' : 'rgba(223, 179, 88, 0.11)';
          ctx.lineWidth = layer === 0 ? 1.3 : 0.9;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Floating gold-leaf motes (swirl inward during Fal hold!)
      const vortex = state.vortexMode;
      const vxCenter = w * 0.5;
      const vyCenter = h * 0.52;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        if (vortex) {
          const dx = vxCenter - m.x;
          const dy = vyCenter - m.y;
          const dist = Math.hypot(dx, dy) || 1;
          m.x += (dx / dist) * 3.1 - (dy / dist) * 2.2;
          m.y += (dy / dist) * 3.1 + (dx / dist) * 2.2;
          if (dist < 22) {
            const ang = Math.random() * Math.PI * 2;
            const rad = Math.max(w, h) * 0.52;
            m.x = vxCenter + Math.cos(ang) * rad;
            m.y = vyCenter + Math.sin(ang) * rad;
          }
        } else {
          m.y -= m.vy * (state.isPlaying ? 1.55 : 1);
          m.x += m.vx + Math.sin(t * 0.8 + m.phase) * 0.15;
          if (m.y < -12) { m.y = h + 12; m.x = Math.random() * w; }
          if (m.x < -12) m.x = w + 12;
          if (m.x > w + 12) m.x = -12;
        }
        const tw = 0.55 + 0.45 * Math.sin(t * 2.1 + m.phase);
        const a = m.alpha * tw * (vortex ? 1.35 : 1);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(250, 224, 158, ${Math.min(0.88, a).toFixed(3)})`;
        ctx.fill();
      }

      requestAnimationFrame(frame);
    }

    resize();
    initMotes();
    window.addEventListener('resize', resize, { passive: true });
    requestAnimationFrame(frame);
    return { setPalette };
  })();

  // ==================== PLAYER RADIAL SILK VISUALIZER ====================
  const playerWave = (() => {
    const canvas = $('playerWaveCanvas');
    const ctx = canvas.getContext('2d');
    const BARS = 64;
    const smooth = new Float32Array(BARS);

    function frame(ts) {
      if (state.playerOpen) {
        const t = ts * 0.001;
        const size = 320;
        ctx.clearRect(0, 0, size, size);
        const cx = size / 2;
        const cy = size / 2;
        const baseR = 96;
        const active = state.isPlaying;

        for (let i = 0; i < BARS; i++) {
          const ang = (i / BARS) * Math.PI * 2 - Math.PI / 2;
          // Organic Persian avaz phrasing envelope when playing
          const target = active
            ? 8 +
              Math.abs(Math.sin(t * 2.7 + i * 0.34)) * 16 +
              Math.abs(Math.cos(t * 4.1 - i * 0.21)) * 12 +
              Math.max(0, Math.sin(t * 1.4 + i * 0.15)) * 10
            : 3 + Math.sin(t * 1.1 + i * 0.25) * 1.8;
          smooth[i] += (target - smooth[i]) * 0.16;
          const len = smooth[i];

          const x1 = cx + Math.cos(ang) * baseR;
          const y1 = cy + Math.sin(ang) * baseR;
          const x2 = cx + Math.cos(ang) * (baseR + len);
          const y2 = cy + Math.sin(ang) * (baseR + len);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = active
            ? `rgba(250, 222, 150, ${(0.28 + (len / 46) * 0.62).toFixed(2)})`
            : 'rgba(235, 198, 114, 0.18)';
          ctx.lineWidth = active ? 2.2 : 1.4;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return {};
  })();

  // ==================== FAVORITES PERSISTENCE (CloudStorage + localStorage) ====================
  const FAV_KEY = 'khoniagaran_favs_v2';
  function loadFavs() {
    try {
      const local = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      if (Array.isArray(local)) local.forEach((id) => state.favs.add(id));
    } catch (_) {}
    if (tg && tg.CloudStorage && tg.CloudStorage.getItem) {
      try {
        tg.CloudStorage.getItem(FAV_KEY, (err, val) => {
          if (!err && val) {
            try {
              const arr = JSON.parse(val);
              if (Array.isArray(arr)) {
                arr.forEach((id) => state.favs.add(id));
                syncFavButtons();
                renderFavs();
              }
            } catch (_) {}
          }
        });
      } catch (_) {}
    }
  }

  function saveFavs() {
    const arr = Array.from(state.favs);
    try { localStorage.setItem(FAV_KEY, JSON.stringify(arr)); } catch (_) {}
    if (tg && tg.CloudStorage && tg.CloudStorage.setItem) {
      try { tg.CloudStorage.setItem(FAV_KEY, JSON.stringify(arr)); } catch (_) {}
    }
  }

  function toggleFav(id) {
    if (!id) return;
    if (state.favs.has(id)) {
      state.favs.delete(id);
      showToast('از خلوت من برداشته شد');
    } else {
      state.favs.add(id);
      showToast('در خلوت من ذخیره شد ✦');
    }
    haptic('light');
    saveFavs();
    syncFavButtons();
    renderFavs();
  }

  function syncFavButtons() {
    const curHall = state.hallList[state.hallIdx];
    $('stageFavBtn').classList.toggle('faved', !!(curHall && state.favs.has(curHall.id)));
    $('playerFavBtn').classList.toggle('faved', !!(state.playingReel && state.favs.has(state.playingReel.id)));
  }

  // ==================== HELPERS FOR MODE LABELS ====================
  function modeLabelOf(reel) {
    if (!reel || !reel.dastgahs || !reel.dastgahs.length) return 'آواز ایرانی';
    const m = state.radifMap.get(reel.dastgahs[0]);
    return m ? m.nameFa : SHORT_MODE_NAME[reel.dastgahs[0]] || reel.dastgahs[0];
  }

  function shortInst(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    return s.split(/[،,؛;]/).slice(0, 2).join('، ').trim();
  }

  // ==================== VIEW 1: 3D MEHRAB GALLERY ====================
  function renderMoodRibbon() {
    const wrap = $('moodRibbon');
    const clearBtn = $('clearScopeBtn');
    if (state.customScope) {
      wrap.classList.add('hidden');
      clearBtn.classList.remove('hidden');
      $('scopeClearText').textContent = `${state.customScope.label} (${toFa(state.hallList.length)})`;
      $('brandContext').textContent = state.customScope.label;
      return;
    }
    wrap.classList.remove('hidden');
    clearBtn.classList.add('hidden');
    $('brandContext').textContent = `${toFa(state.reels.length)} آوازِ اصیل`;
    wrap.innerHTML = MOODS.map(
      (m) =>
        `<button class="mood-link${state.mood === m.id ? ' active' : ''}" data-mood="${m.id}" type="button">${m.label}</button>`
    ).join('');
    wrap.querySelectorAll('.mood-link').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('selection');
        state.mood = btn.dataset.mood;
        applyHallFilter(0);
      });
    });
  }

  function applyHallFilter(startIndex = 0) {
    if (state.customScope) {
      const set = new Set(state.customScope.ids);
      state.hallList = state.reels.filter((r) => set.has(r.id));
    } else if (state.mood === 'all') {
      state.hallList = state.reels.slice();
    } else if (state.mood === 'audio') {
      state.hallList = state.reels.filter((r) => !!r.audioUrl);
    } else {
      state.hallList = state.reels.filter((r) => (r.moods || []).includes(state.mood));
    }
    if (!state.hallList.length) state.hallList = state.reels.slice();
    state.hallIdx = Math.max(0, Math.min(startIndex, state.hallList.length - 1));
    renderMoodRibbon();
    renderMehrabStage(true);
  }

  function openScopedHall(label, ids, focusId = null) {
    state.customScope = { label, ids };
    let idx = 0;
    if (focusId) {
      const filtered = state.reels.filter((r) => ids.includes(r.id));
      const found = filtered.findIndex((r) => r.id === focusId);
      if (found >= 0) idx = found;
    }
    switchView('hall');
    applyHallFilter(idx);
  }

  function computeCardStyle(offset, dragRatio = 0) {
    // RTL visual intuition: positive offset (next item) sits to the LEFT (-X), previous to the RIGHT (+X)
    const d = offset - dragRatio;
    const absD = Math.abs(d);
    const dir = d >= 0 ? -1 : 1; // next -> left
    const tx = dir * Math.min(absD, 2.4) * 70; // %
    const ty = Math.min(absD, 2) * 12; // px
    const tz = -Math.min(absD, 2.2) * 120; // px
    const scale = Math.max(0.62, 1 - absD * 0.19);
    const rotY = -dir * Math.min(absD, 2) * 26;
    const opacity = absD > 2.3 ? 0 : Math.max(0.22, 1 - absD * 0.38);
    const blur = absD < 0.12 ? 0 : Math.min(3.5, absD * 1.45);
    const zIndex = Math.round(14 - absD * 4);
    return {
      transform: `translate3d(${tx.toFixed(1)}%, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) scale(${scale.toFixed(3)}) rotateY(${rotY.toFixed(1)}deg)`,
      opacity: opacity.toFixed(3),
      filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none',
      zIndex,
    };
  }

  function renderMehrabStage(animateVerse = true) {
    const stage = $('mehrabStage');
    const list = state.hallList;
    if (!list.length) return;
    const n = list.length;
    const idx = state.hallIdx;

    // Render 5 visible arches (-2, -1, 0, +1, +2) with wrap-around when n >= 5
    const offsets = n >= 5 ? [-2, -1, 0, 1, 2] : Array.from({ length: n }, (_, i) => i - idx);
    stage.innerHTML = '';

    offsets.forEach((off) => {
      const targetIdx = (idx + off + n) % n;
      const r = list[targetIdx];
      const st = computeCardStyle(off, 0);
      const card = document.createElement('article');
      card.className = 'mehrab-card' + (off === 0 ? ' is-center' : '');
      card.dataset.off = String(off);
      card.dataset.idx = String(targetIdx);
      card.style.transform = st.transform;
      card.style.opacity = st.opacity;
      card.style.filter = st.filter;
      card.style.zIndex = String(st.zIndex);

      const modeShort = SHORT_MODE_NAME[(r.dastgahs || [])[0]] || 'آواز';
      card.innerHTML = `
        <img class="mehrab-img" src="${esc(r.cover)}" alt="${esc(r.firstLine)}" loading="eager" draggable="false" />
        <div class="mehrab-scrim"></div>
        <div class="mehrab-top-jewel"></div>
        <div class="mehrab-arch-footer">
          <span>${esc(modeShort)}</span>
          ${r.audioUrl ? '<span class="mehrab-audio-dot"><i></i>پخش کامل</span>' : `<span>${toFa(r.duration || '')}</span>`}
        </div>
      `;

      card.addEventListener('click', (e) => {
        if (mehrabDrag.moved) return;
        if (off === 0) {
          openPlayer(r, state.hallList, state.hallIdx, !!r.audioUrl);
        } else {
          goMehrab(off);
        }
      });

      stage.appendChild(card);
    });

    updateKineticStage(list[idx], animateVerse);
  }

  function updateKineticStage(reel, animateVerse = true) {
    if (!reel) return;
    // Shift living ambient canvas to this reel's real jewel palette!
    ambient.setPalette(reel.aura, reel.aura2);

    const vEl = $('kineticVerse');
    vEl.textContent = reel.firstLine || reel.title;
    if (animateVerse) {
      vEl.classList.remove('ink-reveal');
      void vEl.offsetWidth;
      vEl.classList.add('ink-reveal');
    }

    const parts = [modeLabelOf(reel), reel.poet, shortInst(reel.instrumentalists)].filter(Boolean);
    $('kineticMeta').textContent = parts.join(' • ');
    $('stagePlayLabel').textContent = reel.audioUrl ? 'شنیدن آواز' : 'گشودن اثر';
    $('stageIndexLabel').textContent = `${toFa(state.hallIdx + 1)} از ${toFa(state.hallList.length)}`;
    $('stageAudioBadge').textContent = reel.audioUrl
      ? reel.verseStartSec != null
        ? `پخش کامل • بیت در ${fmtTime(reel.verseStartSec)}`
        : 'پخش کامل اثر'
      : reel.id;
    syncFavButtons();
  }

  function goMehrab(delta) {
    const n = state.hallList.length;
    if (!n) return;
    state.hallIdx = (state.hallIdx + delta + n) % n;
    haptic('selection');
    renderMehrabStage(true);
  }

  // Smooth 3D Touch/Mouse Drag Physics on Mehrab Stage
  const mehrabDrag = { active: false, startX: 0, startY: 0, dx: 0, moved: false, lockedAxis: null, t0: 0 };
  function bindMehrabGestures() {
    const wrap = $('mehrabStage').parentElement;
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.nav-chevron')) return;
      mehrabDrag.active = true;
      mehrabDrag.startX = e.clientX;
      mehrabDrag.startY = e.clientY;
      mehrabDrag.dx = 0;
      mehrabDrag.moved = false;
      mehrabDrag.lockedAxis = null;
      mehrabDrag.t0 = performance.now();
    });

    window.addEventListener('pointermove', (e) => {
      if (!mehrabDrag.active) return;
      const dx = e.clientX - mehrabDrag.startX;
      const dy = e.clientY - mehrabDrag.startY;
      if (!mehrabDrag.lockedAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        mehrabDrag.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      if (mehrabDrag.lockedAxis !== 'x') return;
      mehrabDrag.dx = dx;
      if (Math.abs(dx) > 10) mehrabDrag.moved = true;

      // In RTL: dragging RIGHT (dx > 0) reveals next item on left -> positive dragRatio
      const ratio = Math.max(-1.15, Math.min(1.15, dx / 210));
      $('mehrabStage').querySelectorAll('.mehrab-card').forEach((card) => {
        card.classList.add('dragging');
        const off = Number(card.dataset.off);
        const st = computeCardStyle(off, -ratio);
        card.style.transform = st.transform;
        card.style.opacity = st.opacity;
        card.style.filter = st.filter;
      });
    });

    const finishDrag = () => {
      if (!mehrabDrag.active) return;
      mehrabDrag.active = false;
      const dt = Math.max(1, performance.now() - mehrabDrag.t0);
      const vel = mehrabDrag.dx / dt;
      $('mehrabStage').querySelectorAll('.mehrab-card').forEach((c) => c.classList.remove('dragging'));

      if (mehrabDrag.lockedAxis === 'x' && (Math.abs(mehrabDrag.dx) > 48 || Math.abs(vel) > 0.32)) {
        // Swipe right (dx > 0) -> next (+1), swipe left (dx < 0) -> prev (-1)
        goMehrab(mehrabDrag.dx > 0 ? 1 : -1);
      } else if (mehrabDrag.moved) {
        renderMehrabStage(false);
      }
      setTimeout(() => { mehrabDrag.moved = false; }, 60);
    };

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    $('prevMehrabBtn').addEventListener('click', () => goMehrab(-1));
    $('nextMehrabBtn').addEventListener('click', () => goMehrab(1));

    $('stagePlayBtn').addEventListener('click', () => {
      const r = state.hallList[state.hallIdx];
      if (r) openPlayer(r, state.hallList, state.hallIdx, !!r.audioUrl);
    });
    $('stageInfoBtn').addEventListener('click', () => {
      const r = state.hallList[state.hallIdx];
      if (r) openPlayer(r, state.hallList, state.hallIdx, false);
    });
    $('stageFavBtn').addEventListener('click', () => {
      const r = state.hallList[state.hallIdx];
      if (r) toggleFav(r.id);
    });
    $('clearScopeBtn').addEventListener('click', () => {
      haptic('selection');
      state.customScope = null;
      applyHallFilter(0);
    });
  }

  // ==================== VIEW 2: INTERACTIVE ASTROLABE RADIF ====================
  function initAstrolabe() {
    const modes = state.catalog.radif || [];
    const wheel = $('astrolabeWheel');
    wheel.innerHTML = '';
    const count = modes.length;
    const radius = 133; // px within 336px stage

    modes.forEach((m, i) => {
      const angleDeg = (i / count) * 360 - 90; // 0th at top (-90deg)
      const rad = (angleDeg * Math.PI) / 180;
      const x = Math.cos(rad) * radius;
      const y = Math.sin(rad) * radius;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'astro-node';
      btn.dataset.idx = String(i);
      btn.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      btn.innerHTML = `<span class="astro-node-label">${esc(SHORT_MODE_NAME[m.id] || m.nameFa)}</span>`;
      btn.addEventListener('click', () => {
        haptic('selection');
        selectAstrolabeMode(i);
      });
      wheel.appendChild(btn);
    });

    // Touch drag to spin the Astrolabe!
    const stage = $('astrolabeStage');
    let spinning = false, startAngle = 0, baseDeg = 0;
    const angleFromEvent = (e) => {
      const rect = stage.getBoundingClientRect();
      return (Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2)) * 180) / Math.PI;
    };

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.astrolabe-core') || e.target.closest('.astro-node')) return;
      spinning = true;
      startAngle = angleFromEvent(e);
      baseDeg = state.astroDeg;
      wheel.classList.add('dragging');
    });

    window.addEventListener('pointermove', (e) => {
      if (!spinning) return;
      const curA = angleFromEvent(e);
      state.astroDeg = baseDeg + (curA - startAngle);
      applyAstrolabeRotation();
    });

    window.addEventListener('pointerup', () => {
      if (!spinning) return;
      spinning = false;
      wheel.classList.remove('dragging');
      const step = 360 / modes.length;
      const normalized = (((-state.astroDeg) % 360) + 360) % 360;
      const nearest = Math.round(normalized / step) % modes.length;
      haptic('selection');
      selectAstrolabeMode(nearest);
    });

    // Default to Homayoun (richest mode)
    const homIdx = modes.findIndex((m) => m.id === 'homayoun');
    selectAstrolabeMode(homIdx >= 0 ? homIdx : 0, false);
  }

  function applyAstrolabeRotation() {
    const wheel = $('astrolabeWheel');
    wheel.style.transform = `rotate(${state.astroDeg.toFixed(1)}deg)`;
    wheel.querySelectorAll('.astro-node-label').forEach((lbl) => {
      lbl.style.transform = `rotate(${(-state.astroDeg).toFixed(1)}deg)`;
    });
  }

  function selectAstrolabeMode(idx, updateAura = true) {
    const modes = state.catalog.radif || [];
    if (!modes.length) return;
    state.astroIdx = idx;
    const m = modes[idx];
    const step = 360 / modes.length;
    // Choose shortest angular path to bring idx to 12 o'clock
    const desired = -idx * step;
    let diff = ((desired - state.astroDeg + 540) % 360) - 180;
    state.astroDeg += diff;
    applyAstrolabeRotation();

    $('astrolabeWheel').querySelectorAll('.astro-node').forEach((el, i) => {
      el.classList.toggle('active', i === idx);
    });

    $('astroModeName').textContent = SHORT_MODE_NAME[m.id] || m.nameFa;
    $('astroModeCount').textContent = `${toFa(m.count)} آواز`;
    $('astroModeNote').textContent = m.note || '';

    const activeGushehs = (m.gushehs || []).filter((g) => g.count > 0);
    $('astroGushehs').innerHTML = activeGushehs
      .map((g) => `<span class="gusheh-silk">${esc(g.nameFa)} (${toFa(g.count)})</span>`)
      .join('');

    const modeReels = state.reels.filter((r) => (r.dastgahs || []).includes(m.id));
    if (updateAura && state.view === 'radif') {
      const pal = MODE_AURA[m.id] || [[34, 68, 138], [218, 174, 86]];
      ambient.setPalette(pal[0], pal[1]);
    }

    $('astroPlayModeBtn').onclick = () => {
      const playable = modeReels.filter((r) => !!r.audioUrl);
      if (!playable.length) return showToast('هنوز صوت کامل در این دستگاه ثبت نشده');
      haptic('medium');
      openPlayer(playable[0], playable, 0, true);
    };

    $('astroOpenGalleryBtn').textContent = `ورود به تالارِ ${m.nameFa} (${toFa(modeReels.length)})`;
    $('astroOpenGalleryBtn').onclick = () => {
      haptic('light');
      openScopedHall(m.nameFa, modeReels.map((r) => r.id));
    };

    $('astroSamples').innerHTML = modeReels.slice(0, 12).map((r) => `
      <button class="mini-arch-item" data-rid="${esc(r.id)}" type="button">
        <div class="mini-arch-thumb">
          <img src="${esc(r.cover)}" alt="" loading="lazy" />
        </div>
        <div class="mini-arch-caption">${esc(r.firstLine)}</div>
      </button>
    `).join('');

    $('astroSamples').querySelectorAll('.mini-arch-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = state.byId.get(btn.dataset.rid);
        if (r) openPlayer(r, modeReels, modeReels.indexOf(r), !!r.audioUrl);
      });
    });
  }

  // ==================== VIEW 3: TACTILE HOLD-TO-REVEAL FAL SHAMSA ====================
  function bindFalRitual() {
    const btn = $('falSealBtn');
    const ring = $('falProgressRing');
    const CIRC = 616;
    let rafId = null;
    let holding = false;
    let startTs = 0;
    const HOLD_MS = 950;
    let lastTick = 0;

    function resetSeal() {
      holding = false;
      state.vortexMode = false;
      btn.classList.remove('holding');
      ring.style.strokeDashoffset = String(CIRC);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
    }

    function revealFal() {
      resetSeal();
      haptic('success');
      // Prefer Hafez/Saadi/Rumi reels with full audio
      const pool = state.reels.filter((r) => r.audioUrl && ['حافظ', 'سعدی', 'مولانا', 'عطار'].includes(r.poet));
      const src = pool.length ? pool : state.reels;
      let pick = src[Math.floor(Math.random() * src.length)];
      if (state.falReel && src.length > 1 && pick.id === state.falReel.id) {
        pick = src[(src.indexOf(pick) + 1) % src.length];
      }
      state.falReel = pick;
      ambient.setPalette(pick.aura, pick.aura2);

      $('falCoverImg').src = pick.cover;
      $('falModeBadge').textContent = [pick.poet, SHORT_MODE_NAME[(pick.dastgahs || [])[0]]].filter(Boolean).join(' • ');
      const lines = (pick.verseLines && pick.verseLines.length ? pick.verseLines : [pick.firstLine]).slice(0, 2);
      $('falVerseLines').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
      $('falWorkMeta').textContent = [pick.album, shortInst(pick.instrumentalists)].filter(Boolean).join(' — ');

      $('falRitualState').classList.add('hidden');
      $('falRevealState').classList.remove('hidden');
    }

    function step(ts) {
      if (!holding) return;
      const elapsed = ts - startTs;
      const pct = Math.min(1, elapsed / HOLD_MS);
      ring.style.strokeDashoffset = String(CIRC * (1 - pct));
      if (elapsed - lastTick > 240) {
        lastTick = elapsed;
        haptic(pct > 0.65 ? 'medium' : 'light');
      }
      if (pct >= 1) {
        revealFal();
      } else {
        rafId = requestAnimationFrame(step);
      }
    }

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      holding = true;
      state.vortexMode = true;
      btn.classList.add('holding');
      startTs = performance.now();
      lastTick = 0;
      haptic('light');
      rafId = requestAnimationFrame(step);
    });

    const releaseEarly = () => {
      if (!holding) return;
      const elapsed = performance.now() - startTs;
      if (elapsed < 320) {
        // Quick tap: smoothly auto-complete the golden bloom so tap-only users get the magic too!
        const remaining = 420;
        const t0 = performance.now();
        const autoStep = (now) => {
          const p = Math.min(1, (elapsed + (now - t0)) / (elapsed + remaining));
          ring.style.strokeDashoffset = String(CIRC * (1 - p));
          if (p >= 1) revealFal();
          else rafId = requestAnimationFrame(autoStep);
        };
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(autoStep);
      } else {
        resetSeal();
      }
    };

    btn.addEventListener('pointerup', releaseEarly);
    btn.addEventListener('pointercancel', resetSeal);
    btn.addEventListener('pointerleave', () => {
      if (holding && performance.now() - startTs >= 320) resetSeal();
    });

    $('falListenBtn').addEventListener('click', () => {
      if (!state.falReel) return;
      openPlayer(state.falReel, [state.falReel], 0, !!state.falReel.audioUrl, true);
    });

    $('falShareBtn').addEventListener('click', () => {
      if (!state.falReel) return;
      shareReel(state.falReel, 'فالِ آواز من در گنجینهٔ خنیاگران:');
    });

    $('falRetryBtn').addEventListener('click', () => {
      haptic('selection');
      $('falRevealState').classList.add('hidden');
      $('falRitualState').classList.remove('hidden');
      resetSeal();
    });
  }

  // ==================== VIEW 4: KHALVAT (FAVS + POETS + MASTERS) ====================
  function renderFavs() {
    const favReels = state.reels.filter((r) => state.favs.has(r.id));
    const list = $('favsList');
    const empty = $('favsEmpty');
    const head = $('favsHeaderRow');

    if (!favReels.length) {
      list.innerHTML = '';
      head.classList.add('hidden');
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    head.classList.remove('hidden');
    $('favsCountLabel').textContent = `${toFa(favReels.length)} آواز در خلوت تو`;
    $('playFavRadioBtn').onclick = () => {
      const playable = favReels.filter((r) => !!r.audioUrl);
      if (!playable.length) return showToast('صوت کامل برای این آثار ثبت نشده');
      openPlayer(playable[0], playable, 0, true);
    };

    list.innerHTML = favReels.map((r) => `
      <button class="k-arch-card" data-rid="${esc(r.id)}" type="button">
        <div class="mini-arch-thumb"><img src="${esc(r.cover)}" alt="" loading="lazy" /></div>
        <div class="mini-arch-caption">${esc(r.firstLine)}</div>
      </button>
    `).join('');

    list.querySelectorAll('.k-arch-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = state.byId.get(btn.dataset.rid);
        if (r) openPlayer(r, favReels, favReels.indexOf(r), !!r.audioUrl);
      });
    });
  }

  function renderPoetsAndArtists() {
    const poets = state.catalog.poets || [];
    $('poetsCloud').innerHTML = poets.map((p) => {
      const major = p.count >= 5 ? ' major' : '';
      return `<button class="poet-star${major}" data-poet="${esc(p.name)}" type="button">${esc(p.name)} <small>${toFa(p.count)}</small></button>`;
    }).join('');

    $('poetsCloud').querySelectorAll('.poet-star').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.poet;
        haptic('light');
        const ids = state.reels.filter((r) => r.poet === name).map((r) => r.id);
        openScopedHall(`شعرِ ${name}`, ids);
      });
    });

    const artists = state.catalog.artists || [];
    $('artistsCloud').innerHTML = artists.map((a) => `
      <button class="master-silk-btn" data-artist="${esc(a.name)}" type="button">
        <span class="master-name">${esc(a.name)}</span>
        <span class="master-role">${esc(a.role)} • ${toFa(a.count)} اثر</span>
      </button>
    `).join('');

    $('artistsCloud').querySelectorAll('.master-silk-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.artist;
        haptic('light');
        const ids = state.reels.filter((r) => (r.artists || []).includes(name)).map((r) => r.id);
        openScopedHall(`همنوازی ${name}`, ids);
      });
    });

    document.querySelectorAll('.k-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        haptic('selection');
        document.querySelectorAll('.k-tab').forEach((t) => t.classList.toggle('active', t === tab));
        const key = tab.dataset.ktab;
        $('khalvatFavsPane').classList.toggle('active', key === 'favs');
        $('khalvatPoetsPane').classList.toggle('active', key === 'poets');
        $('khalvatArtistsPane').classList.toggle('active', key === 'artists');
      });
    });
  }

  // ==================== FULL-SCREEN LIVING SHAMSA PLAYER & AUDIO ====================
  const audio = $('mainAudio');

  function openPlayer(reel, queue = [], qIdx = 0, autoPlay = true, jumpToVerse = false) {
    if (!reel) return;
    haptic('light');
    state.playerOpen = true;
    state.queue = queue.length ? queue : [reel];
    state.queueIdx = qIdx >= 0 ? qIdx : 0;

    const sameTrack = state.playingReel && state.playingReel.id === reel.id;
    state.playingReel = reel;
    ambient.setPalette(reel.aura, reel.aura2);

    $('playerOverlay').classList.remove('hidden');
    $('playerModeLabel').textContent = modeLabelOf(reel);
    $('playerIdTag').textContent = reel.id;
    $('playerCoverImg').src = reel.cover;
    syncFavButtons();

    const lines = reel.verseLines && reel.verseLines.length ? reel.verseLines : [reel.firstLine];
    $('playerVerseBlock').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
    $('playerPoetLine').textContent = [reel.poet ? `شعر: ${reel.poet}` : '', reel.vocalist].filter(Boolean).join(' • ');

    // Specs
    const specs = [];
    if (reel.album) specs.push(['اثر', reel.album]);
    if (reel.year) specs.push(['سال اجرا', toFa(reel.year)]);
    if (reel.instrumentalists) specs.push(['همنوازان', reel.instrumentalists]);
    if (reel.trackTitle) specs.push(['قطعه', reel.trackTitle]);
    $('playerSpecs').innerHTML = specs
      .map(([k, v]) => `<div class="spec-row"><span class="spec-key">${k}:</span><span>${esc(v)}</span></div>`)
      .join('');

    // Comparative Archive
    const alts = (reel.altIds || []).map((id) => state.byId.get(id)).filter(Boolean);
    if (alts.length) {
      $('comparativeBlock').classList.remove('hidden');
      $('comparativeList').innerHTML = alts.map((a) => `
        <button class="comp-btn" data-rid="${esc(a.id)}" type="button">
          <img src="${esc(a.cover)}" alt="" />
          <div>
            <div style="font-size:12.5px;font-weight:700;color:var(--gold-bright)">${esc(modeLabelOf(a))}</div>
            <div style="font-size:11px;color:var(--muted)">${esc(a.album || a.title)}</div>
          </div>
        </button>
      `).join('');
      $('comparativeList').querySelectorAll('.comp-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const target = state.byId.get(b.dataset.rid);
          if (target) openPlayer(target, [target, reel], 0, !!target.audioUrl, true);
        });
      });
    } else {
      $('comparativeBlock').classList.add('hidden');
    }

    // Channel & Share buttons
    const ch = (state.catalog.brand && state.catalog.brand.telegramChannel) || 'khoniaagaran';
    $('openChannelBtn').onclick = () => {
      const url = reel.telegramMsgId ? `https://t.me/${ch}/${reel.telegramMsgId}` : `https://t.me/${ch}`;
      if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
      else window.open(url, '_blank');
    };
    $('shareReelBtn').onclick = () => shareReel(reel);

    // Audio area
    if (reel.audioUrl) {
      $('playerAudioArea').classList.remove('hidden');
      $('playerNoAudioBox').classList.add('hidden');

      if (reel.verseStartSec != null) {
        $('jumpVerseBtn').classList.remove('hidden');
        $('jumpVerseTime').textContent = `(${fmtTime(reel.verseStartSec)})`;
      } else {
        $('jumpVerseBtn').classList.add('hidden');
      }

      if (!sameTrack || audio.src !== reel.audioUrl) {
        audio.src = reel.audioUrl;
        $('audioStatusMsg').textContent = autoPlay ? 'در حال اتصال به آرشیو…' : '';
        $('timeCurrent').textContent = '۰:۰۰';
        $('timeTotal').textContent = reel.trackLengthSec ? fmtTime(reel.trackLengthSec) : '۰:۰۰';
        updateTimelineUI(0, reel.trackLengthSec || 0);
        state.pendingSeek = jumpToVerse && reel.verseStartSec != null ? reel.verseStartSec : null;
        if (autoPlay) {
          audio.play().catch(() => {
            $('audioStatusMsg').textContent = 'برای پخش، دکمهٔ ▶ را بزن';
          });
        }
      } else if (jumpToVerse && reel.verseStartSec != null) {
        seekToSec(reel.verseStartSec);
        if (autoPlay) audio.play().catch(() => {});
      } else if (autoPlay && audio.paused) {
        audio.play().catch(() => {});
      }
      updateMiniOrb();
    } else {
      $('playerAudioArea').classList.add('hidden');
      $('playerNoAudioBox').classList.remove('hidden');
    }

    syncBackButton();
  }

  function closePlayer() {
    state.playerOpen = false;
    $('playerOverlay').classList.add('hidden');
    updateMiniOrb();
    // Restore aura of active hall item if in hall view
    if (state.view === 'hall' && state.hallList[state.hallIdx]) {
      const r = state.hallList[state.hallIdx];
      ambient.setPalette(r.aura, r.aura2);
    }
    syncBackButton();
  }

  function seekToSec(sec) {
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (state.playingReel && state.playingReel.trackLengthSec) || 0;
    const clamped = Math.max(0, dur ? Math.min(sec, dur - 0.5) : sec);
    if (audio.readyState >= 1) {
      audio.currentTime = clamped;
      state.pendingSeek = null;
    } else {
      state.pendingSeek = clamped;
    }
    updateTimelineUI(clamped, dur);
  }

  function updateTimelineUI(curSec, durSec) {
    const pct = durSec > 0 ? Math.max(0, Math.min(100, (curSec / durSec) * 100)) : 0;
    $('timelineFill').style.width = `${pct}%`;
    $('timelineThumb').style.left = `${pct}%`;
    $('timeCurrent').textContent = fmtTime(curSec);
    if (durSec > 0) $('timeTotal').textContent = fmtTime(durSec);

    const beacon = $('timelineVerseBeacon');
    const vs = state.playingReel && state.playingReel.verseStartSec;
    if (vs != null && durSec > 0 && vs <= durSec) {
      beacon.classList.remove('hidden');
      beacon.style.left = `${(vs / durSec) * 100}%`;
    } else {
      beacon.classList.add('hidden');
    }
  }

  function updatePlayUI(playing) {
    state.isPlaying = playing;
    $('playPauseIcon').textContent = playing ? '❚❚' : '▶';
    $('shamsaPlayerStage').classList.toggle('playing', playing);
    $('miniOrbToggle').textContent = playing ? '❚❚' : '▶';
    $('miniOrb').classList.toggle('paused', !playing);
    updateMiniOrb();
  }

  function updateMiniOrb() {
    const orb = $('miniOrb');
    if (state.playingReel && state.playingReel.audioUrl && !state.playerOpen && (state.isPlaying || audio.currentTime > 0)) {
      orb.classList.remove('hidden');
      $('miniOrbImg').src = state.playingReel.cover;
      $('miniOrbVerse').textContent = state.playingReel.firstLine;
      $('miniOrbSub').textContent = `${modeLabelOf(state.playingReel)} • ${state.playingReel.poet || ''}`;
    } else {
      orb.classList.add('hidden');
    }
  }

  function bindAudioEvents() {
    audio.addEventListener('loadedmetadata', () => {
      $('audioStatusMsg').textContent = '';
      if (state.pendingSeek != null) {
        audio.currentTime = Math.min(state.pendingSeek, Math.max(0, audio.duration - 1));
        state.pendingSeek = null;
      }
      updateTimelineUI(audio.currentTime, audio.duration);
    });
    audio.addEventListener('playing', () => {
      $('audioStatusMsg').textContent = '';
      updatePlayUI(true);
    });
    audio.addEventListener('waiting', () => {
      $('audioStatusMsg').textContent = 'در حال بارگذاری صوت…';
    });
    audio.addEventListener('pause', () => updatePlayUI(false));
    audio.addEventListener('error', () => {
      $('audioStatusMsg').textContent = 'خطا در اتصال صوتی؛ دوباره تلاش کن';
      updatePlayUI(false);
    });
    audio.addEventListener('timeupdate', () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : (state.playingReel && state.playingReel.trackLengthSec) || 0;
      updateTimelineUI(audio.currentTime, dur);
    });
    audio.addEventListener('ended', () => playNextInQueue(1));

    $('playerCloseBtn').addEventListener('click', closePlayer);
    $('playerFavBtn').addEventListener('click', () => state.playingReel && toggleFav(state.playingReel.id));

    $('playPauseBtn').addEventListener('click', () => {
      haptic('light');
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    });
    $('miniOrbToggle').addEventListener('click', (e) => {
      e.stopPropagation();
      haptic('light');
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    });
    $('miniOrbOpen').addEventListener('click', () => {
      if (state.playingReel) openPlayer(state.playingReel, state.queue, state.queueIdx, false);
    });

    $('seekBackBtn').addEventListener('click', () => { haptic('selection'); seekToSec(audio.currentTime - 15); });
    $('seekFwdBtn').addEventListener('click', () => { haptic('selection'); seekToSec(audio.currentTime + 15); });
    $('prevTrackBtn').addEventListener('click', () => playNextInQueue(-1));
    $('nextTrackBtn').addEventListener('click', () => playNextInQueue(1));

    $('jumpVerseBtn').addEventListener('click', () => {
      if (!state.playingReel || state.playingReel.verseStartSec == null) return;
      haptic('medium');
      seekToSec(state.playingReel.verseStartSec);
      if (audio.paused) audio.play().catch(() => {});
      showToast(`پرش به بیت در ${fmtTime(state.playingReel.verseStartSec)}`);
    });

    // Seek bar interaction
    const bar = $('timelineBar');
    const handleSeek = (e) => {
      const rect = bar.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (state.playingReel && state.playingReel.trackLengthSec) || 0;
      if (dur > 0) seekToSec(pct * dur);
    };
    bar.addEventListener('click', handleSeek);
  }

  function playNextInQueue(step) {
    const playable = state.queue.filter((r) => !!r.audioUrl);
    if (!playable.length) return;
    const curPos = state.playingReel ? playable.findIndex((r) => r.id === state.playingReel.id) : 0;
    const nextIdx = (curPos + step + playable.length) % playable.length;
    haptic('light');
    openPlayer(playable[nextIdx], playable, nextIdx, true);
  }

  function shareReel(reel, prefix = '') {
    const bot = (state.catalog.brand && state.catalog.brand.telegramBot) || 'khoniagaran_bot';
    const appShort = (state.catalog.brand && state.catalog.brand.miniAppShortName) || 'app';
    const link = `https://t.me/${bot}/${appShort}?startapp=${encodeURIComponent(reel.id)}`;
    const text = [prefix, `«${reel.firstLine}»`, `${reel.vocalist} — ${modeLabelOf(reel)}`].filter(Boolean).join('\n');
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg && tg.openTelegramLink) tg.openTelegramLink(shareUrl);
    else if (navigator.share) navigator.share({ title: 'خنیاگران', text, url: link }).catch(() => {});
    else {
      navigator.clipboard && navigator.clipboard.writeText(`${text}\n${link}`);
      showToast('لینک اثر کپی شد ✦');
    }
  }

  // ==================== GLASS SPOTLIGHT SEARCH ====================
  function openSpotlight() {
    haptic('light');
    state.spotlightOpen = true;
    $('spotlightOverlay').classList.remove('hidden');
    renderSpotlightResults();
    setTimeout(() => $('spotlightInput').focus(), 120);
    syncBackButton();
  }

  function closeSpotlight() {
    state.spotlightOpen = false;
    $('spotlightOverlay').classList.add('hidden');
    $('spotlightInput').blur();
    syncBackButton();
  }

  function renderSpotlightResults() {
    const q = normFa($('spotlightInput').value);
    $('spotlightClearBtn').classList.toggle('hidden', !q);

    const res = state.reels.filter((r) => {
      if (state.spotFilter === 'audio' && !r.audioUrl) return false;
      if (!['all', 'audio'].includes(state.spotFilter) && !(r.moods || []).includes(state.spotFilter)) return false;
      if (!q) return true;
      const hay = normFa(
        `${r.id} ${r.num} ${r.firstLine} ${(r.verseLines || []).join(' ')} ${r.poet} ${r.album} ${r.instrumentalists} ${modeLabelOf(r)}`
      );
      return hay.includes(q);
    });

    $('spotlightMeta').textContent = `${toFa(res.length)} نتیجه در گنجینه`;
    $('spotlightResults').innerHTML = res.slice(0, 45).map((r) => `
      <button class="spot-row" data-rid="${esc(r.id)}" type="button">
        <img src="${esc(r.cover)}" alt="" loading="lazy" />
        <div class="spot-row-body">
          <div class="spot-row-verse">${esc(r.firstLine)}</div>
          <div class="spot-row-sub">${esc([r.id, modeLabelOf(r), r.poet].filter(Boolean).join(' • '))}${r.audioUrl ? ' • 🎧' : ''}</div>
        </div>
      </button>
    `).join('');

    $('spotlightResults').querySelectorAll('.spot-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = state.byId.get(btn.dataset.rid);
        closeSpotlight();
        if (!r) return;
        // Jump straight to this reel in the 3D Mehrab gallery!
        state.customScope = null;
        state.mood = 'all';
        switchView('hall');
        const idx = state.reels.findIndex((x) => x.id === r.id);
        applyHallFilter(idx >= 0 ? idx : 0);
      });
    });
  }

  function bindSpotlight() {
    $('openSpotlightBtn').addEventListener('click', openSpotlight);
    $('spotlightCloseBtn').addEventListener('click', closeSpotlight);
    $('spotlightInput').addEventListener('input', renderSpotlightResults);
    $('spotlightClearBtn').addEventListener('click', () => {
      $('spotlightInput').value = '';
      renderSpotlightResults();
      $('spotlightInput').focus();
    });
    $('spotlightFilters').querySelectorAll('.spot-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        haptic('selection');
        state.spotFilter = chip.dataset.sf;
        $('spotlightFilters').querySelectorAll('.spot-chip').forEach((c) => c.classList.toggle('active', c === chip));
        renderSpotlightResults();
      });
    });
  }

  // ==================== NAVIGATION & TELEGRAM BACK BUTTON ====================
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
    document.querySelectorAll('.dock-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === viewName));

    if (viewName === 'hall' && state.hallList[state.hallIdx]) {
      const r = state.hallList[state.hallIdx];
      ambient.setPalette(r.aura, r.aura2);
    } else if (viewName === 'radif') {
      const m = (state.catalog.radif || [])[state.astroIdx];
      if (m) {
        const pal = MODE_AURA[m.id] || [[34, 68, 138], [218, 174, 86]];
        ambient.setPalette(pal[0], pal[1]);
      }
    } else if (viewName === 'fal') {
      ambient.setPalette([74, 46, 128], [238, 192, 92]);
    } else if (viewName === 'khalvat') {
      ambient.setPalette([28, 72, 114], [224, 178, 92]);
      renderFavs();
    }
    syncBackButton();
  }

  function syncBackButton() {
    if (!tg || !tg.BackButton) return;
    if (state.playerOpen || state.spotlightOpen || state.view !== 'hall' || state.customScope) {
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
  }

  function bindNavigation() {
    document.querySelectorAll('.dock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('selection');
        switchView(btn.dataset.view);
      });
    });

    $('brandHomeBtn').addEventListener('click', () => {
      haptic('selection');
      state.customScope = null;
      state.mood = 'all';
      switchView('hall');
      applyHallFilter(0);
    });

    $('radioShuffleBtn').addEventListener('click', () => {
      const playable = state.hallList.filter((r) => !!r.audioUrl);
      const src = playable.length ? playable : state.reels.filter((r) => !!r.audioUrl);
      if (!src.length) return showToast('اثری برای پخش رادیویی یافت نشد');
      const shuffled = src.slice().sort(() => Math.random() - 0.5);
      haptic('medium');
      showToast('رادیوی تصادفی خنیاگران روشن شد ✦');
      openPlayer(shuffled[0], shuffled, 0, true);
    });

    if (tg && tg.BackButton) {
      tg.BackButton.onClick(() => {
        if (state.spotlightOpen) return closeSpotlight();
        if (state.playerOpen) return closePlayer();
        if (state.customScope) {
          state.customScope = null;
          return applyHallFilter(0);
        }
        if (state.view !== 'hall') return switchView('hall');
      });
    }

    // Desktop keyboard support
    window.addEventListener('keydown', (e) => {
      if (state.spotlightOpen) {
        if (e.key === 'Escape') closeSpotlight();
        return;
      }
      if (state.playerOpen) {
        if (e.key === 'Escape') closePlayer();
        return;
      }
      if (state.view === 'hall') {
        if (e.key === 'ArrowLeft') goMehrab(1);
        if (e.key === 'ArrowRight') goMehrab(-1);
      }
    });
  }

  // ==================== DEEP LINK ROUTER ====================
  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const startParam =
      (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) ||
      params.get('startapp') ||
      params.get('tgWebAppStartParam') ||
      '';
    if (!startParam) return;

    const sp = startParam.trim();
    if (sp === 'fal') {
      switchView('fal');
    } else if (sp.startsWith('mode_')) {
      const mid = sp.slice(5);
      const idx = (state.catalog.radif || []).findIndex((m) => m.id === mid);
      if (idx >= 0) {
        switchView('radif');
        selectAstrolabeMode(idx);
      }
    } else {
      const reel = state.byId.get(sp.toUpperCase()) || state.byId.get(sp);
      if (reel) {
        const idx = state.reels.indexOf(reel);
        applyHallFilter(idx >= 0 ? idx : 0);
        setTimeout(() => openPlayer(reel, state.reels, idx, false, true), 450);
      }
    }
  }

  // ==================== BOOT ====================
  async function boot() {
    try {
      const resp = await fetch('data/catalog.json?v=2.1');
      const data = await resp.json();
      state.catalog = data;
      state.reels = data.reels || [];
      state.reels.forEach((r) => state.byId.set(r.id, r));
      (data.radif || []).forEach((m) => state.radifMap.set(m.id, m));

      loadFavs();
      bindMehrabGestures();
      bindAudioEvents();
      bindFalRitual();
      bindSpotlight();
      bindNavigation();
      renderPoetsAndArtists();
      initAstrolabe();
      applyHallFilter(0);
      handleDeepLink();

      // Dismiss cinematic splash gracefully
      setTimeout(() => {
        const sp = $('splashOverlay');
        if (sp) {
          sp.classList.add('fade-out');
          setTimeout(() => sp.remove(), 800);
        }
      }, 950);
    } catch (err) {
      console.error('Boot error:', err);
      const sp = $('splashOverlay');
      if (sp) sp.remove();
      showToast('خطا در بارگذاری گنجینه؛ صفحه را تازه کنید');
    }
  }

  boot();
})();
