/* ==========================================================================
   KHONIAGARAN — Spotify-Inspired Persian Classical Music Engine (v3.0)
   ========================================================================== */
(() => {
  'use strict';

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.setHeaderColor('#0e0e11');
      tg.setBackgroundColor('#0e0e11');
    } catch (_) {}
  }

  // ==================== HELPERS ====================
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

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const haptic = (kind = 'selection') => {
    try {
      const h = tg && tg.HapticFeedback;
      if (!h) return;
      if (kind === 'selection') h.selectionChanged();
      else if (kind === 'success') h.notificationOccurred('success');
      else h.impactOccurred(kind);
    } catch (_) {}
  };

  const $ = (id) => document.getElementById(id);

  let toastTimer = null;
  const showToast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  };

  // Authentic Spotify Genre Tile Jewel Colors for the 13 Modes of Persian Radif
  const MODE_COLORS = {
    homayoun: '#8d244d',
    bayat_tork: '#1d6f7a',
    dashti: '#275d73',
    shour: '#25438a',
    mahour: '#b56e1e',
    chahargah: '#a3312b',
    segah: '#50348c',
    afshari: '#7d243b',
    bayat_esfahan: '#176e75',
    nava: '#2c5e63',
    abuata: '#653585',
    bayat_kord: '#874124',
    rast_panjgah: '#8a5f1d',
  };

  // Iconic preferred album art keyword per Radif mode so every genre tile is unique!
  const MODE_HERO_PREF = {
    homayoun: 'بیداد',
    dastgah_nava: 'نوا',
    nava: 'چهره به چهره',
    dashti: 'گنبد مینا',
    shour: 'آتش زمانه',
    bayat_tork: 'آستان جانان',
    afshari: 'فریاد',
    chahargah: 'دستان',
    segah: 'عهد شباب',
    bayat_kord: 'مسند خورشید',
    mahour: 'صبوحی',
    abuata: 'عشق داند',
    bayat_esfahan: 'آیینه',
    rast_panjgah: 'راست',
  };

  function heroCoverForMode(modeId, usedCovers = null) {
    const pref = MODE_HERO_PREF[modeId];
    const modeReels = state.reels.filter((r) => (r.dastgahs || []).includes(modeId));
    if (pref) {
      const hit = modeReels.find((r) => (r.album || '').includes(pref) || (r.trackTitle || '').includes(pref));
      if (hit && (!usedCovers || !usedCovers.has(artOf(hit)))) {
        if (usedCovers) usedCovers.add(artOf(hit));
        return artOf(hit);
      }
    }
    // Prefer non-Golha studio/archive album covers that haven't been used yet
    for (const r of modeReels) {
      const c = artOf(r);
      if (usedCovers && usedCovers.has(c)) continue;
      if (c.includes('alb_it_') || (c.includes('alb_ia_') && !(r.album || '').includes('گل‌های تازه'))) {
        if (usedCovers) usedCovers.add(c);
        return c;
      }
    }
    for (const r of modeReels) {
      const c = artOf(r);
      if (!usedCovers || !usedCovers.has(c)) {
        if (usedCovers) usedCovers.add(c);
        return c;
      }
    }
    return modeReels.length ? artOf(modeReels[0]) : 'assets/logo.png?v=5';
  }
  const state = {
    catalog: null,
    poems: {},
    reels: [],
    byId: new Map(),
    radifMap: new Map(),
    artistMap: new Map(),
    poetMap: new Map(),
    compareGroups: [],
    compareMap: new Map(),
    tab: 'home',
    homeFilter: 'all',
    libFilter: 'all',
    collection: null, // { title, subtitle, kicker, cover, isRound, color, ids, modeObj, activeGusheh }
    favs: new Set(),
    recent: [], // array of reel IDs (most recent first)
    // Player
    npOpen: false,
    lmOpen: false,
    playingReel: null,
    contextName: 'گنجینهٔ خنیاگران',
    queue: [],
    isPlaying: false,
    wantPlay: false,
    shuffle: false,
    repeat: false,
    pendingSeek: null,
    scrubbing: false,
    scrubSec: 0,
    falReel: null,
    // v4.0 Spotify Micro-Polish state
    activeSheet: null, // 'sleep' | 'queue' | 'share'
    sleepMode: 'off', // 'off' | 'track' | number(min)
    sleepEndsAt: 0,
    sleepTick: null,
    sleepFading: false,
    lyricsFontIdx: 1, // 0=15px, 1=17.5px, 2=20.5px
    searchHist: [],
    resumeInfo: null, // { id, time, dur }
    shareTarget: null, // { reel, prefix, dataUrl, blob }
  };

  const artOf = (r) => (r && (r.albumCover || r.cover)) || 'assets/logo.png?v=5';
  const auraCss = (r, alpha = 1) => {
    const a = (r && r.aura) || [72, 54, 38];
    return `rgba(${a[0]}, ${a[1]}, ${a[2]}, ${alpha})`;
  };
  const modeNameOf = (r) => {
    if (!r || !r.dastgahs || !r.dastgahs.length) return 'آواز ایرانی';
    const m = state.radifMap.get(r.dastgahs[0]);
    return m ? m.nameFa : r.dastgahs[0];
  };
  const shortInst = (raw) =>
    String(raw || '')
      .split(/[،,؛;]/)
      .slice(0, 2)
      .join('، ')
      .trim();

  const shortModeName = (r) =>
    modeNameOf(r)
      .replace(/^دستگاه |^آواز /, '')
      .replace(/\s*\([^)]*\)/g, '')
      .trim();

  const shortAlbumLabel = (r) => {
    const raw = String((r && r.album) || '').trim();
    const cleaned = raw
      .replace(/^آلبومِ?\s*رسمیِ?\s*/u, '')
      .replace(/^اجرایِ?\s*(زنده|خصوصی)[^«]*«?/u, '')
      .replace(/^بزمِ?\s*خصوصیِ?\s*/u, '')
      .replace(/[«»]/g, '')
      .split(/[–—(•]/)[0]
      .trim();
    const base = cleaned.length > 22 ? cleaned.slice(0, 21).trim() + '…' : cleaned;
    const yr = r && r.year ? toFa(r.year) : '';
    return [base || 'آرشیو', yr].filter(Boolean).join(' • ');
  };

  function getCompareGroupForReel(reel) {
    if (!reel) return null;
    if (reel.compareGroupId && state.compareMap.has(reel.compareGroupId)) {
      return state.compareMap.get(reel.compareGroupId);
    }
    if (reel.altIds && reel.altIds.length) {
      const ids = [reel.id, ...reel.altIds].filter((id) => state.byId.has(id));
      if (ids.length >= 2) {
        return {
          id: reel.compareGroupId || `cmp_${reel.id.replace('-', '')}`,
          firstLine: reel.firstLine,
          poet: reel.poet,
          ids,
          dastgahs: [...new Set(ids.map((id) => (state.byId.get(id).dastgahs || [])[0]).filter(Boolean))],
          hasDistinctDastgah: new Set(ids.map((id) => (state.byId.get(id).dastgahs || [])[0]).filter(Boolean)).size >= 2,
        };
      }
    }
    return null;
  }

  function openCompareGroup(group, startReelId = null, autoPlay = true) {
    if (!group || !group.ids || !group.ids.length) return;
    const peers = group.ids.map((id) => state.byId.get(id)).filter(Boolean);
    if (!peers.length) return;
    const target = (startReelId && state.byId.get(startReelId)) || peers.find((x) => !!x.audioUrl) || peers[0];
    const ctx = group.hasDistinctDastgah ? 'مقایسهٔ یک بیت در چند دستگاه' : 'مقایسهٔ اجراهای یک بیت';
    playTrack(target, peers, ctx, autoPlay && !!target.audioUrl, true, true);
  }

  function shareComparison(group) {
    if (!group) return;
    const peers = (group.ids || []).map((id) => state.byId.get(id)).filter(Boolean);
    const bot = (state.catalog.brand && state.catalog.brand.telegramBot) || 'khoniagaran_bot';
    const link = `https://t.me/${bot}?startapp=${encodeURIComponent(group.id)}`;
    const modesStr = [...new Set(peers.map((r) => modeNameOf(r)))].join(' و ');
    const text = `⚖️ مقایسهٔ «${group.firstLine}»\nبا صدای محمدرضا شجریان در ${modesStr}\nدر تالار شنیداری خنیاگران:`;
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else if (navigator.share) navigator.share({ title: 'خنیاگران — مقایسهٔ آوازها', text, url: link }).catch(() => {});
    else {
      navigator.clipboard && navigator.clipboard.writeText(`${text}\n${link}`);
      showToast('لینک مقایسه کپی شد');
    }
  }

  function shortCalliLabel(name) {
    const s = String(name || '').trim();
    if (s.startsWith('ابوسعید')) return 'ابوسعید';
    if (s.startsWith('فروغی')) return 'فروغی';
    if (s.startsWith('فخرالدین')) return 'عراقی';
    if (s.startsWith('صفای')) return 'صفا';
    if (s.startsWith('طبیب')) return 'طبیب';
    if (s.startsWith('فرصت')) return 'فرصت';
    if (s.startsWith('علی‌اکبر')) return 'شیدا';
    if (s.length <= 12) return s;
    return s.split(' ')[0];
  }

  function buildTazhibMedallion(name, bgHex = '#1b3668', sizeCls = '') {
    const label = shortCalliLabel(name);
    return `
      <div class="sp-tazhib-medallion ${sizeCls}" style="--med-bg:${esc(bgHex)}">
        <svg class="sp-tazhib-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="54" stroke="rgba(242,206,126,0.38)" stroke-width="0.8" stroke-dasharray="2 3.5"/>
          <circle cx="60" cy="60" r="47" stroke="rgba(242,206,126,0.52)" stroke-width="0.9"/>
          <g stroke="rgba(242,206,126,0.24)" stroke-width="0.75">
            <polygon points="60,8 71,49 112,60 71,71 60,112 49,71 8,60 49,49"/>
            <polygon points="60,8 71,49 112,60 71,71 60,112 49,71 8,60 49,49" transform="rotate(22.5 60 60)"/>
            <polygon points="60,8 71,49 112,60 71,71 60,112 49,71 8,60 49,49" transform="rotate(45 60 60)"/>
            <polygon points="60,8 71,49 112,60 71,71 60,112 49,71 8,60 49,49" transform="rotate(67.5 60 60)"/>
          </g>
          <circle cx="60" cy="60" r="34" fill="rgba(8,10,18,0.44)" stroke="rgba(247,217,140,0.34)" stroke-width="0.7"/>
        </svg>
        <span class="sp-tazhib-name">${esc(label)}</span>
      </div>
    `;
  }

  function diversifyByCover(list, limit = 18) {
    // Interleave albums so identical album covers (e.g. Golhaye Tazeh) don't repeat side-by-side!
    const out = [];
    const rest = [];
    const seen = new Set();
    for (const r of list) {
      const key = artOf(r);
      const isGolha = (r.album || '').includes('گل‌های تازه');
      const bucketKey = isGolha ? 'golha_red' : key;
      if (!seen.has(bucketKey) && out.length < limit) {
        seen.add(bucketKey);
        out.push(r);
      } else {
        rest.push(r);
      }
    }
    for (const r of rest) {
      if (out.length >= limit) break;
      out.push(r);
    }
    return out;
  }

  // ==================== PERSISTENCE (Telegram CloudStorage + localStorage) ====================
  const FAV_KEY = 'khoniagaran_favs_v3';
  const REC_KEY = 'khoniagaran_recent_v3';
  const RESUME_KEY = 'khoniagaran_resume_v4';
  const SHIST_KEY = 'khoniagaran_shist_v4';
  const LFONT_KEY = 'khoniagaran_lfont_v4';
  const LYRICS_FONT_SIZES = [15, 17.5, 20.5];
  const QUICK_SEARCH_CHIPS = ['حافظ', 'لطفی', 'بیداد', 'مشکاتیان', 'همایون', 'سعدی', 'دشتی', 'مولانا'];

  function loadStorage() {
    try {
      const f = JSON.parse(localStorage.getItem(FAV_KEY) || localStorage.getItem('khoniagaran_favs_v2') || '[]');
      if (Array.isArray(f)) f.forEach((id) => state.favs.add(id));
      const rec = JSON.parse(localStorage.getItem(REC_KEY) || '[]');
      if (Array.isArray(rec)) state.recent = rec.slice(0, 30);
      const sh = JSON.parse(localStorage.getItem(SHIST_KEY) || '[]');
      if (Array.isArray(sh)) state.searchHist = sh.slice(0, 6);
      const res = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null');
      if (res && res.id && Number.isFinite(res.time)) state.resumeInfo = res;
      const rawLf = localStorage.getItem(LFONT_KEY);
      if (rawLf !== null) {
        const lf = Number(rawLf);
        if (Number.isInteger(lf) && lf >= 0 && lf < LYRICS_FONT_SIZES.length) state.lyricsFontIdx = lf;
      }
    } catch (_) {}
    applyLyricsFontSize();

    if (tg && tg.CloudStorage && tg.CloudStorage.getItems) {
      try {
        tg.CloudStorage.getItems([FAV_KEY, REC_KEY], (err, vals) => {
          if (err || !vals) return;
          try {
            if (vals[FAV_KEY]) JSON.parse(vals[FAV_KEY]).forEach((id) => state.favs.add(id));
            if (vals[REC_KEY]) {
              const arr = JSON.parse(vals[REC_KEY]);
              if (Array.isArray(arr) && arr.length) state.recent = arr.slice(0, 30);
            }
            syncFavUI();
            if (state.tab === 'library') renderLibrary();
          } catch (_) {}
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

  function recordRecent(id) {
    if (!id) return;
    state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 25);
    try { localStorage.setItem(REC_KEY, JSON.stringify(state.recent)); } catch (_) {}
    if (tg && tg.CloudStorage && tg.CloudStorage.setItem) {
      try { tg.CloudStorage.setItem(REC_KEY, JSON.stringify(state.recent)); } catch (_) {}
    }
  }

  function toggleFav(id) {
    if (!id) return;
    if (state.favs.has(id)) {
      state.favs.delete(id);
      showToast('از پسندیده‌ها حذف شد');
    } else {
      state.favs.add(id);
      showToast('به پسندیده‌ها اضافه شد ♥');
    }
    haptic('light');
    saveFavs();
    syncFavUI();
    if (state.tab === 'library') renderLibrary();
  }

  function syncFavUI() {
    const pid = state.playingReel && state.playingReel.id;
    $('npFavBtn').classList.toggle('faved', !!(pid && state.favs.has(pid)));
    $('miniBarFav').classList.toggle('faved', !!(pid && state.favs.has(pid)));
    document.querySelectorAll('.sp-track-fav[data-rid]').forEach((b) => {
      b.classList.toggle('faved', state.favs.has(b.dataset.rid));
    });
  }

  // ==================== TAB 1: SPOTIFY HOME ====================
  function renderHome() {
    const pls = state.catalog.playlists || [];
    const quick = $('homeQuickGrid');
    const shelves = $('homeShelves');

    // Top 6 Spotify Quick-Pick Tiles (Always crisp & one-tap!)
    const quickItems = [
      { kind: 'favs', title: 'پسندیده‌ها', favTile: true },
      ...pls.slice(1, 6).map((p) => ({ kind: 'pl', pl: p, title: p.title, cover: p.cover })),
    ];

    quick.innerHTML = quickItems
      .map((item, i) =>
        item.favTile
          ? `<button class="sp-quick-tile" data-qidx="${i}" type="button">
               <span class="sp-quick-fav-art">♥</span>
               <span class="sp-quick-title">${esc(item.title)}</span>
             </button>`
          : `<button class="sp-quick-tile" data-qidx="${i}" type="button">
               <img class="sp-quick-art" src="${esc(item.cover)}" alt="" loading="eager" />
               <span class="sp-quick-title">${esc(item.title)}</span>
             </button>`
      )
      .join('');

    quick.querySelectorAll('.sp-quick-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('light');
        const it = quickItems[Number(btn.dataset.qidx)];
        if (it.kind === 'favs') openFavoritesCollection();
        else openPlaylistCollection(it.pl);
      });
    });

    const f = state.homeFilter;
    const htmlParts = [];

    // Shelf 1: Curated Editorial Playlists
    if (f === 'all' || f === 'playlists') {
      htmlParts.push(`
        <section class="sp-shelf">
          <div class="sp-shelf-head">
            <span class="sp-shelf-title">دست‌چینِ خنیاگران</span>
            <span class="sp-shelf-more">${toFa(pls.length)} پلی‌لیست</span>
          </div>
          <div class="sp-shelf-row">
            ${pls.map((p, idx) => `
              <button class="sp-sq-card" data-plid="${esc(p.id)}" type="button">
                <div class="sp-sq-art-box">
                  <img src="${esc(p.cover)}" alt="" loading="${idx < 5 ? 'eager' : 'lazy'}" />
                  <div class="sp-ed-overlay">
                    <div class="sp-ed-brand">
                      <img src="assets/logo.png?v=5" alt="" />
                      <span class="sp-ed-tag">${toFa(p.ids.length)} اثر</span>
                    </div>
                    <div class="sp-ed-title">${esc(p.title)}</div>
                  </div>
                  <div class="sp-ed-bar" style="background:${esc(p.color)}"></div>
                </div>
                <div class="sp-card-title">${esc(p.title)}</div>
                <div class="sp-card-sub">${esc(p.subtitle)}</div>
              </button>
            `).join('')}
          </div>
        </section>
      `);
    }

    // Shelf 2: Latest Full-Audio Tracks (Diversified official album covers — Instant Tap-to-Play!)
    if (f === 'all' || f === 'audio') {
      const playable = state.reels.filter((r) => !!r.audioUrl && !r.isAltOnly);
      const list = f === 'audio' ? playable.slice(0, 30) : diversifyByCover(playable, 18);
      htmlParts.push(`
        <section class="sp-shelf">
          <div class="sp-shelf-head">
            <span class="sp-shelf-title">تازه‌ترین آثار با پخش کامل</span>
            <button class="sp-shelf-more" id="openAllAudioBtn" type="button">مشاهده همه (${toFa(playable.length)})</button>
          </div>
          <div class="sp-shelf-row">
            ${list.map((r, idx) => {
              const cmpG = getCompareGroupForReel(r);
              return `
              <button class="sp-sq-card" data-playrid="${esc(r.id)}" type="button">
                <div class="sp-sq-art-box">
                  <img src="${esc(artOf(r))}" alt="" loading="${idx < 5 ? 'eager' : 'lazy'}" />
                  ${cmpG ? `<span class="sp-sq-cmp-corner">⚖️ ${toFa(cmpG.ids.length)} اجرا</span>` : ''}
                  <span class="sp-audio-corner">▶</span>
                </div>
                <div class="sp-card-title">${esc(r.firstLine)}</div>
                <div class="sp-card-sub">${esc([modeNameOf(r), r.poet].filter(Boolean).join(' • '))}</div>
              </button>
            `;
            }).join('')}
          </div>
        </section>
      `);
    }

    // Shelf 3: Solo Musicians ONLY (ALL 28 WITH REAL VERIFIED PORTRAITS — Zero single faces for groups!)
    if (f === 'all' || f === 'artists') {
      const artists = (state.catalog.artists || []).filter((a) => !a.isGroup);
      htmlParts.push(`
        <section class="sp-shelf">
          <div class="sp-shelf-head">
            <span class="sp-shelf-title">همنوازانِ ماندگار</span>
            <span class="sp-shelf-more">${toFa(artists.length)} نوازنده</span>
          </div>
          <div class="sp-shelf-row">
            ${artists.map((a, idx) => `
              <button class="sp-circle-card" data-artist="${esc(a.name)}" type="button">
                <div class="sp-circle-img">
                  ${a.photo
                    ? `<img src="${esc(a.photo)}" alt="${esc(a.name)}" loading="${idx < 6 ? 'eager' : 'lazy'}" />`
                    : buildTazhibMedallion(a.name, a.medallionBg || '#25395e')}
                </div>
                <div class="sp-circle-name">${esc(a.name)}</div>
                <div class="sp-circle-role">${esc(a.role)} • ${toFa(a.count)}</div>
              </button>
            `).join('')}
          </div>
        </section>
      `);

      const groups = (state.catalog.artists || []).filter((a) => a.isGroup);
      if (groups.length) {
        htmlParts.push(`
          <section class="sp-shelf">
            <div class="sp-shelf-head">
              <span class="sp-shelf-title">گروه‌های موسیقی ماندگار</span>
              <span class="sp-shelf-more">${toFa(groups.length)} گروه</span>
            </div>
            <div class="sp-shelf-row">
              ${groups.map((g) => `
                <button class="sp-group-card" data-artist="${esc(g.name)}" type="button">
                  <div class="sp-group-img-box">
                    ${g.photo ? `<img src="${esc(g.photo)}" alt="${esc(g.name)}" loading="lazy" />` : buildTazhibMedallion(g.name, g.medallionBg || '#25395e')}
                    <div class="sp-group-scrim">
                      <span class="sp-group-title">${esc(g.name)}</span>
                      <span class="sp-group-cnt">${toFa(g.count)} اثر</span>
                    </div>
                  </div>
                </button>
              `).join('')}
            </div>
          </section>
        `);
      }
    }

    // Fal Promo Banner
    if (f === 'all') {
      htmlParts.push(`
        <button id="homeFalBanner" class="sp-fal-banner" type="button">
          <div>
            <div class="sp-fal-banner-title">فالِ آوازِ امروز</div>
            <div class="sp-fal-banner-sub">نیت کن تا بیتی با صدای محمدرضا شجریان برایت بگشاید</div>
          </div>
          <span class="sp-fal-banner-cta">نیت کن ✦</span>
        </button>
      `);
    }

    // Shelf 4: Poets (Illuminated Persian Tazhib Medallions for Classical Poets + Real Portraits for ALL Contemporary!)
    if (f === 'all' || f === 'artists') {
      const poets = state.catalog.poets || [];
      htmlParts.push(`
        <section class="sp-shelf">
          <div class="sp-shelf-head">
            <span class="sp-shelf-title">شاعرانِ آواز</span>
            <span class="sp-shelf-more">${toFa((state.catalog.poets || []).length)} شاعر</span>
          </div>
          <div class="sp-shelf-row">
            ${poets.map((p) => `
              <button class="sp-circle-card" data-poet="${esc(p.name)}" type="button">
                <div class="sp-circle-img">
                  ${p.photo
                    ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}" loading="lazy" />`
                    : buildTazhibMedallion(p.name, p.medallionBg || '#162c5e')}
                </div>
                <div class="sp-circle-name">${esc(p.name)}</div>
                <div class="sp-circle-role">${toFa(p.count)} آواز</div>
              </button>
            `).join('')}
          </div>
        </section>
      `);
    }

    // Signature Shelf: "یک بیت، چند آواز" (Comparative Multi-Dastgah Performances!)
    if (f === 'all' || f === 'audio' || f === 'compare') {
      const groups = state.compareGroups || [];
      if (groups.length) {
        const isFullTab = f === 'compare';
        const cardsHtml = groups.map((g) => {
          const peers = g.ids.map((id) => state.byId.get(id)).filter(Boolean);
          if (peers.length < 2) return '';
          const [a, b] = peers;
          const badgeTxt = g.hasDistinctDastgah
            ? `⚖️ ${toFa(g.dastgahs.length)} دستگاه`
            : `🎙 ${toFa(peers.length)} اجرا`;
          const modesHtml = peers
            .map((p) => `<span class="sp-comp-mode-pill">${esc(shortModeName(p))}${p.year ? ` (${toFa(p.year)})` : ''}</span>`)
            .join('<span class="sp-comp-mode-sep">⇄</span>');
          return `
            <button class="sp-comp-home-card" data-cmpgid="${esc(g.id)}" type="button">
              <div class="sp-comp-home-top">
                <div class="sp-comp-pair-imgs">
                  <img src="${esc(artOf(a))}" alt="" />
                  <span class="sp-comp-vs">⇄</span>
                  <img src="${esc(artOf(b))}" alt="" />
                </div>
                <span class="sp-comp-home-badge">${badgeTxt}</span>
              </div>
              <div class="sp-card-title">${esc(g.firstLine)}</div>
              <div class="sp-comp-home-modes">${modesHtml}</div>
            </button>
          `;
        }).join('');
        htmlParts.push(`
          <section class="sp-shelf">
            <div class="sp-shelf-head">
              <span class="sp-shelf-title">⚖️ یک بیت، چند آواز</span>
              <span class="sp-shelf-more">${toFa(groups.length)} بیت مشترک</span>
            </div>
            <div class="${isFullTab ? 'sp-comp-grid-list' : 'sp-shelf-row'}">
              ${cardsHtml}
            </div>
          </section>
        `);
      } else if (f === 'compare') {
        htmlParts.push('<div style="padding:36px 20px;text-align:center;color:var(--text-sub);font-size:13px">به‌زودی بیت‌های چنداجرایی در این بخش نمایش داده می‌شوند.</div>');
      }
    }

    shelves.innerHTML = htmlParts.join('');

    // Wire Home events
    const allAudioBtn = $('openAllAudioBtn');
    if (allAudioBtn && pls[0]) allAudioBtn.addEventListener('click', () => openPlaylistCollection(pls[0]));

    const falBan = $('homeFalBanner');
    if (falBan) falBan.addEventListener('click', () => { haptic('light'); switchTab('fal'); });

    shelves.querySelectorAll('[data-plid]').forEach((b) => {
      b.addEventListener('click', () => {
        const pl = pls.find((p) => p.id === b.dataset.plid);
        if (pl) openPlaylistCollection(pl);
      });
    });

    shelves.querySelectorAll('[data-playrid]').forEach((b) => {
      b.addEventListener('click', () => {
        const r = state.byId.get(b.dataset.playrid);
        const playable = state.reels.filter((x) => !!x.audioUrl);
        if (r) playTrack(r, playable, 'تازه‌ترین آثار گنجینه', true, false, true);
      });
    });

    shelves.querySelectorAll('[data-artist]').forEach((b) => {
      b.addEventListener('click', () => openArtistCollection(b.dataset.artist));
    });

    shelves.querySelectorAll('[data-poet]').forEach((b) => {
      b.addEventListener('click', () => openPoetCollection(b.dataset.poet));
    });

    shelves.querySelectorAll('[data-cmpgid]').forEach((b) => {
      b.addEventListener('click', () => {
        const g = state.compareMap.get(b.dataset.cmpgid);
        if (g) openCompareGroup(g, null, true);
      });
    });
  }

  // ==================== TAB 2: SEARCH & 13 RADIF SPOTIFY GENRE TILES ====================
  function renderRadifGenreGrid() {
    const modes = state.catalog.radif || [];
    const grid = $('radifGenreGrid');
    const used = new Set();
    grid.innerHTML = modes.map((m) => {
      const cover = heroCoverForMode(m.id, used);
      const col = MODE_COLORS[m.id] || '#3a466e';
      const cleanModeTitle = m.nameFa.replace(/^دستگاه |^آواز /, '').replace(/\s*\([^)]*\)/g, '').trim();
      return `
        <button class="sp-genre-tile" data-modeid="${esc(m.id)}" style="background:linear-gradient(135deg, ${col} 0%, #17171f 155%)" type="button">
          <div class="sp-genre-name">${esc(cleanModeTitle)}</div>
          <div class="sp-genre-count">${toFa(m.count)} آواز</div>
          <img class="sp-genre-art" src="${esc(cover)}" alt="" loading="lazy" />
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.sp-genre-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('light');
        const m = state.radifMap.get(btn.dataset.modeid);
        if (m) openModeCollection(m);
      });
    });
  }

  function renderSearchQuickChips() {
    const wrap = $('searchQuickWrap');
    if (!wrap) return;
    const hist = state.searchHist || [];
    const parts = [];
    if (hist.length) {
      parts.push(`
        <div class="sp-sq-label-row">
          <span>جستجوهای اخیر</span>
          <button id="clearSearchHistBtn" class="sp-sq-clear-hist" type="button">پاک کردن</button>
        </div>
        <div class="sp-sq-chips" style="margin-bottom:10px">
          ${hist.map((q) => `<button class="sp-sq-chip is-recent" data-sq="${esc(q)}" type="button">↺ ${esc(q)}</button>`).join('')}
        </div>
      `);
    }
    parts.push(`
      <div class="sp-sq-label-row"><span>پیشنهادهای سریع</span></div>
      <div class="sp-sq-chips">
        ${QUICK_SEARCH_CHIPS.map((q) => `<button class="sp-sq-chip" data-sq="${esc(q)}" type="button">${esc(q)}</button>`).join('')}
      </div>
    `);
    wrap.innerHTML = parts.join('');
    wrap.querySelectorAll('[data-sq]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('selection');
        $('searchInput').value = b.dataset.sq;
        renderSearchResults();
      });
    });
    const clr = $('clearSearchHistBtn');
    if (clr) {
      clr.addEventListener('click', () => {
        haptic('selection');
        state.searchHist = [];
        try { localStorage.removeItem(SHIST_KEY); } catch (_) {}
        renderSearchQuickChips();
      });
    }
  }

  function recordSearchQuery(raw) {
    const clean = String(raw || '').trim();
    if (clean.length < 2) return;
    state.searchHist = [clean, ...(state.searchHist || []).filter((x) => x !== clean)].slice(0, 6);
    try { localStorage.setItem(SHIST_KEY, JSON.stringify(state.searchHist)); } catch (_) {}
    renderSearchQuickChips();
  }

  function renderSearchResults() {
    const raw = $('searchInput').value;
    const q = normFa(raw);
    $('searchClearBtn').classList.toggle('hidden', !q);

    if (!q) {
      $('searchResultsWrap').classList.add('hidden');
      $('searchBrowseWrap').classList.remove('hidden');
      return;
    }

    $('searchBrowseWrap').classList.add('hidden');
    $('searchResultsWrap').classList.remove('hidden');

    const numMatch = normDigits(raw).replace(/نوای|شماره|av|-/gi, '').trim();
    const isSeqNum = /^\d{1,3}$/.test(numMatch);
    const seqTarget = isSeqNum ? Number(numMatch) : -1;

    const matchedArtists = (state.catalog.artists || []).filter((a) => normFa(`${a.name} ${a.role}`).includes(q)).slice(0, 4);
    const matchedPoets = (state.catalog.poets || []).filter((p) => normFa(p.name).includes(q)).slice(0, 3);
    const matchedReels = state.reels
      .filter((r) => {
        if (isSeqNum && (r.channelSeq === seqTarget || r.num === seqTarget)) return true;
        const seqStr = r.channelSeq ? `نوای ${r.channelSeq} شماره ${r.channelSeq} ${r.channelSeq}` : '';
        return normFa(`${r.id} ${r.num} ${seqStr} ${r.firstLine} ${(r.verseLines || []).join(' ')} ${r.poet} ${r.album} ${r.instrumentalists} ${modeNameOf(r)}`).includes(q);
      })
      .sort((a, b) => {
        const aExact = isSeqNum && a.channelSeq === seqTarget ? 2 : (isSeqNum && a.num === seqTarget ? 1 : 0);
        const bExact = isSeqNum && b.channelSeq === seqTarget ? 2 : (isSeqNum && b.num === seqTarget ? 1 : 0);
        if (bExact !== aExact) return bExact - aExact;
        return (b.audioUrl ? 1 : 0) - (a.audioUrl ? 1 : 0);
      });

    const parts = [];
    if (matchedArtists.length || matchedPoets.length) {
      parts.push('<div class="sp-search-group-title">هنرمندان و شاعران</div>');
      matchedArtists.forEach((a) => {
        parts.push(`
          <button class="sp-lib-row" data-sartist="${esc(a.name)}" type="button">
            <div class="sp-lib-thumb round">
              ${a.photo ? `<img src="${esc(a.photo)}" alt="" />` : buildTazhibMedallion(a.name, a.medallionBg || '#25395e', 'sm')}
            </div>
            <div>
              <div class="sp-lib-row-title">${esc(a.name)}</div>
              <div class="sp-lib-row-sub">${esc(a.role)} • ${toFa(a.count)} اثر</div>
            </div>
          </button>
        `);
      });
      matchedPoets.forEach((p) => {
        parts.push(`
          <button class="sp-lib-row" data-spoet="${esc(p.name)}" type="button">
            <div class="sp-lib-thumb round">
              ${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : buildTazhibMedallion(p.name, p.medallionBg || '#162c5e', 'sm')}
            </div>
            <div>
              <div class="sp-lib-row-title">${esc(p.name)}</div>
              <div class="sp-lib-row-sub">شاعر • ${toFa(p.count)} آواز</div>
            </div>
          </button>
        `);
      });
    }

    parts.push(`<div class="sp-search-group-title">آثار گنجینه (${toFa(matchedReels.length)})</div>`);
    if (!matchedReels.length) {
      parts.push('<div style="padding:28px 18px;text-align:center;color:var(--text-sub);font-size:13px">اثری با این عبارت پیدا نشد.</div>');
    } else {
      parts.push(`<div class="sp-track-list">${matchedReels.slice(0, 45).map((r) => buildTrackRowHtml(r)).join('')}</div>`);
    }

    const wrap = $('searchResultsWrap');
    wrap.innerHTML = parts.join('');
    bindTrackRowEvents(wrap, matchedReels, `نتایج جستجو: ${raw.trim()}`);
    wrap.querySelectorAll('[data-sartist]').forEach((b) => b.addEventListener('click', () => openArtistCollection(b.dataset.sartist)));
    wrap.querySelectorAll('[data-spoet]').forEach((b) => b.addEventListener('click', () => openPoetCollection(b.dataset.spoet)));
  }

  // ==================== COLLECTION / PLAYLIST / ARTIST / MODE VIEW ====================
  function openPlaylistCollection(pl) {
    openCollection({
      title: pl.title,
      subtitle: pl.subtitle,
      kicker: 'پلی‌لیستِ خنیاگران',
      cover: pl.cover,
      color: pl.color,
      ids: pl.ids,
    });
  }

  function openModeCollection(modeObj) {
    const list = state.reels
      .filter((r) => (r.dastgahs || []).includes(modeObj.id))
      .sort((a, b) => (b.audioUrl ? 1 : 0) - (a.audioUrl ? 1 : 0) || b.num - a.num);
    openCollection({
      title: modeObj.nameFa,
      subtitle: modeObj.note || '',
      kicker: 'ردیفِ موسیقی ایرانی',
      cover: heroCoverForMode(modeObj.id),
      color: MODE_COLORS[modeObj.id] || '#3a466e',
      ids: list.map((r) => r.id),
      modeObj,
      activeGusheh: 'all',
    });
  }

  function openArtistCollection(artistName) {
    const a = state.artistMap.get(artistName) || { name: artistName, role: 'نوازنده', photo: '' };
    const list = state.reels
      .filter((r) => (r.artists || []).includes(artistName))
      .sort((a1, b1) => (b1.audioUrl ? 1 : 0) - (a1.audioUrl ? 1 : 0) || b1.num - a1.num);
    openCollection({
      title: a.name,
      subtitle: a.isGroup
        ? `آثار مشترک ${a.name} با آواز محمدرضا شجریان`
        : `همنوازیِ ${a.role} با آواز محمدرضا شجریان در گنجینهٔ خنیاگران`,
      kicker: a.isGroup ? 'گروه موسیقی' : (a.role || 'هنرمند'),
      cover: a.photo || '',
      useTazhib: !a.photo,
      medallionBg: a.medallionBg || '#25395e',
      isRound: !a.isGroup,
      isWide: !!a.isGroup,
      color: a.medallionBg || '#5a4326',
      ids: list.map((r) => r.id),
    });
  }

  function openPoetCollection(poetName) {
    const p = state.poetMap.get(poetName) || { name: poetName, photo: '' };
    const list = state.reels
      .filter((r) => r.poet === poetName)
      .sort((a1, b1) => (b1.audioUrl ? 1 : 0) - (a1.audioUrl ? 1 : 0) || b1.num - a1.num);
    openCollection({
      title: p.name,
      subtitle: `اشعار ${p.name} با آواز محمدرضا شجریان`,
      kicker: p.classical ? 'شاعرِ کلاسیک' : 'شاعر',
      cover: p.photo || '',
      useTazhib: !p.photo,
      medallionBg: p.medallionBg || '#162c5e',
      isRound: true,
      color: p.medallionBg || '#5e2c44',
      ids: list.map((r) => r.id),
    });
  }

  function openFavoritesCollection() {
    const ids = state.reels.filter((r) => state.favs.has(r.id)).map((r) => r.id);
    openCollection({
      title: 'پسندیده‌های من',
      subtitle: ids.length ? 'خلوتِ شخصیِ آوازهای نشان‌شدهٔ تو' : 'هنوز اثری را نشان نکرده‌ای — روی قلب کنار هر آواز بزن',
      kicker: 'خلوت من',
      cover: '',
      isFavHero: true,
      color: '#6b2446',
      ids,
    });
  }

  function openRecentCollection() {
    const ids = state.recent.filter((id) => state.byId.has(id));
    openCollection({
      title: 'تازه‌شنیده‌ها',
      subtitle: ids.length ? 'آخرین آوازهایی که در خنیاگران شنیده‌ای' : 'هنوز اثری پخش نکرده‌ای',
      kicker: 'تاریخچهٔ شنیداری',
      cover: ids.length ? artOf(state.byId.get(ids[0])) : 'assets/logo.png?v=5',
      color: '#254a63',
      ids,
    });
  }

  function openCollection(cfg) {
    state.collection = cfg;
    const view = $('collectionView');
    view.classList.remove('hidden');
    $('colScroll').scrollTop = 0;

    $('colHero').style.background = `linear-gradient(180deg, ${cfg.color || '#5e4024'} 0%, rgba(14,14,17,0.96) 94%, #0e0e11 100%)`;
    $('colStickyTitle').textContent = cfg.kicker || '';
    $('colTitle').textContent = cfg.title;
    $('colSubtitle').textContent = cfg.subtitle || '';

    const coverBox = $('colCoverBox');
    coverBox.classList.toggle('is-round', !!cfg.isRound);
    coverBox.classList.toggle('is-wide', !!cfg.isWide);
    if (cfg.isFavHero) {
      coverBox.innerHTML = `<div style="width:100%;height:100%;display:grid;place-items:center;background:linear-gradient(135deg,#7a264d,#d9a441);font-size:74px;color:#fff">♥</div>`;
    } else if (cfg.useTazhib) {
      coverBox.innerHTML = buildTazhibMedallion(cfg.title, cfg.medallionBg || '#162c5e', 'lg');
    } else if (cfg.cover) {
      coverBox.innerHTML = `<img src="${esc(cfg.cover)}" alt="" style="object-position:${cfg.isRound ? 'center 22%' : 'center'}" />`;
    } else {
      coverBox.innerHTML = buildTazhibMedallion(cfg.title, '#162c5e', 'lg');
    }

    cfg.audioOnly = false;
    renderCollectionTracks();
    syncBackButton();
  }

  function renderCollectionTracks() {
    const cfg = state.collection;
    if (!cfg) return;

    // Optional Gusheh filter chips for Radif Modes
    const gRow = $('colGushehRow');
    if (cfg.modeObj && (cfg.modeObj.gushehs || []).some((g) => g.count > 0)) {
      const gs = cfg.modeObj.gushehs.filter((g) => g.count > 0);
      gRow.classList.remove('hidden');
      gRow.innerHTML =
        `<button class="sp-gusheh-chip${cfg.activeGusheh === 'all' ? ' active' : ''}" data-gid="all" type="button">همهٔ گوشه‌ها</button>` +
        gs.map((g) => `<button class="sp-gusheh-chip${cfg.activeGusheh === g.id ? ' active' : ''}" data-gid="${esc(g.id)}" type="button">${esc(g.nameFa)} (${toFa(g.count)})</button>`).join('');
      gRow.querySelectorAll('.sp-gusheh-chip').forEach((b) => {
        b.addEventListener('click', () => {
          haptic('selection');
          cfg.activeGusheh = b.dataset.gid;
          renderCollectionTracks();
        });
      });
    } else {
      gRow.classList.add('hidden');
    }

    let tracks = cfg.ids.map((id) => state.byId.get(id)).filter(Boolean);
    if (cfg.activeGusheh && cfg.activeGusheh !== 'all') {
      tracks = tracks.filter((r) => (r.gushehs || []).includes(cfg.activeGusheh));
    }

    const playable = tracks.filter((r) => !!r.audioUrl);
    $('colMetaCount').textContent = `${toFa(tracks.length)} اثر • ${toFa(playable.length)} پخش کامل`;

    const audioBtn = $('colAudioOnlyBtn');
    const hasMix = playable.length > 0 && playable.length < tracks.length;
    audioBtn.classList.toggle('hidden', !hasMix);
    audioBtn.classList.toggle('active', !!cfg.audioOnly);
    audioBtn.onclick = () => {
      haptic('selection');
      cfg.audioOnly = !cfg.audioOnly;
      renderCollectionTracks();
    };
    if (cfg.audioOnly) tracks = playable;

    // Historical Chronological Sort Toggle ("سیر تاریخی" 1350 -> 1390 vs default newest)
    const sortBtn = $('colSortBtn');
    if (sortBtn) {
      const datedCount = tracks.filter((r) => /^\d{4}/.test(normDigits(r.year || ''))).length;
      sortBtn.classList.toggle('hidden', tracks.length < 3 || datedCount < 2);
      sortBtn.classList.toggle('active', cfg.sortMode === 'chrono');
      sortBtn.textContent = cfg.sortMode === 'chrono' ? '🕰 سیر تاریخی ✓' : '🕰 سیر تاریخی';
      sortBtn.onclick = () => {
        haptic('selection');
        cfg.sortMode = cfg.sortMode === 'chrono' ? 'default' : 'chrono';
        renderCollectionTracks();
      };
      if (cfg.sortMode === 'chrono') {
        tracks = tracks.slice().sort((a, b) => {
          const ya = Number((normDigits(a.year || '').match(/\d{4}/) || ['9999'])[0]);
          const yb = Number((normDigits(b.year || '').match(/\d{4}/) || ['9999'])[0]);
          return ya - yb;
        });
      }
    }

    $('colPlayAllBtn').onclick = () => {
      if (!playable.length) return showToast('هنوز فایل صوتی کامل در این مجموعه ثبت نشده');
      haptic('medium');
      playTrack(playable[0], playable, cfg.title, true, false, true);
    };

    $('colShuffleBtn').onclick = () => {
      if (!playable.length) return showToast('اثری برای پخش تصادفی نیست');
      const shuffled = playable.slice().sort(() => Math.random() - 0.5);
      state.shuffle = true;
      $('npShuffleBtn').classList.add('active');
      haptic('medium');
      playTrack(shuffled[0], shuffled, cfg.title, true, false, true);
    };

    $('colShareBtn').onclick = () => {
      if (tracks[0]) shareReel(tracks[0], `${cfg.title} در گنجینهٔ خنیاگران:`);
    };

    const listEl = $('colTrackList');
    if (!tracks.length) {
      listEl.innerHTML = '<div style="padding:36px 20px;text-align:center;color:var(--text-sub);font-size:13px">این فهرست فعلاً خالی است.</div>';
      return;
    }

    listEl.innerHTML = tracks.map((r) => buildTrackRowHtml(r)).join('');
    bindTrackRowEvents(listEl, tracks, cfg.title);
  }

  function closeCollection() {
    state.collection = null;
    $('collectionView').classList.add('hidden');
    syncBackButton();
  }

  function buildTrackRowHtml(r) {
    const isActive = state.playingReel && state.playingReel.id === r.id;
    const isFaved = state.favs.has(r.id);
    const cmpG = getCompareGroupForReel(r);
    const subParts = [modeNameOf(r), r.poet, shortInst(r.instrumentalists)].filter(Boolean).join(' • ');
    return `
      <div class="sp-track-row${isActive ? ' is-playing' : ''}" data-rowrid="${esc(r.id)}">
        <div class="sp-track-art-wrap">
          <img src="${esc(artOf(r))}" alt="" loading="lazy" />
          ${isActive && state.isPlaying ? '<div class="sp-eq-overlay"><i></i><i></i><i></i></div>' : ''}
        </div>
        <div class="sp-track-body">
          <div class="sp-track-title">${esc(r.firstLine)}</div>
          <div class="sp-track-sub">
            ${r.audioUrl ? '<span class="sp-audio-tag">پخش کامل</span>' : ''}
            ${r.channelSeq ? `<span class="sp-seq-tag">نوای ${toFa(r.channelSeq)}</span>` : ''}
            ${cmpG ? `<span class="sp-cmp-badge">⚖️ ${toFa(cmpG.ids.length)} اجرا</span>` : ''}
            <span>${esc(subParts)}</span>
          </div>
        </div>
        <button class="sp-track-fav${isFaved ? ' faved' : ''}" data-rid="${esc(r.id)}" type="button" aria-label="پسندیدن">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 20.4s-7.5-4.7-9.4-9.1C1.1 7.8 3.2 4.5 6.8 4.5c2.1 0 3.7 1.1 5.2 2.8 1.5-1.7 3.1-2.8 5.2-2.8 3.6 0 5.7 3.3 4.2 6.8-1.9 4.4-9.4 9.1-9.4 9.1Z"/>
          </svg>
        </button>
      </div>
    `;
  }

  function bindTrackRowEvents(container, queueList, contextName) {
    container.querySelectorAll('.sp-track-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.sp-track-fav')) return;
        const r = state.byId.get(row.dataset.rowrid);
        if (!r) return;
        playTrack(r, queueList, contextName, !!r.audioUrl, false, true);
      });
    });
    container.querySelectorAll('.sp-track-fav').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFav(btn.dataset.rid);
      });
    });
  }

  function refreshActiveTrackHighlight() {
    document.querySelectorAll('.sp-track-row').forEach((row) => {
      const isCur = state.playingReel && row.dataset.rowrid === state.playingReel.id;
      row.classList.toggle('is-playing', !!isCur);
      const wrap = row.querySelector('.sp-track-art-wrap');
      const eq = wrap && wrap.querySelector('.sp-eq-overlay');
      if (isCur && state.isPlaying) {
        if (wrap && !eq) wrap.insertAdjacentHTML('beforeend', '<div class="sp-eq-overlay"><i></i><i></i><i></i></div>');
      } else if (eq) {
        eq.remove();
      }
    });
  }

  // ==================== TAB 3: YOUR LIBRARY (SPOTIFY STYLE) ====================
  function renderLibrary() {
    const f = state.libFilter;
    const pls = state.catalog.playlists || [];
    const artists = (state.catalog.artists || []).slice(0, 18);
    $('libStatsBadge').textContent = `${toFa(state.favs.size)} پسندیده • ${toFa(state.reels.length)} اثر`;

    const rows = [];
    if (f === 'all' || f === 'favs') {
      rows.push(`
        <button class="sp-lib-row" id="libFavsRow" type="button">
          <div class="sp-lib-thumb" style="background:linear-gradient(135deg,#6b2446,#d9a441);font-size:24px;color:#fff">♥</div>
          <div>
            <div class="sp-lib-row-title">پسندیده‌های من</div>
            <div class="sp-lib-row-sub">پلی‌لیست شخصی • ${toFa(state.favs.size)} آواز</div>
          </div>
        </button>
      `);
    }
    if (f === 'all' || f === 'recent') {
      const firstRec = state.recent.length ? state.byId.get(state.recent[0]) : null;
      rows.push(`
        <button class="sp-lib-row" id="libRecentRow" type="button">
          <div class="sp-lib-thumb" style="background:#20384a;font-size:22px;color:var(--gold-bright)">
            ${firstRec ? `<img src="${esc(artOf(firstRec))}" alt="" />` : '🕒'}
          </div>
          <div>
            <div class="sp-lib-row-title">تازه‌شنیده‌ها</div>
            <div class="sp-lib-row-sub">تاریخچهٔ پخش • ${toFa(state.recent.length)} آواز</div>
          </div>
        </button>
      `);
    }
    if (f === 'all' || f === 'playlists') {
      pls.forEach((p) => {
        rows.push(`
          <button class="sp-lib-row" data-lpl="${esc(p.id)}" type="button">
            <div class="sp-lib-thumb"><img src="${esc(p.cover)}" alt="" loading="lazy" /></div>
            <div>
              <div class="sp-lib-row-title">${esc(p.title)}</div>
              <div class="sp-lib-row-sub">پلی‌لیست خنیاگران • ${toFa(p.ids.length)} اثر</div>
            </div>
          </button>
        `);
      });
    }
    if (f === 'all' || f === 'artists') {
      artists.forEach((a) => {
        rows.push(`
          <button class="sp-lib-row" data-lart="${esc(a.name)}" type="button">
            <div class="sp-lib-thumb round">
              ${a.photo ? `<img src="${esc(a.photo)}" alt="" loading="lazy" />` : buildTazhibMedallion(a.name, a.medallionBg || '#25395e', 'sm')}
            </div>
            <div>
              <div class="sp-lib-row-title">${esc(a.name)}</div>
              <div class="sp-lib-row-sub">${esc(a.role)} • ${toFa(a.count)} اثر</div>
            </div>
          </button>
        `);
      });
    }

    const body = $('libraryBody');
    body.innerHTML = rows.join('');

    const favRow = $('libFavsRow');
    if (favRow) favRow.addEventListener('click', openFavoritesCollection);
    const recRow = $('libRecentRow');
    if (recRow) recRow.addEventListener('click', openRecentCollection);
    body.querySelectorAll('[data-lpl]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = pls.find((x) => x.id === b.dataset.lpl);
        if (p) openPlaylistCollection(p);
      });
    });
    body.querySelectorAll('[data-lart]').forEach((b) => {
      b.addEventListener('click', () => openArtistCollection(b.dataset.lart));
    });
  }

  // ==================== TAB 4: TACTILE FAL AVAZ ====================
  function bindFal() {
    const btn = $('falSealBtn');
    const ring = $('falRing');
    const CIRC = 603;
    let raf = null, holding = false, t0 = 0, lastTick = 0;

    function reset() {
      holding = false;
      btn.classList.remove('holding');
      ring.style.strokeDashoffset = String(CIRC);
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }

    function reveal() {
      reset();
      haptic('success');
      const pool = state.reels.filter((r) => r.audioUrl && ['حافظ', 'سعدی', 'مولانا', 'عطار'].includes(r.poet));
      const src = pool.length ? pool : state.reels;
      let pick = src[Math.floor(Math.random() * src.length)];
      if (state.falReel && src.length > 1 && pick.id === state.falReel.id) {
        pick = src[(src.indexOf(pick) + 1) % src.length];
      }
      state.falReel = pick;
      $('falCoverImg').src = artOf(pick);
      $('falBadge').textContent = [pick.poet, modeNameOf(pick)].filter(Boolean).join(' • ');
      const lines = (pick.verseLines && pick.verseLines.length ? pick.verseLines : [pick.firstLine]).slice(0, 2);
      $('falVerse').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
      $('falMeta').textContent = [pick.album, shortInst(pick.instrumentalists)].filter(Boolean).join(' — ');
      $('falRitualBox').classList.add('hidden');
      $('falResultBox').classList.remove('hidden');
    }

    function step(ts) {
      if (!holding) return;
      const el = ts - t0;
      const pct = Math.min(1, el / 900);
      ring.style.strokeDashoffset = String(CIRC * (1 - pct));
      if (el - lastTick > 240) { lastTick = el; haptic(pct > 0.6 ? 'medium' : 'light'); }
      if (pct >= 1) reveal();
      else raf = requestAnimationFrame(step);
    }

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      holding = true;
      btn.classList.add('holding');
      t0 = performance.now();
      lastTick = 0;
      haptic('light');
      raf = requestAnimationFrame(step);
    });

    const release = () => {
      if (!holding) return;
      const el = performance.now() - t0;
      if (el < 320) {
        const s0 = performance.now();
        const finish = (now) => {
          const p = Math.min(1, (el + (now - s0)) / (el + 380));
          ring.style.strokeDashoffset = String(CIRC * (1 - p));
          if (p >= 1) reveal();
          else raf = requestAnimationFrame(finish);
        };
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(finish);
      } else {
        reset();
      }
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', reset);

    $('falPlayBtn').addEventListener('click', () => {
      if (state.falReel) playTrack(state.falReel, [state.falReel], 'فالِ آواز', !!state.falReel.audioUrl, true, true);
    });
    $('falShareBtn').addEventListener('click', () => {
      if (state.falReel) openShareSheet(state.falReel, 'فالِ آواز من در گنجینهٔ خنیاگران:');
    });
    $('falAgainBtn').addEventListener('click', () => {
      haptic('selection');
      $('falResultBox').classList.add('hidden');
      $('falRitualBox').classList.remove('hidden');
      reset();
    });
  }

  // ==================== SPOTIFY NOW PLAYING & STICKY MINI BAR ====================
  const audio = $('mainAudio');

  function playTrack(reel, queue = [], ctxName = 'گنجینهٔ خنیاگران', autoPlay = true, jumpToVerse = false, openSheet = true) {
    if (!reel) return;
    haptic('light');

    const same = state.playingReel && state.playingReel.id === reel.id;
    state.playingReel = reel;
    state.contextName = ctxName || 'گنجینهٔ خنیاگران';
    if (queue && queue.length) state.queue = queue.slice();
    else if (!state.queue.length) state.queue = [reel];

    recordRecent(reel.id);

    // Update Home top wash & Now Playing dynamic Spotify color gradient!
    const a = reel.aura || [82, 54, 34];
    const rDark = Math.round(a[0] * 0.42), gDark = Math.round(a[1] * 0.42), bDark = Math.round(a[2] * 0.42);
    $('homeAuraWash').style.background = `linear-gradient(180deg, rgba(${a[0]},${a[1]},${a[2]},0.48) 0%, rgba(14,14,17,0) 100%)`;
    $('npBgGrad').style.background = `linear-gradient(180deg, rgb(${a[0]},${a[1]},${a[2]}) 0%, rgb(${rDark},${gDark},${bDark}) 46%, #0e0e11 100%)`;
    $('npLyricsCard').style.background = `linear-gradient(145deg, rgb(${Math.min(255, Math.round(a[0] * 0.85))}, ${Math.min(255, Math.round(a[1] * 0.85))}, ${Math.min(255, Math.round(a[2] * 0.85))}), rgb(${rDark}, ${gDark}, ${bDark}))`;
    $('lyricsModal').style.background = `linear-gradient(180deg, rgb(${Math.min(255, Math.round(a[0] * 0.88))}, ${Math.min(255, Math.round(a[1] * 0.88))}, ${Math.min(255, Math.round(a[2] * 0.88))}) 0%, rgb(${rDark}, ${gDark}, ${bDark}) 65%, #111116 100%)`;
    $('miniBar').style.background = `rgb(${Math.max(28, rDark)}, ${Math.max(26, gDark)}, ${Math.max(30, bDark)})`;

    // Populate Now Playing UI
    $('npContextName').textContent = state.contextName;
    $('npArtImg').src = artOf(reel);
    $('npTitle').textContent = reel.firstLine || reel.title;
    $('npSubtitle').textContent = [reel.vocalist, modeNameOf(reel), reel.poet].filter(Boolean).join(' • ');

    // Lyrics Card (Full Complete Poem with internal scroll + featured couplet bookmark!)
    renderLyricsForReel(reel);

    // Credits Card
    const creds = [];
    if (reel.album) creds.push(['آلبوم / اثر', reel.album]);
    if (reel.year) creds.push(['سال اجرا', toFa(reel.year)]);
    creds.push(['دستگاه / آواز', modeNameOf(reel)]);
    if (reel.instrumentalists) creds.push(['همنوازان', reel.instrumentalists]);
    $('npCreditsList').innerHTML = creds
      .map(([k, v]) => `<div class="sp-cred-row"><span class="sp-cred-k">${k}:</span><span>${esc(v)}</span></div>`)
      .join('');

    // Clickable Artist Pills inside Credits Card (real photos!)
    const artChips = (reel.artists || []).map((name) => {
      const obj = state.artistMap.get(name);
      return `<button class="sp-artist-pill" data-npart="${esc(name)}" type="button">${obj && obj.photo ? `<img src="${esc(obj.photo)}" alt="" />` : ''}<span>${esc(name)}</span></button>`;
    });
    if (reel.poet) {
      const po = state.poetMap.get(reel.poet);
      artChips.push(`<button class="sp-artist-pill" data-nppoet="${esc(reel.poet)}" type="button">${po && po.photo ? `<img src="${esc(po.photo)}" alt="" />` : ''}<span>${esc(reel.poet)}</span></button>`);
    }
    $('npArtistChips').innerHTML = artChips.join('');
    $('npArtistChips').querySelectorAll('[data-npart]').forEach((b) => {
      b.addEventListener('click', () => { closeNowPlaying(); openArtistCollection(b.dataset.npart); });
    });
    $('npArtistChips').querySelectorAll('[data-nppoet]').forEach((b) => {
      b.addEventListener('click', () => { closeNowPlaying(); openPoetCollection(b.dataset.nppoet); });
    });

    // LIVE A/B SWITCHER DOCK + "تفاوت اجراها در یک نگاه" MINI-TABLE
    const cmpGroup = getCompareGroupForReel(reel);
    const cmpPeers = cmpGroup ? cmpGroup.ids.map((id) => state.byId.get(id)).filter(Boolean) : [];
    const abDock = $('npCompareDock');
    if (cmpPeers.length >= 2) {
      abDock.classList.remove('hidden');
      $('npCompareCount').textContent = cmpGroup.hasDistinctDastgah
        ? `${toFa(cmpGroup.dastgahs.length)} دستگاه`
        : `${toFa(cmpPeers.length)} اجرا`;

      $('npCompareTabs').innerHTML = cmpPeers.map((p) => {
        const isCur = p.id === reel.id;
        return `
          <button class="sp-ab-tab${isCur ? ' active' : ''}" data-abid="${esc(p.id)}" role="tab" aria-selected="${isCur}" type="button">
            <div class="sp-ab-tab-top">
              <span class="sp-ab-tab-mode">${esc(shortModeName(p))}${p.audioUrl ? ' 🎧' : ''}</span>
              <span class="sp-ab-tab-dot"></span>
            </div>
            <div class="sp-ab-tab-sub">${esc(shortAlbumLabel(p))}</div>
          </button>
        `;
      }).join('');

      const switchToPeer = (targetId) => {
        const target = state.byId.get(targetId);
        if (!target) return;
        haptic('medium');
        if (target.id === reel.id) {
          if (target.audioUrl) {
            state.wantPlay = true;
            if (target.verseStartSec != null) seekTo(target.verseStartSec);
            audio.play().catch(() => {});
          }
          return;
        }
        const frame = $('npArtFrame');
        frame.classList.remove('is-switching');
        void frame.offsetWidth;
        frame.classList.add('is-switching');
        const ctx = cmpGroup.hasDistinctDastgah ? 'مقایسهٔ یک بیت در چند دستگاه' : 'مقایسهٔ اجراهای یک بیت';
        playTrack(target, cmpPeers, ctx, !!target.audioUrl, true, true);
        showToast(`تغییر به ${modeNameOf(target)} • ${shortAlbumLabel(target)}`);
      };

      $('npCompareTabs').querySelectorAll('[data-abid]').forEach((b) => {
        b.addEventListener('click', () => switchToPeer(b.dataset.abid));
      });

      // Upgrade bottom card to "تفاوت اجراها در یک نگاه" comparison mini-table
      $('npCompCard').classList.remove('hidden');
      $('npCompShareBtn').onclick = () => shareComparison(cmpGroup);
      $('npCompList').innerHTML = cmpPeers.map((p) => {
        const isCur = p.id === reel.id;
        const albClean = [p.album || p.title, p.year && !(p.album || '').includes(toFa(p.year)) && !(p.album || '').includes(String(p.year)) ? `(${toFa(p.year)})` : ''].filter(Boolean).join(' ');
        return `
          <button class="sp-comp-row-card${isCur ? ' is-current' : ''}" data-compid="${esc(p.id)}" type="button">
            <div class="sp-comp-row-head">
              <img src="${esc(artOf(p))}" alt="" />
              <div class="sp-comp-row-titles">
                <div class="sp-comp-row-mode">
                  <span>${esc(modeNameOf(p))}</span>
                  ${isCur ? '<span class="sp-comp-live-pill">در حال پخش</span>' : ''}
                </div>
              </div>
              ${!isCur ? `<span class="sp-comp-switch-pill">${p.audioUrl ? '▶ بشنو' : 'مشاهده'}</span>` : ''}
            </div>
            <div class="sp-comp-row-grid">
              <span class="sp-comp-k">آلبوم / سال:</span>
              <span class="sp-comp-v">${esc(albClean || 'آرشیو خنیاگران')}</span>
              <span class="sp-comp-k">همنوازان:</span>
              <span class="sp-comp-v">${esc(p.instrumentalists || 'آواز اصیل ایرانی')}</span>
              <span class="sp-comp-k">پخش کامل:</span>
              <span class="sp-comp-v">${p.audioUrl ? `دارد${p.verseStartSec != null ? ` • شروع بیت در ${fmtTime(p.verseStartSec)}` : ''}` : 'در حال تکمیل آرشیو'}</span>
              ${p.comparisonNote ? `<span class="sp-comp-k">تفاوت اجرا:</span><span class="sp-comp-v">${esc(p.comparisonNote)}</span>` : ''}
            </div>
          </button>
        `;
      }).join('');
      $('npCompList').querySelectorAll('[data-compid]').forEach((b) => {
        b.addEventListener('click', () => switchToPeer(b.dataset.compid));
      });
    } else {
      abDock.classList.add('hidden');
      $('npCompCard').classList.add('hidden');
    }

    // Channel & Share links (for audio-only alt performances, link to paired Reel's Telegram post if available!)
    const pairedMsgId = reel.telegramMsgId || (cmpPeers.find((p) => p.telegramMsgId) || {}).telegramMsgId;
    const openCh = () => {
      const ch = (state.catalog.brand && state.catalog.brand.telegramChannel) || 'khoniaagaran';
      const url = pairedMsgId ? `https://t.me/${ch}/${pairedMsgId}` : `https://t.me/${ch}`;
      if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
      else window.open(url, '_blank');
    };
    $('npChannelBtn').textContent = pairedMsgId ? (reel.isAltOnly ? '🎬 ریلز این بیت' : '🎬 ریلز در کانال') : '📢 کانال خنیاگران';
    $('npChannelBtn').onclick = openCh;
    $('npChannelBtnAlt').onclick = openCh;
    $('npShareBtn').onclick = () => openShareSheet(reel);
    $('npShareLyricsBtn').onclick = () => openShareSheet(reel, 'بیت برگزیده از گنجینهٔ خنیاگران:');
    updateMediaSession(reel);

    // Audio wiring
    if (reel.audioUrl) {
      $('npAudioControls').classList.remove('hidden');
      $('npNoAudioBox').classList.add('hidden');
      if (reel.verseStartSec != null) {
        $('npJumpVerseBtn').classList.remove('hidden');
        $('npJumpVerseTime').textContent = `(${fmtTime(reel.verseStartSec)})`;
      } else {
        $('npJumpVerseBtn').classList.add('hidden');
      }

      state.wantPlay = !!autoPlay;
      const targetStart = jumpToVerse && reel.verseStartSec != null ? reel.verseStartSec : null;

      if (!same || audio.src !== reel.audioUrl) {
        state.pendingSeek = targetStart;
        audio.src = reel.audioUrl;
        audio.load();
        $('npStatusTxt').textContent = autoPlay ? (targetStart != null ? 'در حال پرش به شروع بیت…' : 'در حال بارگذاری…') : '';
        updateSeekUI(targetStart || 0, reel.trackLengthSec || 0);
        if (autoPlay) {
          audio.play().catch(() => {
            if (audio.readyState === 0) return; // Will resume cleanly on loadedmetadata/seeked/canplay!
            $('npStatusTxt').textContent = 'برای پخش، دکمهٔ ▶ را بزنید';
          });
        }
      } else if (targetStart != null) {
        seekTo(targetStart);
        if (autoPlay) audio.play().catch(() => {});
      } else if (autoPlay && audio.paused) {
        audio.play().catch(() => {});
      }
    } else {
      $('npAudioControls').classList.add('hidden');
      $('npNoAudioBox').classList.remove('hidden');
    }

    // Mini Bar populate
    $('miniBarArt').src = artOf(reel);
    $('miniBarTitle').textContent = reel.firstLine;
    $('miniBarSub').textContent = `${modeNameOf(reel)} • ${reel.poet || reel.vocalist}`;

    syncFavUI();
    refreshActiveTrackHighlight();
    if (openSheet) openNowPlaying();
    else updateMiniBarVisibility();
  }

  function buildCoupletsHtml(couplets, featuredIdx) {
    return couplets
      .map((c, idx) => {
        const isFeat = idx === featuredIdx && couplets.length > 1;
        const h1 = c[0] ? `<div class="sp-hem-1">${esc(c[0])}</div>` : '';
        const h2 = c[1] ? `<div class="sp-hem-2">${esc(c[1])}</div>` : '';
        return `<div class="sp-couplet${isFeat ? ' is-featured' : ''}" data-cidx="${idx}">${h1}${h2}</div>`;
      })
      .join('');
  }

  function renderLyricsForReel(reel) {
    const poem = state.poems && state.poems[reel.id];
    const fallbackLines = reel.verseLines && reel.verseLines.length ? reel.verseLines : [reel.firstLine];
    const couplets = poem && poem.c && poem.c.length ? poem.c : [fallbackLines];
    const featuredIdx = poem && typeof poem.f === 'number' ? poem.f : 0;
    const isFull = couplets.length > 1;

    $('npLyricsHeading').textContent = isFull ? 'متن کامل شعر' : 'متن شعر';
    const numEl = $('npLyricsPoemNum');
    if (poem && poem.t) {
      numEl.textContent = toFa(poem.t);
      numEl.classList.remove('hidden');
    } else {
      numEl.classList.add('hidden');
    }

    const html = buildCoupletsHtml(couplets, featuredIdx);
    $('npLyricsBody').innerHTML = html;
    $('lmBody').innerHTML = html;

    const sc = $('npLyricsScroll');
    sc.classList.toggle('has-scroll', couplets.length >= 4);
    sc.scrollTop = 0;

    const poetMeta = [reel.poet ? `شعر: ${reel.poet}` : '', isFull ? `(${toFa(couplets.length)} بیت)` : ''].filter(Boolean).join('  ');
    $('npLyricsPoet').textContent = poetMeta;

    const jumpBtn = $('npScrollFeaturedBtn');
    jumpBtn.classList.toggle('hidden', !(isFull && featuredIdx > 0));
    jumpBtn.onclick = () => {
      haptic('selection');
      const target = sc.querySelector(`.sp-couplet[data-cidx="${featuredIdx}"]`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    // Full-Screen Lyrics Modal metadata
    $('lmTitle').textContent = reel.firstLine || 'متن کامل شعر';
    $('lmSub').textContent = [reel.poet, poem && poem.t ? toFa(poem.t) : modeNameOf(reel)].filter(Boolean).join(' • ');
    $('lmJumpVerseBtn').classList.toggle('hidden', !(reel.audioUrl && reel.verseStartSec != null));
    $('lmAudioDock').classList.toggle('hidden', !reel.audioUrl);
  }

  function syncTelegramSwipes() {
    if (!tg) return;
    try {
      if (state.npOpen || state.lmOpen || state.activeSheet) {
        if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
      } else {
        if (tg.enableVerticalSwipes) tg.enableVerticalSwipes();
      }
    } catch (_) {}
  }

  function openLyricsModal() {
    haptic('light');
    state.lmOpen = true;
    $('lyricsModal').classList.remove('hidden');
    $('lmScroll').scrollTop = 0;
    syncTelegramSwipes();
    syncBackButton();
  }

  function closeLyricsModal() {
    state.lmOpen = false;
    $('lyricsModal').classList.add('hidden');
    syncTelegramSwipes();
    syncBackButton();
  }

  function openNowPlaying() {
    state.npOpen = true;
    const np = $('nowPlaying');
    np.style.transform = '';
    np.classList.remove('hidden');
    $('npScroll').scrollTop = 0;
    updateMiniBarVisibility();
    syncTelegramSwipes();
    syncBackButton();
  }

  function closeNowPlaying() {
    state.npOpen = false;
    const np = $('nowPlaying');
    np.style.transform = '';
    np.classList.add('hidden');
    updateMiniBarVisibility();
    syncTelegramSwipes();
    syncBackButton();
  }

  function updateMiniBarVisibility() {
    const show = !!(state.playingReel && state.playingReel.audioUrl && !state.npOpen);
    $('miniBar').classList.toggle('hidden', !show);
  }

  function getCurrentDuration() {
    return Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : (state.playingReel && state.playingReel.trackLengthSec) || 0;
  }

  function seekTo(sec) {
    const dur = getCurrentDuration();
    const clamped = Math.max(0, dur ? Math.min(sec, Math.max(0, dur - 0.4)) : sec);
    if (audio.readyState >= 1) {
      audio.currentTime = clamped;
      state.pendingSeek = null;
    } else {
      state.pendingSeek = clamped;
    }
    updateSeekUI(clamped, dur);
  }

  function seekBy(deltaSec, btnEl = null, kickCls = '') {
    const dur = getCurrentDuration();
    const baseCur = state.pendingSeek != null ? state.pendingSeek : (audio.currentTime || 0);
    const target = Math.max(0, dur ? Math.min(baseCur + deltaSec, Math.max(0, dur - 0.4)) : Math.max(0, baseCur + deltaSec));
    haptic('light');
    seekTo(target);
    if (btnEl && kickCls) {
      btnEl.classList.remove(kickCls);
      void btnEl.offsetWidth;
      btnEl.classList.add(kickCls);
      setTimeout(() => btnEl.classList.remove(kickCls), 220);
    }
  }

  function updateBufferUI() {
    const bufEl = $('npSeekBuf');
    if (!bufEl) return;
    const dur = getCurrentDuration();
    if (!dur || !audio.buffered || !audio.buffered.length) {
      bufEl.style.width = '0%';
      return;
    }
    try {
      const end = audio.buffered.end(audio.buffered.length - 1);
      bufEl.style.width = `${Math.max(0, Math.min(100, (end / dur) * 100))}%`;
    } catch (_) {}
  }

  function updateSeekUI(cur, dur) {
    const pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
    $('npSeekFill').style.width = `${pct}%`;
    $('npSeekThumb').style.left = `${pct}%`;
    $('miniBarProgress').style.width = `${pct}%`;
    $('lmProgFill').style.width = `${pct}%`;
    const lmThumb = $('lmSeekThumb');
    if (lmThumb) lmThumb.style.left = `${pct}%`;
    $('npTimeCur').textContent = fmtTime(cur);
    $('lmTime').textContent = fmtTime(cur);
    if (dur > 0) $('npTimeDur').textContent = fmtTime(dur);

    const beacon = $('npVerseBeacon');
    const vs = state.playingReel && state.playingReel.verseStartSec;
    if (vs != null && dur > 0 && vs <= dur) {
      beacon.classList.remove('hidden');
      beacon.style.left = `${(vs / dur) * 100}%`;
    } else {
      beacon.classList.add('hidden');
    }
  }

  function setPlayVisuals(playing) {
    state.isPlaying = playing;
    $('npPlayIcon').textContent = playing ? '❚❚' : '▶';
    $('miniBarPlay').textContent = playing ? '❚❚' : '▶';
    $('lmPlayBtn').textContent = playing ? '❚❚' : '▶';
    $('npArtFrame').classList.toggle('paused', !playing);
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
        if (playing && state.playingReel) updateMediaSession(state.playingReel);
      } catch (_) {}
    }
    refreshActiveTrackHighlight();
  }

  function stepQueue(delta) {
    const playable = state.queue.filter((r) => !!r.audioUrl);
    if (!playable.length) return;
    let next;
    if (state.shuffle && playable.length > 1) {
      next = playable[Math.floor(Math.random() * playable.length)];
    } else {
      const idx = state.playingReel ? playable.findIndex((r) => r.id === state.playingReel.id) : 0;
      next = playable[(idx + delta + playable.length) % playable.length];
    }
    playTrack(next, playable, state.contextName, true, false, state.npOpen);
  }

  function bindAudio() {
    const resumeIfWanted = () => {
      if (state.wantPlay && audio.paused && state.pendingSeek == null) {
        audio.play().catch(() => {
          $('npStatusTxt').textContent = 'برای پخش، دکمهٔ ▶ را بزنید';
        });
      }
    };
    audio.addEventListener('loadedmetadata', () => {
      if (state.pendingSeek != null) {
        const target = Math.min(state.pendingSeek, Math.max(0, audio.duration - 1));
        state.pendingSeek = null;
        audio.currentTime = target;
        updateSeekUI(target, audio.duration);
        if (state.wantPlay) {
          audio.play().catch(() => {});
        }
      } else {
        $('npStatusTxt').textContent = '';
        updateSeekUI(audio.currentTime, audio.duration);
        resumeIfWanted();
      }
    });
    audio.addEventListener('seeked', () => {
      if (state.wantPlay && audio.paused) {
        audio.play().catch(() => {
          $('npStatusTxt').textContent = 'برای پخش، دکمهٔ ▶ را بزنید';
        });
      }
    });
    audio.addEventListener('canplay', resumeIfWanted);
    audio.addEventListener('play', () => {
      if (state.playingReel) updateMediaSession(state.playingReel);
    });
    audio.addEventListener('playing', () => { $('npStatusTxt').textContent = ''; setPlayVisuals(true); });
    audio.addEventListener('waiting', () => { $('npStatusTxt').textContent = 'در حال دریافت صوت…'; });
    audio.addEventListener('pause', () => setPlayVisuals(false));
    audio.addEventListener('error', () => { $('npStatusTxt').textContent = 'خطا در اتصال صوتی'; setPlayVisuals(false); });
    let lastResumeSave = 0;
    audio.addEventListener('progress', updateBufferUI);
    audio.addEventListener('loadeddata', updateBufferUI);
    audio.addEventListener('timeupdate', () => {
      if (state.scrubbing) return; // Never fight user's finger while dragging!
      const dur = getCurrentDuration();
      updateSeekUI(audio.currentTime, dur);
      updateMediaPositionState(audio.currentTime, dur);
      const now = Date.now();
      if (now - lastResumeSave > 4000) {
        lastResumeSave = now;
        saveResumeProgress();
      }
    });
    audio.addEventListener('pause', () => {
      setPlayVisuals(false);
      saveResumeProgress();
    });
    window.addEventListener('pagehide', saveResumeProgress);
    audio.addEventListener('ended', () => {
      clearResumeProgress();
      if (state.sleepMode === 'track') {
        state.wantPlay = false;
        cancelSleepTimer(false);
        setPlayVisuals(false);
        showToast('🌙 تایمر خواب • پخش در پایان اثر متوقف شد');
        return;
      }
      if (state.repeat) { seekTo(0); audio.play().catch(() => {}); }
      else stepQueue(1);
    });

    $('npCloseBtn').addEventListener('click', closeNowPlaying);
    $('npFavBtn').addEventListener('click', () => state.playingReel && toggleFav(state.playingReel.id));
    $('miniBarFav').addEventListener('click', (e) => { e.stopPropagation(); state.playingReel && toggleFav(state.playingReel.id); });
    $('miniBarOpen').addEventListener('click', openNowPlaying);

    const togglePlay = () => {
      haptic('light');
      if (audio.paused) {
        state.wantPlay = true;
        audio.play().catch(() => {});
      } else {
        state.wantPlay = false;
        audio.pause();
      }
    };
    $('npPlayBtn').addEventListener('click', togglePlay);
    $('miniBarPlay').addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });
    $('lmPlayBtn').addEventListener('click', togglePlay);
    $('npExpandLyricsBtn').addEventListener('click', openLyricsModal);
    $('lmCloseBtn').addEventListener('click', closeLyricsModal);
    $('lmShareBtn').addEventListener('click', () => state.playingReel && openShareSheet(state.playingReel, 'شعر برگزیده از گنجینهٔ خنیاگران:'));
    if ($('lmFontDecBtn')) $('lmFontDecBtn').addEventListener('click', () => stepLyricsFontSize(-1));
    if ($('lmFontIncBtn')) $('lmFontIncBtn').addEventListener('click', () => stepLyricsFontSize(1));
    if ($('npSleepBtn')) $('npSleepBtn').addEventListener('click', openSleepSheet);
    if ($('npQueueBtn')) $('npQueueBtn').addEventListener('click', openQueueSheet);
    if ($('sheetBackdrop')) $('sheetBackdrop').addEventListener('click', closeAllSheets);
    bindSleepOptions();
    bindNowPlayingSwipeDown();
    bindMediaSessionActions();
    $('lmJumpVerseBtn').addEventListener('click', () => {
      if (!state.playingReel || state.playingReel.verseStartSec == null) return;
      haptic('medium');
      seekTo(state.playingReel.verseStartSec);
      if (audio.paused) audio.play().catch(() => {});
      showToast(`پرش به بیت در ${fmtTime(state.playingReel.verseStartSec)}`);
    });
    $('npPrevBtn').addEventListener('click', () => stepQueue(-1));
    $('npNextBtn').addEventListener('click', () => stepQueue(1));
    $('npBack10Btn').addEventListener('click', () => seekBy(-10, $('npBack10Btn'), 'kick-back'));
    $('npFwd10Btn').addEventListener('click', () => seekBy(10, $('npFwd10Btn'), 'kick-fwd'));
    if ($('lmBack10Btn')) $('lmBack10Btn').addEventListener('click', () => seekBy(-10));
    if ($('lmFwd10Btn')) $('lmFwd10Btn').addEventListener('click', () => seekBy(10));

    // Double-Tap on Album Artwork (left half = -10s, right half = +10s)
    const artFrame = $('npArtFrame');
    let lastArtTap = 0, lastArtSide = '';
    const flashRipple = (side) => {
      const el = $(side === 'left' ? 'npArtRippleLeft' : 'npArtRippleRight');
      if (!el) return;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 460);
    };
    artFrame.addEventListener('pointerup', (e) => {
      if (!state.playingReel || !state.playingReel.audioUrl) return;
      const rect = artFrame.getBoundingClientRect();
      const side = (e.clientX - rect.left) < rect.width / 2 ? 'left' : 'right';
      const now = Date.now();
      if (side === lastArtSide && (now - lastArtTap) < 330) {
        seekBy(side === 'left' ? -10 : 10);
        flashRipple(side);
        lastArtTap = 0;
      } else {
        lastArtTap = now;
        lastArtSide = side;
      }
    });
    $('npShuffleBtn').addEventListener('click', () => {
      state.shuffle = !state.shuffle;
      $('npShuffleBtn').classList.toggle('active', state.shuffle);
      haptic('selection');
      showToast(state.shuffle ? 'پخش تصادفی روشن شد' : 'پخش تصادفی خاموش شد');
    });
    $('npRepeatBtn').addEventListener('click', () => {
      state.repeat = !state.repeat;
      $('npRepeatBtn').classList.toggle('active', state.repeat);
      haptic('selection');
      showToast(state.repeat ? 'تکرار همین اثر روشن شد' : 'تکرار خاموش شد');
    });
    $('npJumpVerseBtn').addEventListener('click', () => {
      if (!state.playingReel || state.playingReel.verseStartSec == null) return;
      haptic('medium');
      seekTo(state.playingReel.verseStartSec);
      if (audio.paused) audio.play().catch(() => {});
      showToast(`پرش به بیت در ${fmtTime(state.playingReel.verseStartSec)}`);
    });

    // Butter-Smooth 60fps Decoupled Scrubbing (updates visuals live, commits audio ONLY on release!)
    const seekBar = $('npSeekBar');
    const seekBubble = $('npSeekBubble');
    let lastBeaconSnap = false;
    const previewScrub = (clientX) => {
      const rect = seekBar.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const dur = getCurrentDuration();
      if (!dur) return;
      let sec = pct * dur;
      const vs = state.playingReel && state.playingReel.verseStartSec;
      const nearVerse = vs != null && Math.abs(sec - vs) <= Math.max(2.2, dur * 0.018);
      if (nearVerse) {
        sec = vs;
        if (!lastBeaconSnap) { haptic('selection'); lastBeaconSnap = true; }
      } else {
        lastBeaconSnap = false;
      }
      state.scrubSec = sec;
      const finalPct = (sec / dur) * 100;
      updateSeekUI(sec, dur);
      if (seekBubble) {
        seekBubble.textContent = nearVerse ? `📍 بیت • ${fmtTime(sec)}` : fmtTime(sec);
        seekBubble.classList.toggle('at-verse', nearVerse);
        seekBubble.style.left = `${Math.max(10, Math.min(90, finalPct))}%`;
      }
    };
    seekBar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.scrubbing = true;
      lastBeaconSnap = false;
      seekBar.classList.add('is-scrubbing');
      if (seekBubble) seekBubble.classList.remove('hidden');
      seekBar.setPointerCapture && seekBar.setPointerCapture(e.pointerId);
      haptic('selection');
      previewScrub(e.clientX);
    });
    seekBar.addEventListener('pointermove', (e) => {
      if (!state.scrubbing) return;
      e.preventDefault();
      previewScrub(e.clientX);
    });
    const finishScrub = (commit) => {
      if (!state.scrubbing) return;
      state.scrubbing = false;
      seekBar.classList.remove('is-scrubbing');
      if (seekBubble) seekBubble.classList.add('hidden');
      if (commit) seekTo(state.scrubSec);
    };
    seekBar.addEventListener('pointerup', () => finishScrub(true));
    seekBar.addEventListener('pointercancel', () => finishScrub(false));

    // Butter-Smooth Scrubbing in Fullscreen Lyrics Modal Seekbar too!
    const lmSeek = $('lmSeekBar');
    if (lmSeek) {
      let lmScrubbing = false, lmSec = 0;
      const lmPreview = (clientX) => {
        const rect = lmSeek.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const dur = getCurrentDuration();
        if (!dur) return;
        lmSec = pct * dur;
        updateSeekUI(lmSec, dur);
      };
      lmSeek.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        lmScrubbing = true;
        state.scrubbing = true;
        lmSeek.classList.add('is-scrubbing');
        lmSeek.setPointerCapture && lmSeek.setPointerCapture(e.pointerId);
        lmPreview(e.clientX);
      });
      lmSeek.addEventListener('pointermove', (e) => {
        if (!lmScrubbing) return;
        e.preventDefault();
        lmPreview(e.clientX);
      });
      const endLm = (commit) => {
        if (!lmScrubbing) return;
        lmScrubbing = false;
        state.scrubbing = false;
        lmSeek.classList.remove('is-scrubbing');
        if (commit) seekTo(lmSec);
      };
      lmSeek.addEventListener('pointerup', () => endLm(true));
      lmSeek.addEventListener('pointercancel', () => endLm(false));
    }

    // Horizontal Swipe Left/Right on Sticky Mini-Bar to Skip Next/Previous Track!
    const miniBar = $('miniBar');
    let mbStartX = 0, mbSwiped = false;
    miniBar.addEventListener('pointerdown', (e) => {
      mbStartX = e.clientX;
      mbSwiped = false;
    });
    miniBar.addEventListener('pointerup', (e) => {
      const dx = e.clientX - mbStartX;
      if (Math.abs(dx) > 54) {
        mbSwiped = true;
        haptic('light');
        stepQueue(dx > 0 ? -1 : 1);
        setTimeout(() => { mbSwiped = false; }, 120);
      }
    });
    $('miniBarOpen').addEventListener('click', (e) => {
      if (mbSwiped) e.stopImmediatePropagation();
    }, true);
  }

    // ==================== V4.0 SPOTIFY MICRO-POLISH ENGINE ====================
    // A. MediaSession API (Lock Screen Cover Art & Bluetooth Headphone Controls!)
    function updateMediaSession(reel) {
      if (!('mediaSession' in navigator) || !reel) return;
      try {
        const absArt = new URL(artOf(reel), window.location.href).href;
        const cleanUrl = absArt.split('?')[0].toLowerCase();
        const mime = cleanUrl.endsWith('.png') ? 'image/png' : (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg') ? 'image/jpeg' : 'image/webp');
        navigator.mediaSession.metadata = new MediaMetadata({
          title: reel.firstLine || reel.title || 'خنیاگران',
          artist: `${reel.vocalist || 'محمدرضا شجریان'} • ${modeNameOf(reel)}`,
          album: reel.album || 'گنجینهٔ خنیاگران',
          artwork: [
            { src: absArt, sizes: '96x96', type: mime },
            { src: absArt, sizes: '256x256', type: mime },
            { src: absArt, sizes: '512x512', type: mime },
          ],
        });
        navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
      } catch (_) {}
    }

    function updateMediaPositionState(cur, dur) {
      if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
      if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(cur)) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: audio.playbackRate || 1,
          position: Math.max(0, Math.min(cur, dur)),
        });
      } catch (_) {}
    }

    function bindMediaSessionActions() {
      if (!('mediaSession' in navigator)) return;
      const safeSet = (act, fn) => { try { navigator.mediaSession.setActionHandler(act, fn); } catch (_) {} };
      safeSet('play', () => { state.wantPlay = true; audio.play().catch(() => {}); });
      safeSet('pause', () => { state.wantPlay = false; audio.pause(); });
      safeSet('previoustrack', () => stepQueue(-1));
      safeSet('nexttrack', () => stepQueue(1));
      safeSet('seekbackward', (d) => seekBy(-(d && d.seekOffset ? d.seekOffset : 10)));
      safeSet('seekforward', (d) => seekBy(d && d.seekOffset ? d.seekOffset : 10));
      safeSet('seekto', (d) => { if (d && Number.isFinite(d.seekTime)) seekTo(d.seekTime); });
    }

    // B. Continue Listening (Save & Slim Resume Banner on Home)
    function saveResumeProgress() {
      const r = state.playingReel;
      const dur = getCurrentDuration();
      const cur = audio.currentTime || 0;
      if (!r || !r.audioUrl || !dur || cur < 10 || cur > dur - 12) return;
      state.resumeInfo = { id: r.id, time: Math.round(cur), dur: Math.round(dur) };
      try { localStorage.setItem(RESUME_KEY, JSON.stringify(state.resumeInfo)); } catch (_) {}
      renderContinueStrip();
    }

    function clearResumeProgress() {
      state.resumeInfo = null;
      try { localStorage.removeItem(RESUME_KEY); } catch (_) {}
      renderContinueStrip();
    }

    function renderContinueStrip() {
      const el = $('continueStrip');
      if (!el) return;
      const info = state.resumeInfo;
      const r = info && state.byId.get(info.id);
      if (!r || !r.audioUrl || state.homeFilter !== 'all') {
        el.classList.add('hidden');
        return;
      }
      const pct = info.dur > 0 ? Math.max(4, Math.min(96, Math.round((info.time / info.dur) * 100))) : 0;
      el.classList.remove('hidden');
      el.innerHTML = `
        <button class="sp-cont-main" id="contResumeBtn" type="button">
          <img class="sp-cont-art" src="${esc(artOf(r))}" alt="" />
          <div class="sp-cont-info">
            <div class="sp-cont-kicker">ادامهٔ شنیدن از ${fmtTime(info.time)}</div>
            <div class="sp-cont-title">${esc(r.firstLine)}</div>
            <div class="sp-cont-prog"><i style="width:${pct}%"></i></div>
          </div>
          <span class="sp-cont-play">▶</span>
        </button>
        <button class="sp-cont-dismiss" id="contDismissBtn" type="button" aria-label="بستن">×</button>
      `;
      $('contResumeBtn').onclick = () => {
        haptic('light');
        playTrack(r, state.reels.filter((x) => !!x.audioUrl), 'ادامهٔ شنیدن', true, false, true);
        seekTo(info.time);
      };
      $('contDismissBtn').onclick = () => {
        haptic('selection');
        clearResumeProgress();
      };
    }

    // C. Bottom Sheet Helpers (Sleep Timer, Up Next Queue, Share Quote Card)
    function openSheet(name) {
      closeAllSheets(true);
      state.activeSheet = name;
      $('sheetBackdrop').classList.remove('hidden');
      $(`${name}Sheet`).classList.remove('hidden');
      syncTelegramSwipes();
      syncBackButton();
    }

    function closeAllSheets(silent = false) {
      state.activeSheet = null;
      ['sleep', 'queue', 'share'].forEach((n) => {
        const el = $(`${n}Sheet`);
        if (el) el.classList.add('hidden');
      });
      const bd = $('sheetBackdrop');
      if (bd) bd.classList.add('hidden');
      syncTelegramSwipes();
      if (!silent) syncBackButton();
    }

    // D. Smart Sleep Timer with 5-Second Gentle Fade-Out!
    function openSleepSheet() {
      haptic('selection');
      $('sleepOptions').querySelectorAll('.sp-sheet-opt').forEach((b) => {
        b.classList.toggle('active', String(state.sleepMode) === b.dataset.sleep);
      });
      openSheet('sleep');
    }

    function bindSleepOptions() {
      const box = $('sleepOptions');
      if (!box) return;
      box.querySelectorAll('.sp-sheet-opt').forEach((b) => {
        b.addEventListener('click', () => {
          const val = b.dataset.sleep;
          haptic('medium');
          if (val === 'off') {
            cancelSleepTimer(true);
          } else if (val === 'track') {
            cancelSleepTimer(false);
            state.sleepMode = 'track';
            updateSleepUI();
            showToast('🌙 تایمر خواب روی پایان همین اثر تنظیم شد');
          } else {
            const mins = Number(val) || 15;
            cancelSleepTimer(false);
            state.sleepMode = mins;
            state.sleepEndsAt = Date.now() + mins * 60 * 1000;
            state.sleepTick = setInterval(tickSleepTimer, 1000);
            updateSleepUI();
            showToast(`🌙 تایمر خواب برای ${toFa(mins)} دقیقه فعال شد`);
          }
          closeAllSheets();
        });
      });
    }

    function updateSleepUI() {
      const btn = $('npSleepBtn');
      const badge = $('npSleepBadge');
      if (!btn || !badge) return;
      const on = state.sleepMode !== 'off';
      btn.classList.toggle('active', on);
      badge.classList.toggle('hidden', !on);
      if (state.sleepMode === 'track') {
        badge.textContent = 'پایان';
      } else if (on && state.sleepEndsAt) {
        const rem = Math.max(0, Math.ceil((state.sleepEndsAt - Date.now()) / 1000));
        badge.textContent = fmtTime(rem);
      }
    }

    function tickSleepTimer() {
      if (state.sleepMode === 'off' || state.sleepMode === 'track') return;
      const remMs = state.sleepEndsAt - Date.now();
      updateSleepUI();
      if (remMs <= 5000 && !state.sleepFading) {
        state.sleepFading = true;
        const startVol = audio.volume || 1;
        const steps = 25;
        let step = 0;
        const fadeInt = setInterval(() => {
          step += 1;
          audio.volume = Math.max(0, startVol * (1 - step / steps));
          if (step >= steps) {
            clearInterval(fadeInt);
            state.wantPlay = false;
            audio.pause();
            audio.volume = 1;
            cancelSleepTimer(false);
            showToast('🌙 شب خوش • پخش با آرامش متوقف شد');
          }
        }, 200);
      }
    }

    function cancelSleepTimer(notify = false) {
      if (state.sleepTick) { clearInterval(state.sleepTick); state.sleepTick = null; }
      state.sleepMode = 'off';
      state.sleepEndsAt = 0;
      state.sleepFading = false;
      audio.volume = 1;
      updateSleepUI();
      if (notify) showToast('تایمر خواب خاموش شد');
    }

    // E. Up Next Queue Sheet
    function openQueueSheet() {
      haptic('selection');
      const q = (state.queue || []).filter((r) => !!r.audioUrl);
      const list = $('queueList');
      const curId = state.playingReel ? state.playingReel.id : '';
      const curIdx = q.findIndex((r) => r.id === curId);
      const ordered = curIdx >= 0 ? [...q.slice(curIdx), ...q.slice(0, curIdx)] : q;
      $('queueCountTxt').textContent = `${toFa(ordered.length)} اثر در صف`;
      list.innerHTML = ordered.slice(0, 40).map((r) => {
        const isNow = r.id === curId;
        return `
          <button class="sp-queue-row${isNow ? ' is-now' : ''}" data-qid="${esc(r.id)}" type="button">
            <img src="${esc(artOf(r))}" alt="" loading="lazy" />
            <div class="sp-queue-row-info">
              <div class="sp-queue-row-t">${isNow ? '▶ ' : ''}${esc(r.firstLine)}</div>
              <div class="sp-queue-row-s">${esc([modeNameOf(r), r.poet].filter(Boolean).join(' • '))}</div>
            </div>
          </button>
        `;
      }).join('') || '<div style="padding:20px;text-align:center;color:var(--text-sub);font-size:12.5px">صف پخش خالی است.</div>';
      list.querySelectorAll('[data-qid]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = state.byId.get(b.dataset.qid);
          if (target) playTrack(target, q, state.contextName, true, false, true);
          closeAllSheets();
        });
      });
      openSheet('queue');
    }

    // F. Swipe Down to Minimize Now Playing (Telegram-safe native gesture!)
    function bindNowPlayingSwipeDown() {
      const np = $('nowPlaying');
      const top = $('npTopbar');
      const sc = $('npScroll');
      let sx = 0, sy = 0, dy = 0, t0 = 0, active = false, engaged = false;

      const canBegin = (target, fromTop) => {
        if (!state.npOpen || state.activeSheet || state.scrubbing) return false;
        if (target.closest('button, input, a, #npSeekBar, .sp-lyrics-scroll, .sp-comp-pills')) return false;
        if (!fromTop && sc && sc.scrollTop > 2) return false;
        return true;
      };

      const startDrag = (x, y, target, fromTop) => {
        if (!canBegin(target, fromTop)) return;
        sx = x;
        sy = y;
        dy = 0;
        t0 = Date.now();
        active = true;
        engaged = fromTop;
        if (engaged) np.classList.add('is-dragging');
      };

      const moveDrag = (x, y, ev) => {
        if (!active) return;
        const rawDy = y - sy;
        const rawDx = Math.abs(x - sx);
        if (!engaged) {
          if (rawDy < -6 || rawDx > 16) { active = false; return; }
          if (rawDy > 10 && rawDy > rawDx * 1.25) {
            engaged = true;
            np.classList.add('is-dragging');
          } else return;
        }
        dy = Math.max(0, rawDy);
        if (dy > 0 && ev && ev.cancelable) ev.preventDefault();
        np.style.transform = `translateY(${dy}px)`;
      };

      const endDrag = () => {
        if (!active) return;
        const wasEngaged = engaged;
        const dt = Math.max(1, Date.now() - t0);
        const velocity = dy / dt;
        active = false;
        engaged = false;
        np.classList.remove('is-dragging');
        if (wasEngaged && (dy > 85 || (dy > 42 && velocity > 0.45))) {
          np.style.transform = '';
          haptic('light');
          closeNowPlaying();
        } else {
          np.style.transform = '';
        }
      };

      // Touch events (passive: false so Android Telegram WebView cannot hijack swipe!)
      const attachTouch = (el, fromTop) => {
        el.addEventListener('touchstart', (e) => {
          if (e.touches.length !== 1) return;
          startDrag(e.touches[0].clientX, e.touches[0].clientY, e.target, fromTop);
        }, { passive: true });
        el.addEventListener('touchmove', (e) => {
          if (!active || e.touches.length !== 1) return;
          moveDrag(e.touches[0].clientX, e.touches[0].clientY, e);
        }, { passive: false });
        el.addEventListener('touchend', endDrag, { passive: true });
        el.addEventListener('touchcancel', endDrag, { passive: true });
      };
      attachTouch(top, true);
      if (sc) attachTouch(sc, false);

      // Mouse fallback for desktop preview
      top.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        startDrag(e.clientX, e.clientY, e.target, true);
        if (active && top.setPointerCapture) try { top.setPointerCapture(e.pointerId); } catch (_) {}
      });
      top.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || !active) return;
        moveDrag(e.clientX, e.clientY, e);
      });
      top.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') endDrag(); });
      top.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') endDrag(); });
    }

    // G. Fullscreen Lyrics Font Size Stepper (persisted)
    function applyLyricsFontSize() {
      const px = LYRICS_FONT_SIZES[state.lyricsFontIdx] || 17.5;
      const el = $('lmBody');
      if (el) el.style.fontSize = `${px}px`;
    }

    function stepLyricsFontSize(delta) {
      const next = Math.max(0, Math.min(LYRICS_FONT_SIZES.length - 1, state.lyricsFontIdx + delta));
      if (next === state.lyricsFontIdx) return;
      state.lyricsFontIdx = next;
      haptic('selection');
      applyLyricsFontSize();
      try { localStorage.setItem(LFONT_KEY, String(next)); } catch (_) {}
    }

    // H. On-Device Story/Telegram Artistic Verse Quote Card (HTML5 Canvas)
    async function renderQuoteCardCanvas(reel, kicker = '') {
      const W = 1080, H = 1350;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d');
      const a = (reel && reel.aura) || [64, 46, 30];
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, `rgb(${Math.round(a[0]*0.95)}, ${Math.round(a[1]*0.95)}, ${Math.round(a[2]*0.95)})`);
      grad.addColorStop(0.55, `rgb(${Math.round(a[0]*0.38)}, ${Math.round(a[1]*0.38)}, ${Math.round(a[2]*0.38)})`);
      grad.addColorStop(1, '#0d0d13');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Subtle Islamic golden double border frame
      ctx.strokeStyle = 'rgba(226, 181, 85, 0.42)';
      ctx.lineWidth = 3;
      ctx.strokeRect(46, 46, W - 92, H - 92);
      ctx.strokeStyle = 'rgba(226, 181, 85, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(62, 62, W - 124, H - 124);

      // Load album cover + official Khoniagaran emblem cleanly in parallel
      const loadImg = (src) => new Promise((res) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
      });
      const [artImg, logoImg] = await Promise.all([
        loadImg(artOf(reel)),
        loadImg('assets/logo.png?v=5'),
      ]);
      if (artImg) {
        const sz = 350, x = (W - sz) / 2, y = 136, r = 34;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 44;
        ctx.shadowOffsetY = 18;
        ctx.beginPath();
        ctx.roundRect(x, y, sz, sz, r);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(artImg, x, y, sz, sz);
        ctx.restore();
        ctx.strokeStyle = 'rgba(226, 181, 85, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(x, y, sz, sz, r);
        ctx.stroke();
      }

      // Kicker / Mode badge
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillStyle = '#f2cc74';
      ctx.font = '700 28px Vazirmatn, Tahoma, sans-serif';
      const topLabel = kicker ? kicker.replace(/[:：]\s*$/, '') : `✦ ${modeNameOf(reel)} ✦`;
      ctx.fillText(topLabel, W / 2, 566);

      // Verse lines (wrap cleanly if long)
      const vLines = (reel.verseLines && reel.verseLines.length ? reel.verseLines : [reel.firstLine]).slice(0, 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 45px Vazirmatn, Tahoma, sans-serif';
      let yCur = 660;
      for (const ln of vLines) {
        const words = String(ln || '').split(/\s+/);
        let buf = '';
        for (const w of words) {
          const cand = buf ? `${buf} ${w}` : w;
          if (ctx.measureText(cand).width > W - 190 && buf) {
            ctx.fillText(buf, W / 2, yCur);
            yCur += 72;
            buf = w;
          } else buf = cand;
        }
        if (buf) { ctx.fillText(buf, W / 2, yCur); yCur += 80; }
      }

      // Divider
      ctx.strokeStyle = 'rgba(226, 181, 85, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 140, yCur + 16);
      ctx.lineTo(W / 2 + 140, yCur + 16);
      ctx.stroke();

      // Artist & Credits
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '700 32px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText(reel.vocalist || 'محمدرضا شجریان', W / 2, yCur + 78);

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '500 25px Vazirmatn, Tahoma, sans-serif';
      const modeStr = modeNameOf(reel);
      const albumRaw = String(reel.album || '').split(/[–—(]/)[0].trim();
      const firstPart = kicker ? modeStr : (albumRaw && !albumRaw.includes(modeStr) ? albumRaw : '');
      const metaLine = [firstPart, reel.poet ? `شعر: ${reel.poet}` : '', reel.year ? toFa(reel.year) : ''].filter(Boolean).join('  •  ');
      ctx.fillText(metaLine, W / 2, yCur + 124);

      // Official Khoniagaran Circular Logo + Brand Footer
      if (logoImg) {
        const lSz = 84;
        const lx = (W - lSz) / 2;
        const ly = Math.max(yCur + 164, H - 232);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.48)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(W / 2, ly + lSz / 2, lSz / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(logoImg, lx, ly, lSz, lSz);
        ctx.restore();
        ctx.strokeStyle = 'rgba(226, 181, 85, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W / 2, ly + lSz / 2, lSz / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#e2b555';
      ctx.font = '800 27px Vazirmatn, Tahoma, sans-serif';
      ctx.fillText('خنیاگران  •  \u2066@khoniaagaran\u2069', W / 2, H - 96);

      const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
      const dataUrl = cv.toDataURL('image/png');
      return { blob, dataUrl };
    }

    async function openShareSheet(reel, prefix = '') {
      if (!reel) return;
      haptic('light');
      state.shareTarget = { reel, prefix, blob: null, dataUrl: '' };
      openSheet('share');
      $('shareCardPreview').src = '';
      const { blob, dataUrl } = await renderQuoteCardCanvas(reel, prefix.includes('فال') ? '✦ فالِ آوازِ خنیاگران ✦' : '');
      if (state.shareTarget && state.shareTarget.reel.id === reel.id) {
        state.shareTarget.blob = blob;
        state.shareTarget.dataUrl = dataUrl;
        $('shareCardPreview').src = dataUrl;
      }
      $('shareLinkSendBtn').onclick = () => {
        closeAllSheets();
        shareReel(reel, prefix);
      };
      $('shareCardSendBtn').onclick = async () => {
        haptic('medium');
        const st = state.shareTarget;
        if (!st || !st.blob) return;
        const file = new File([st.blob], `khoniagaran_${reel.id}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            const bot = (state.catalog.brand && state.catalog.brand.telegramBot) || 'khoniagaran_bot';
            const deepLink = `https://t.me/${bot}?startapp=${encodeURIComponent(reel.id)}`;
            await navigator.share({
              files: [file],
              title: 'خنیاگران',
              text: `«${reel.firstLine}»\n${reel.vocalist} — ${modeNameOf(reel)}\n\n🎧 شنیدن کل اثر در تالار خنیاگران:\n${deepLink}\n@khoniaagaran`,
            });
            closeAllSheets();
            return;
          } catch (_) {}
        }
        const a = document.createElement('a');
        a.href = st.dataUrl;
        a.download = `khoniagaran_${reel.id}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast('کارت تصویری ذخیره شد ✨');
        closeAllSheets();
      };
    }

    function shareReel(reel, prefix = '') {
    const bot = (state.catalog.brand && state.catalog.brand.telegramBot) || 'khoniagaran_bot';
    const link = `https://t.me/${bot}?startapp=${encodeURIComponent(reel.id)}`;
    const text = [prefix, `«${reel.firstLine}»`, `${reel.vocalist} — ${modeNameOf(reel)}`].filter(Boolean).join('\n');
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else if (navigator.share) navigator.share({ title: 'خنیاگران', text, url: link }).catch(() => {});
    else {
      navigator.clipboard && navigator.clipboard.writeText(`${text}\n${link}`);
      showToast('لینک اثر کپی شد');
    }
  }

  // ==================== NAVIGATION & DEEP LINKS ====================
  function switchTab(tabName) {
    state.tab = tabName;
    closeCollection();
    document.querySelectorAll('.sp-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    document.querySelectorAll('.sp-nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    if (tabName === 'library') renderLibrary();
    syncBackButton();
  }

  function syncBackButton() {
    if (!tg || !tg.BackButton) return;
    if (state.activeSheet || state.lmOpen || state.npOpen || state.collection || state.tab !== 'home') tg.BackButton.show();
    else tg.BackButton.hide();
  }

  function bindNav() {
    document.querySelectorAll('.sp-nav-btn').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('selection');
        switchTab(b.dataset.tab);
      });
    });

    $('homePills').querySelectorAll('.sp-pill').forEach((p) => {
      p.addEventListener('click', () => {
        haptic('selection');
        state.homeFilter = p.dataset.hf;
        $('homePills').querySelectorAll('.sp-pill').forEach((x) => x.classList.toggle('active', x === p));
        renderHome();
        renderContinueStrip();
      });
    });

    $('libPills').querySelectorAll('.sp-pill').forEach((p) => {
      p.addEventListener('click', () => {
        haptic('selection');
        state.libFilter = p.dataset.lf;
        $('libPills').querySelectorAll('.sp-pill').forEach((x) => x.classList.toggle('active', x === p));
        renderLibrary();
      });
    });

    $('colBackBtn').addEventListener('click', () => { haptic('selection'); closeCollection(); });
    $('homeAvatarBtn').addEventListener('click', () => { haptic('selection'); switchTab('library'); });

    $('searchInput').addEventListener('input', renderSearchResults);
    $('searchInput').addEventListener('change', () => recordSearchQuery($('searchInput').value));
    $('searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') recordSearchQuery($('searchInput').value);
    });
    $('searchClearBtn').addEventListener('click', () => {
      $('searchInput').value = '';
      renderSearchResults();
      $('searchInput').focus();
    });

    if (tg && tg.BackButton) {
      tg.BackButton.onClick(() => {
        if (state.activeSheet) return closeAllSheets();
        if (state.lmOpen) return closeLyricsModal();
        if (state.npOpen) return closeNowPlaying();
        if (state.collection) return closeCollection();
        if (state.tab !== 'home') return switchTab('home');
      });
    }
  }

  function handleDeepLink() {
    const params = new URLSearchParams(window.location.search);
    let hashSp = '';
    try {
      const h = window.location.hash ? window.location.hash.replace(/^#/, '') : '';
      if (h) {
        const hp = new URLSearchParams(h);
        hashSp = hp.get('tgWebAppStartParam') || hp.get('startapp') || '';
        if (!hashSp && hp.get('tgWebAppData')) {
          const inner = new URLSearchParams(hp.get('tgWebAppData'));
          hashSp = inner.get('start_param') || '';
        }
      }
    } catch (_) {}
    const sp =
      (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) ||
      params.get('startapp') ||
      params.get('tgWebAppStartParam') ||
      hashSp ||
      '';
    if (!sp) return;
    const clean = sp.trim();
    if (clean === 'home') return switchTab('home');
    if (clean === 'radif' || clean === 'search') return switchTab('search');
    if (clean === 'library') return switchTab('library');
    if (clean === 'fal') return switchTab('fal');
    if (clean === 'compare') {
      state.homeFilter = 'compare';
      $('homePills').querySelectorAll('.sp-pill').forEach((x) => x.classList.toggle('active', x.dataset.hf === 'compare'));
      renderHome();
      return switchTab('home');
    }
    if (clean.startsWith('cmp_') || clean.startsWith('compare_')) {
      const gid = clean.startsWith('compare_') ? 'cmp_' + clean.slice(8).replace(/-/g, '') : clean;
      const g = state.compareMap.get(gid) || state.compareGroups.find((x) => x.id.toLowerCase() === gid.toLowerCase());
      if (g) return openCompareGroup(g, null, true);
    }
    if (clean.startsWith('mode_')) {
      const m = state.radifMap.get(clean.slice(5));
      if (m) return openModeCollection(m);
    }
    const r = state.byId.get(clean.toUpperCase()) || state.byId.get(clean);
    if (r) playTrack(r, state.reels, 'لینک مستقیم', true, true, true);
  }

  // ==================== BOOT ====================
  async function boot() {
    try {
      const cb = Date.now();
      const [resp, poemsResp] = await Promise.all([
        fetch(`data/catalog.json?t=${cb}`, { cache: 'no-store' }),
        fetch(`data/poems.json?t=${cb}`, { cache: 'no-store' }).catch(() => null),
      ]);
      const data = await resp.json();
      if (poemsResp && poemsResp.ok) {
        try { state.poems = await poemsResp.json(); } catch (_) {}
      }
      state.catalog = data;
      state.reels = data.reels || [];
      state.reels.forEach((r) => state.byId.set(r.id, r));
      (data.radif || []).forEach((m) => state.radifMap.set(m.id, m));
      (data.artists || []).forEach((a) => state.artistMap.set(a.name, a));
      (data.poets || []).forEach((p) => state.poetMap.set(p.name, p));
      state.compareGroups = data.compareGroups || [];
      state.compareGroups.forEach((g) => state.compareMap.set(g.id, g));

      if (data.brand && data.brand.vocalistPhoto) {
        $('homeBrandAvatar').src = data.brand.vocalistPhoto;
      }

      loadStorage();
      bindNav();
      bindAudio();
      bindFal();
      const skel = $('homeSkeleton');
      if (skel) skel.classList.add('hidden');
      renderHome();
      renderContinueStrip();
      renderSearchQuickChips();
      renderRadifGenreGrid();
      renderLibrary();
      handleDeepLink();
    } catch (err) {
      console.error('Boot error:', err);
      showToast('خطا در بارگذاری گنجینه');
    }
  }

  boot();
})();
