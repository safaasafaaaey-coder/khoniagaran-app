/* Khoniagaran (@khoniaagaran) — Telegram Mini App Controller */
const TG = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
const IS_LOCAL_PREVIEW = /^(localhost|127\.0\.0\.1|192\.168\.|100\.)/.test(location.hostname);

const toFa = v => String(v ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const normalizeDigits = v => String(v ?? '')
  .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
  .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));

function fmtClock(sec) {
  if (sec == null || !Number.isFinite(Number(sec))) return '۰۰:۰۰';
  const s = Math.max(0, Math.floor(Number(sec)));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return toFa(`${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`);
}

function haptic(kind = 'light') {
  try {
    if (!TG?.HapticFeedback) return;
    if (kind === 'select') TG.HapticFeedback.selectionChanged();
    else TG.HapticFeedback.impactOccurred(kind);
  } catch {}
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2300);
}

/* Global App State */
let DATA = null;
let REELS = [];
let REEL_BY_ID = {};
let MODE_BY_ID = {};
let GUSHEH_BY_ID = {};
let SAVED_IDS = new Set();

let CUR_VIEW = 'home';
let CUR_MOOD = 'all';
let CUR_ARTIST_TAB = 'poets';
let DRILL_FILTER = null; // { type: 'mode'|'gusheh'|'poet'|'artist', value, label }
let VISIBLE_LIMIT = 24;
let OPEN_DETAIL_ID = null;

/* Audio & Radio State */
let AUDIO_CUR_ID = null;
let RADIO_QUEUE = [];
let RADIO_IDX = -1;

/* CloudStorage / localStorage Persistence for Favorites */
function loadSavedFavorites() {
  return new Promise(resolve => {
    const parseArr = raw => {
      try {
        const arr = JSON.parse(raw || '[]');
        if (Array.isArray(arr)) SAVED_IDS = new Set(arr);
      } catch {}
      updateSavedBadge();
      resolve();
    };
    if (TG?.CloudStorage?.getItem) {
      try {
        TG.CloudStorage.getItem('khonia_saved', (err, val) => {
          if (!err && val) return parseArr(val);
          parseArr(localStorage.getItem('khonia_saved'));
        });
        return;
      } catch {}
    }
    parseArr(localStorage.getItem('khonia_saved'));
  });
}

function persistSavedFavorites() {
  const raw = JSON.stringify([...SAVED_IDS]);
  try { localStorage.setItem('khonia_saved', raw); } catch {}
  if (TG?.CloudStorage?.setItem) {
    try { TG.CloudStorage.setItem('khonia_saved', raw); } catch {}
  }
  updateSavedBadge();
}

function updateSavedBadge() {
  const b = document.getElementById('saved-badge');
  if (!b) return;
  if (SAVED_IDS.size > 0) {
    b.style.display = 'inline-flex';
    b.textContent = toFa(SAVED_IDS.size);
  } else {
    b.style.display = 'none';
  }
}

function toggleFavorite(id, ev) {
  if (ev) ev.stopPropagation();
  haptic('light');
  if (SAVED_IDS.has(id)) {
    SAVED_IDS.delete(id);
    toast('از خلوت شما برداشته شد');
  } else {
    SAVED_IDS.add(id);
    toast('⭐ به خلوت شما اضافه شد');
  }
  persistSavedFavorites();
  renderGrid();
  if (CUR_VIEW === 'saved') renderSavedView();
  if (OPEN_DETAIL_ID === id) syncDetailFavBtn();
}

/* Telegram WebApp Lifecycle */
function initTelegramSDK() {
  if (!TG) return;
  try {
    TG.ready();
    TG.expand();
    TG.setHeaderColor('#050914');
    TG.setBackgroundColor('#050914');
    TG.BackButton.onClick(() => {
      if (OPEN_DETAIL_ID) {
        closeDetail();
      } else if (DRILL_FILTER) {
        clearDrillFilter();
      } else if (CUR_VIEW !== 'home') {
        switchView('home');
      }
    });
  } catch {}
}

function syncTelegramBackBtn() {
  if (!TG?.BackButton) return;
  try {
    if (OPEN_DETAIL_ID || DRILL_FILTER || CUR_VIEW !== 'home') TG.BackButton.show();
    else TG.BackButton.hide();
  } catch {}
}

/* View Navigation */
function switchView(view) {
  CUR_VIEW = view;
  haptic('select');
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${view}`));
  document.querySelectorAll('.bnav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'radif') renderRadifView();
  if (view === 'artists') renderArtistsView();
  if (view === 'saved') renderSavedView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  syncTelegramBackBtn();
}

/* Spotlight (Deterministic Daily Featured Reel) */
function renderSpotlight() {
  const el = document.getElementById('spotlight-card');
  if (!el || !REELS.length) return;
  const withAudio = REELS.filter(r => r.audioUrl);
  const pool = withAudio.length ? withAudio : REELS;
  const daySeed = Math.floor(Date.now() / 86400000);
  const pick = pool[daySeed % pool.length];
  const modeName = (pick.dastgahs || []).map(d => MODE_BY_ID[d]?.nameFa || '').filter(Boolean)[0] || 'آواز اصیل ایرانی';
  const verseHtml = (pick.verseLines || [pick.firstLine]).map(l => esc(l)).join('<br/>');
  el.innerHTML = `
    ${pick.cover ? `<img class="sp-bg" src="${esc(pick.cover)}" alt="" />` : ''}
    <div class="sp-scrim"></div>
    <div class="sp-content">
      <div class="sp-top">
        <span class="sp-pill">✨ آوازِ امروز</span>
        <span class="sp-mode">${esc(modeName)}</span>
      </div>
      <div class="sp-verse">${verseHtml}</div>
      <div class="sp-meta">${esc(pick.poet ? 'شعر: ' + pick.poet + ' • ' : '')}${esc(pick.album || pick.vocalist)}</div>
      <div class="sp-actions">
        ${pick.audioUrl
          ? `<button class="btn-gold" onclick="playFullTrack('${esc(pick.id)}', true)">▶ شنیدن اثر کامل</button>`
          : `<button class="btn-gold" onclick="openDetail('${esc(pick.id)}')">🎬 مشاهدهٔ آواز</button>`}
        <button class="btn-ghost" onclick="openDetail('${esc(pick.id)}')">جزئیات و متن</button>
      </div>
    </div>
  `;
}

/* Filtering & Editorial Grid */
function getFilteredReels() {
  const qRaw = (document.getElementById('search-input')?.value || '').trim();
  const q = normalizeDigits(qRaw).toLowerCase();
  const qCompact = q.replace(/[-\s_]+/g, '');

  return REELS.filter(r => {
    if (DRILL_FILTER) {
      if (DRILL_FILTER.type === 'mode' && !(r.dastgahs || []).includes(DRILL_FILTER.value)) return false;
      if (DRILL_FILTER.type === 'gusheh' && !(r.gushehs || []).includes(DRILL_FILTER.value)) return false;
      if (DRILL_FILTER.type === 'poet' && r.poet !== DRILL_FILTER.value) return false;
      if (DRILL_FILTER.type === 'artist' && !(r.artists || []).includes(DRILL_FILTER.value)) return false;
    }
    if (CUR_MOOD === 'audio' && !r.audioUrl) return false;
    else if (CUR_MOOD !== 'all' && !(r.moods || []).includes(CUR_MOOD)) return false;

    if (q) {
      const mNames = (r.dastgahs || []).map(d => MODE_BY_ID[d]?.nameFa || '').join(' ');
      const gNames = (r.gushehs || []).map(g => GUSHEH_BY_ID[g]?.nameFa || '').join(' ');
      const hay = normalizeDigits(`${r.id} ${r.num} ${r.firstLine} ${(r.verseLines || []).join(' ')} ${r.title} ${r.poet} ${r.instrumentalists} ${r.album} ${mNames} ${gNames}`).toLowerCase();
      const hayCompact = hay.replace(/[-\s_]+/g, '');
      if (!hay.includes(q) && (!qCompact || !hayCompact.includes(qCompact))) return false;
    }
    return true;
  });
}

function renderReelCardHtml(r) {
  const isFav = SAVED_IDS.has(r.id);
  const modeShort = (r.dastgahs || []).map(d => (MODE_BY_ID[d]?.nameFa || '').replace('دستگاه ', '').replace('آواز ', '')).filter(Boolean)[0] || '';
  const sub = [modeShort, r.poet].filter(Boolean).join(' • ');
  return `
    <article class="reel-card" onclick="openDetail('${esc(r.id)}')">
      <div class="rc-media">
        ${r.cover ? `<img src="${esc(r.cover)}" alt="${esc(r.firstLine)}" loading="lazy" />` : ''}
        <div class="rc-grad"></div>
        <div class="rc-top-badges">
          <span class="rc-id">${esc(r.id)}</span>
          <button class="rc-fav ${isFav ? 'on' : ''}" onclick="toggleFavorite('${esc(r.id)}', event)" aria-label="نشان کردن">${isFav ? '♥' : '♡'}</button>
        </div>
        ${r.audioUrl ? '<span class="rc-audio-chip">🎧 اثر کامل</span>' : ''}
      </div>
      <div class="rc-body">
        <div class="rc-verse">${esc(r.firstLine)}</div>
        <div class="rc-sub">${esc(sub || r.album || 'محمدرضا شجریان')}</div>
      </div>
    </article>
  `;
}

function renderGrid() {
  const list = getFilteredReels();
  const grid = document.getElementById('reel-grid');
  const cntEl = document.getElementById('grid-count');
  const headEl = document.getElementById('grid-heading');
  const moreEl = document.getElementById('load-more-wrap');

  if (cntEl) cntEl.textContent = `${toFa(list.length)} اثر`;
  if (headEl) {
    headEl.textContent = DRILL_FILTER ? DRILL_FILTER.label : (CUR_MOOD === 'all' ? 'تالار آوازها' : 'نتایج برگزیده');
  }

  if (!list.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-ico">🎼</div><div class="empty-title">اثری با این جستجو یافت نشد</div><button class="btn-outline" onclick="resetHomeFilters()">نمایش همه آثار</button></div>`;
    if (moreEl) moreEl.style.display = 'none';
    return;
  }

  const slice = list.slice(0, VISIBLE_LIMIT);
  grid.innerHTML = slice.map(renderReelCardHtml).join('');
  if (moreEl) moreEl.style.display = list.length > VISIBLE_LIMIT ? 'block' : 'none';
}

function loadMoreReels() {
  VISIBLE_LIMIT += 24;
  renderGrid();
}

function setMood(mood, btn) {
  CUR_MOOD = mood;
  VISIBLE_LIMIT = 24;
  haptic('select');
  document.querySelectorAll('.mood-pill').forEach(p => p.classList.toggle('active', p.dataset.mood === mood));
  renderGrid();
}

function applyDrillFilter(type, value, label) {
  DRILL_FILTER = { type, value, label };
  VISIBLE_LIMIT = 24;
  const bar = document.getElementById('active-filter-bar');
  const lbl = document.getElementById('active-filter-label');
  if (bar && lbl) {
    lbl.textContent = label;
    bar.style.display = 'flex';
  }
  switchView('home');
  renderGrid();
}

function clearDrillFilter() {
  DRILL_FILTER = null;
  const bar = document.getElementById('active-filter-bar');
  if (bar) bar.style.display = 'none';
  renderGrid();
  syncTelegramBackBtn();
}

function clearSearch() {
  const inp = document.getElementById('search-input');
  if (inp) inp.value = '';
  document.getElementById('search-clear')?.classList.remove('show');
  renderGrid();
}

function resetHomeFilters() {
  CUR_MOOD = 'all';
  DRILL_FILTER = null;
  document.getElementById('active-filter-bar').style.display = 'none';
  document.querySelectorAll('.mood-pill').forEach(p => p.classList.toggle('active', p.dataset.mood === 'all'));
  clearSearch();
}

/* View 2: Radif Map */
function renderRadifView() {
  const root = document.getElementById('radif-list');
  if (!root || !DATA) return;
  root.innerHTML = (DATA.radif || []).map(m => {
    const activeGushehs = (m.gushehs || []).filter(g => g.count > 0);
    return `
      <div class="radif-card">
        <div class="radif-head" onclick="applyDrillFilter('mode','${esc(m.id)}','${esc(m.icon + ' ' + m.nameFa)}')">
          <div class="radif-name"><span>${esc(m.icon)}</span><span>${esc(m.nameFa)}</span></div>
          <span class="radif-cnt">${toFa(m.count)} اثر</span>
        </div>
        ${m.note ? `<div class="radif-note">${esc(m.note)}</div>` : ''}
        ${activeGushehs.length ? `
          <div class="radif-gushehs">
            ${activeGushehs.map(g => `<button class="g-chip" onclick="applyDrillFilter('gusheh','${esc(g.id)}','🎵 گوشهٔ ${esc(g.nameFa)}')">${esc(g.nameFa)} (${toFa(g.count)})</button>`).join('')}
          </div>` : ''}
        <div class="radif-foot">
          <button class="btn-gold" onclick="applyDrillFilter('mode','${esc(m.id)}','${esc(m.icon + ' ' + m.nameFa)}')">مشاهدهٔ آثار</button>
          <button class="btn-teal" onclick="startRadio('mode:${esc(m.id)}')">📻 رادیو این دستگاه</button>
        </div>
      </div>
    `;
  }).join('');
}

/* View 3: Poets & Instrumentalists */
function setArtistTab(tab) {
  CUR_ARTIST_TAB = tab;
  haptic('select');
  document.getElementById('seg-poets').classList.toggle('active', tab === 'poets');
  document.getElementById('seg-artists').classList.toggle('active', tab === 'artists');
  renderArtistsView();
}

function renderArtistsView() {
  const root = document.getElementById('entity-grid');
  if (!root || !DATA) return;
  if (CUR_ARTIST_TAB === 'poets') {
    root.innerHTML = (DATA.poets || []).map(p => `
      <button class="entity-card" onclick="applyDrillFilter('poet','${esc(p.name)}','✍️ شعر: ${esc(p.name)}')">
        <span class="entity-name">${esc(p.name)}</span>
        <div class="entity-sub"><span>شاعر</span><span class="entity-cnt">${toFa(p.count)} آواز</span></div>
      </button>
    `).join('');
  } else {
    root.innerHTML = (DATA.artists || []).map(a => `
      <button class="entity-card" onclick="applyDrillFilter('artist','${esc(a.name)}','🪕 ${esc(a.name)}')">
        <span class="entity-name">${esc(a.name)}</span>
        <div class="entity-sub"><span>${esc(a.role)}</span><span class="entity-cnt">${toFa(a.count)} اثر</span></div>
      </button>
    `).join('');
  }
}

/* View 4: Fal-e Avaz (Hafez Divination) */
let LAST_FAL_ID = null;
function drawFal() {
  const btn = document.getElementById('shamsa-btn');
  const box = document.getElementById('fal-result');
  const hafezPool = REELS.filter(r => r.poet === 'حافظ');
  const pool = hafezPool.length ? hafezPool : REELS;
  if (!pool.length) return;

  haptic('medium');
  btn.classList.remove('spinning');
  void btn.offsetWidth;
  btn.classList.add('spinning');

  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && pick.id === LAST_FAL_ID) {
    pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  }
  LAST_FAL_ID = pick.id;

  const modeName = (pick.dastgahs || []).map(d => MODE_BY_ID[d]?.nameFa || '').filter(Boolean)[0] || '';
  setTimeout(() => {
    box.style.display = 'flex';
    box.innerHTML = `
      <div class="fal-verse">${(pick.verseLines || [pick.firstLine]).map(esc).join('<br/>')}</div>
      <div class="fal-credit">
        <strong>محمدرضا شجریان</strong> • ${esc(pick.album || modeName)}
        ${pick.instrumentalists ? `<br/>${esc(pick.instrumentalists)}` : ''}
      </div>
      <div class="fal-btns">
        ${pick.audioUrl
          ? `<button class="btn-gold" onclick="playFullTrack('${esc(pick.id)}', true)">🎧 شنیدن آواز</button>`
          : `<button class="btn-gold" onclick="openDetail('${esc(pick.id)}')">🎬 مشاهدهٔ ریلز</button>`}
        <button class="btn-teal" onclick="openDetail('${esc(pick.id)}')">صفحهٔ کامل اثر</button>
        <button class="btn-ghost" onclick="shareReel('${esc(pick.id)}', true)" style="grid-column:1/-1;">📤 ارسال فال من برای دوستان</button>
      </div>
    `;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 420);
}

/* View 5: Saved Sanctuary */
function renderSavedView() {
  const list = REELS.filter(r => SAVED_IDS.has(r.id));
  const grid = document.getElementById('saved-grid');
  const empty = document.getElementById('saved-empty');
  const acts = document.getElementById('saved-actions');
  if (!list.length) {
    grid.innerHTML = '';
    empty.style.display = 'flex';
    acts.style.display = 'none';
    return;
  }
  empty.style.display = 'none';
  acts.style.display = list.some(r => r.audioUrl) ? 'block' : 'none';
  grid.innerHTML = list.map(renderReelCardHtml).join('');
}

function openSuggestLink() {
  const ch = DATA?.brand?.telegramChannel || 'khoniaagaran';
  const url = `https://t.me/${ch}`;
  if (TG?.openTelegramLink) TG.openTelegramLink(url);
  else window.open(url, '_blank');
}

/* Detail Sheet Modal */
function openDetail(id) {
  const r = REEL_BY_ID[id];
  if (!r) return;
  OPEN_DETAIL_ID = id;
  haptic('light');
  document.getElementById('dt-id').textContent = `${r.id}${r.duration ? ' • ' + toFa(r.duration) : ''}`;
  syncDetailFavBtn();

  const ch = DATA?.brand?.telegramChannel || 'khoniaagaran';
  const modeTags = (r.dastgahs || []).map(d => {
    const m = MODE_BY_ID[d];
    return m ? `<button class="dt-tag mode" onclick="closeDetail();applyDrillFilter('mode','${esc(d)}','${esc(m.icon + ' ' + m.nameFa)}')">${esc(m.icon)} ${esc(m.nameFa)}</button>` : '';
  }).join('');
  const gTags = (r.gushehs || []).map(g => {
    const go = GUSHEH_BY_ID[g];
    return go ? `<button class="dt-tag" onclick="closeDetail();applyDrillFilter('gusheh','${esc(g)}','🎵 گوشهٔ ${esc(go.nameFa)}')">🎵 ${esc(go.nameFa)}</button>` : '';
  }).join('');

  const altCards = (r.altIds || []).map(aid => REEL_BY_ID[aid]).filter(Boolean).map(a => {
    const aMode = (a.dastgahs || []).map(d => MODE_BY_ID[d]?.nameFa || '').filter(Boolean)[0] || '';
    return `
      <div class="dt-alt-item" onclick="openDetail('${esc(a.id)}')">
        <span><strong>${esc(a.id)}</strong> — ${esc(a.album || aMode)}</span>
        <span style="color:var(--gold-soft);font-weight:900;">مقایسه ↗</span>
      </div>`;
  }).join('');

  const tgPostUrl = r.telegramMsgId ? `https://t.me/${ch}/${r.telegramMsgId}` : '';
  const mediaHtml = IS_LOCAL_PREVIEW && r.localVideoPath
    ? `<video controls playsinline preload="metadata" poster="${esc(r.cover)}" src="${esc(r.localVideoPath)}"></video>`
    : (r.cover ? `<img src="${esc(r.cover)}" alt="${esc(r.firstLine)}" />` : '');

  const verseTcLabel = r.verseStartSec != null ? ` (${fmtClock(r.verseStartSec)})` : '';

  document.getElementById('detail-content').innerHTML = `
    <div class="dt-hero">${mediaHtml}</div>

    <div class="dt-verse-card">
      <div class="dt-verse-text">${(r.verseLines || [r.firstLine]).map(esc).join('<br/>')}</div>
      ${r.poet ? `<div class="dt-poet">شعر: ${esc(r.poet)}</div>` : ''}
    </div>

    ${r.audioUrl ? `
      <div class="dt-audio-card">
        <div class="dt-audio-head">
          <span>🎧 شنیدن کلِ این اثر</span>
          <span style="font-size:11px;color:#99F6E4;">${r.trackLengthSec ? fmtClock(r.trackLengthSec) : 'نسخهٔ کامل'}</span>
        </div>
        ${r.trackTitle ? `<div style="font-size:11.5px;color:#CBD5E1;">${esc(r.trackTitle)}</div>` : ''}
        <div class="dt-audio-btns">
          <button class="btn-gold" onclick="playFullTrack('${esc(r.id)}', false)">▶ پخش از ابتدا</button>
          ${r.verseStartSec != null
            ? `<button class="btn-teal" onclick="playFullTrack('${esc(r.id)}', true)">📍 پرش به بیت${verseTcLabel}</button>`
            : `<button class="btn-teal" onclick="startRadio('mode:${esc((r.dastgahs || [])[0] || '')}')">📻 رادیو دستگاه</button>`}
        </div>
      </div>` : ''}

    <div class="dt-meta-grid">
      <div class="dt-meta-row"><span class="dt-meta-lbl">آواز:</span><span>${esc(r.vocalist)}</span></div>
      ${r.album ? `<div class="dt-meta-row"><span class="dt-meta-lbl">نام اثر:</span><span>${esc(r.album)}${r.year && !normalizeDigits(r.album).includes(normalizeDigits(r.year)) ? ' (' + toFa(r.year) + ')' : ''}</span></div>` : ''}
      ${r.instrumentalists ? `<div class="dt-meta-row"><span class="dt-meta-lbl">نوازندگان:</span><span>${esc(r.instrumentalists)}</span></div>` : ''}
      ${(modeTags || gTags) ? `<div class="dt-tags" style="margin-top:4px;">${modeTags}${gTags}</div>` : ''}
    </div>

    ${altCards ? `
      <div class="dt-alt-card">
        <div class="dt-alt-title">🔄 آرشیو تطبیقی — اجرای دیگر همین بیت</div>
        ${altCards}
      </div>` : ''}

    <div class="dt-actions-row">
      ${tgPostUrl ? `<button class="btn-gold dt-actions-full" onclick="openExternal('${esc(tgPostUrl)}', true)">🎬 تماشای ویدیو در کانال تلگرام</button>` : ''}
      ${r.reelUrl ? `<button class="btn-teal dt-actions-full" onclick="openExternal('${esc(r.reelUrl)}', false)">📸 مشاهدهٔ ریلز در اینستاگرام ↗</button>` : ''}
      <button class="btn-ghost" onclick="copyVerseCredit('${esc(r.id)}')">📋 کپی بیت و شناسنامه</button>
      <button class="btn-ghost" onclick="shareReel('${esc(r.id)}', false)">📤 اشتراک‌گذاری</button>
    </div>
  `;

  document.getElementById('detail-sheet').classList.add('open');
  document.getElementById('detail-content').scrollTop = 0;
  syncTelegramBackBtn();
}

function closeDetail() {
  OPEN_DETAIL_ID = null;
  const vid = document.querySelector('#detail-content video');
  if (vid && !vid.paused) try { vid.pause(); } catch {}
  document.getElementById('detail-sheet').classList.remove('open');
  syncTelegramBackBtn();
}

function syncDetailFavBtn() {
  const btn = document.getElementById('dt-fav-btn');
  if (!btn || !OPEN_DETAIL_ID) return;
  const on = SAVED_IDS.has(OPEN_DETAIL_ID);
  btn.classList.toggle('on', on);
  btn.textContent = on ? '♥' : '♡';
}

function toggleDetailFav() {
  if (OPEN_DETAIL_ID) toggleFavorite(OPEN_DETAIL_ID);
}

function openExternal(url, isTelegram) {
  if (isTelegram && TG?.openTelegramLink) TG.openTelegramLink(url);
  else if (TG?.openLink) TG.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

function copyVerseCredit(id) {
  const r = REEL_BY_ID[id];
  if (!r) return;
  const txt = [
    ...(r.verseLines || [r.firstLine]),
    '',
    r.vocalist,
    r.album,
    r.instrumentalists,
    r.poet ? `شعر: ${r.poet}` : '',
    '',
    '#خنیاگران',
  ].filter((x, i, a) => x || (i > 0 && a[i - 1])).join('\n');
  navigator.clipboard?.writeText(txt).then(() => toast('✅ بیت و شناسنامه کپی شد'));
}

function shareReel(id, isFal) {
  const r = REEL_BY_ID[id];
  if (!r) return;
  const bot = DATA?.brand?.telegramBot || 'khoniagaran_bot';
  const appShort = DATA?.brand?.miniAppShortName || 'app';
  const deepLink = `https://t.me/${bot}/${appShort}?startapp=${encodeURIComponent(id)}`;
  const text = isFal
    ? `🔮 فالِ آواز من با حافظ در خنیاگران:\n«${(r.verseLines || [r.firstLine]).join(' / ')}»\nمحمدرضا شجریان`
    : `🎶 «${(r.verseLines || [r.firstLine]).join(' / ')}» — محمدرضا شجریان (${r.album || ''})`;
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(deepLink)}&text=${encodeURIComponent(text)}`;
  openExternal(shareUrl, true);
}

/* Full-Track Persistent Audio Player & Radio Mode */
function resolveAudioSrc(rawUrl) {
  if (!rawUrl) return '';
  if (IS_LOCAL_PREVIEW) return `/api/catalog/audio-proxy?url=${encodeURIComponent(rawUrl)}`;
  return rawUrl;
}

function playFullTrack(id, jumpToVerse = false, fromRadio = false) {
  const r = REEL_BY_ID[id];
  if (!r || !r.audioUrl) {
    toast('صوت کامل این اثر هنوز متصل نشده است');
    return;
  }
  if (!fromRadio) {
    RADIO_QUEUE = [];
    RADIO_IDX = -1;
    document.getElementById('hdr-radio-btn')?.classList.remove('on');
    document.getElementById('mp-radio-tag').style.display = 'none';
    document.getElementById('mp-next').style.display = 'none';
  }
  haptic('light');
  AUDIO_CUR_ID = id;
  const aud = document.getElementById('global-audio');
  const bar = document.getElementById('mini-player');
  bar.style.display = 'block';
  document.body.classList.add('has-player');

  document.getElementById('mp-thumb').src = r.cover || 'assets/logo.png';
  document.getElementById('mp-title').textContent = `${r.firstLine}`;
  document.getElementById('mp-jump').style.display = r.verseStartSec != null ? 'inline-flex' : 'none';

  const src = resolveAudioSrc(r.audioUrl);
  const startAt = jumpToVerse && r.verseStartSec != null ? Math.max(0, r.verseStartSec) : 0;
  const startPlayback = () => {
    try { aud.currentTime = startAt; } catch {}
    aud.play().catch(() => toast('برای پخش، دکمهٔ ▶ را بزنید'));
    updateVerseMarker(r, aud.duration || r.trackLengthSec);
  };

  if (aud.dataset.rawUrl !== r.audioUrl) {
    aud.dataset.rawUrl = r.audioUrl;
    aud.src = src;
    aud.onloadedmetadata = startPlayback;
    aud.load();
  } else if (aud.readyState >= 1) {
    startPlayback();
  } else {
    aud.onloadedmetadata = startPlayback;
  }
  toast(jumpToVerse && r.verseStartSec != null ? `📍 پخش از بیتِ ریلز (${fmtClock(startAt)})` : `🎧 در حال پخش: ${r.firstLine}`);
}

function updateVerseMarker(r, totalDur) {
  const mk = document.getElementById('mp-verse-marker');
  if (!mk || !r || !totalDur || r.verseStartSec == null) {
    if (mk) mk.style.display = 'none';
    return;
  }
  const sPct = Math.max(0, Math.min(98, (r.verseStartSec / totalDur) * 100));
  const eSec = r.verseEndSec != null ? r.verseEndSec : (r.verseStartSec + 55);
  const wPct = Math.max(2.5, Math.min(100 - sPct, ((eSec - r.verseStartSec) / totalDur) * 100));
  mk.style.right = `${sPct}%`;
  mk.style.width = `${wPct}%`;
  mk.style.display = 'block';
}

function jumpToVerseStart() {
  const r = REEL_BY_ID[AUDIO_CUR_ID];
  const aud = document.getElementById('global-audio');
  if (!r || r.verseStartSec == null || !aud) return;
  try { aud.currentTime = Math.max(0, r.verseStartSec); aud.play(); } catch {}
  toast(`📍 پرش به بیت (${fmtClock(r.verseStartSec)})`);
}

function toggleAudioPlay() {
  const aud = document.getElementById('global-audio');
  if (!aud || !aud.src) return;
  if (aud.paused) aud.play().catch(() => {});
  else aud.pause();
}

function seekMiniPlayer(ev) {
  const aud = document.getElementById('global-audio');
  const wrap = document.getElementById('mp-progress-wrap');
  if (!aud || !aud.duration || !wrap) return;
  const rc = wrap.getBoundingClientRect();
  // RTL bar fills from right to left!
  const ratio = Math.max(0, Math.min(1, (rc.right - ev.clientX) / rc.width));
  aud.currentTime = ratio * aud.duration;
}

function openCurrentPlayingDetail() {
  if (AUDIO_CUR_ID) openDetail(AUDIO_CUR_ID);
}

function closeMiniPlayer() {
  const aud = document.getElementById('global-audio');
  if (aud) { aud.pause(); aud.removeAttribute('src'); aud.dataset.rawUrl = ''; }
  AUDIO_CUR_ID = null;
  RADIO_QUEUE = [];
  RADIO_IDX = -1;
  document.getElementById('mini-player').style.display = 'none';
  document.getElementById('hdr-radio-btn')?.classList.remove('on');
  document.body.classList.remove('has-player');
}

function startRadio(scope) {
  let pool = [];
  if (scope === 'saved') {
    pool = REELS.filter(r => SAVED_IDS.has(r.id) && r.audioUrl);
  } else if (scope && scope.startsWith('mode:')) {
    const mid = scope.slice(5);
    pool = REELS.filter(r => (r.dastgahs || []).includes(mid) && r.audioUrl);
  } else {
    pool = REELS.filter(r => r.audioUrl);
  }
  if (!pool.length) {
    toast('اثری با فایل صوتی کامل در این بخش نیست');
    return;
  }
  // Shuffle gently
  RADIO_QUEUE = [...pool].sort(() => Math.random() - 0.5).map(r => r.id);
  RADIO_IDX = 0;
  document.getElementById('hdr-radio-btn')?.classList.add('on');
  document.getElementById('mp-radio-tag').style.display = 'inline';
  document.getElementById('mp-next').style.display = 'inline-flex';
  playFullTrack(RADIO_QUEUE[0], false, true);
  toast(`📻 رادیو خنیاگران روشن شد (${toFa(RADIO_QUEUE.length)} اثر)`);
}

function startRadioFromCurrentFilter() {
  const list = getFilteredReels().filter(r => r.audioUrl);
  if (!list.length) return startRadio('all');
  RADIO_QUEUE = [...list].sort(() => Math.random() - 0.5).map(r => r.id);
  RADIO_IDX = 0;
  document.getElementById('hdr-radio-btn')?.classList.add('on');
  document.getElementById('mp-radio-tag').style.display = 'inline';
  document.getElementById('mp-next').style.display = 'inline-flex';
  playFullTrack(RADIO_QUEUE[0], false, true);
  toast(`📻 رادیو روشن شد (${toFa(RADIO_QUEUE.length)} اثر)`);
}

function playNextRadio() {
  if (!RADIO_QUEUE.length) return;
  RADIO_IDX = (RADIO_IDX + 1) % RADIO_QUEUE.length;
  playFullTrack(RADIO_QUEUE[RADIO_IDX], false, true);
}

/* Deep Link Router (Telegram start_param or URL ?startapp= / #AV-XXX) */
function handleDeepLink() {
  const params = new URLSearchParams(location.search);
  const startParam = (TG?.initDataUnsafe?.start_param || params.get('startapp') || location.hash.replace(/^#/, '') || '').trim();
  if (!startParam) return;
  if (startParam.toLowerCase() === 'fal') {
    switchView('fal');
    drawFal();
  } else if (startParam.startsWith('mode_')) {
    const mid = startParam.slice(5);
    const m = MODE_BY_ID[mid];
    if (m) applyDrillFilter('mode', mid, `${m.icon} ${m.nameFa}`);
  } else if (REEL_BY_ID[startParam.toUpperCase()]) {
    openDetail(startParam.toUpperCase());
  }
}

/* Wire Audio Events + Search Input + Bootstrap */
async function bootstrap() {
  initTelegramSDK();
  await loadSavedFavorites();

  const aud = document.getElementById('global-audio');
  aud.addEventListener('play', () => { document.getElementById('mp-play').textContent = '⏸'; });
  aud.addEventListener('pause', () => { document.getElementById('mp-play').textContent = '▶'; });
  aud.addEventListener('ended', () => {
    if (RADIO_QUEUE.length) playNextRadio();
    else document.getElementById('mp-play').textContent = '▶';
  });
  aud.addEventListener('timeupdate', () => {
    const cur = aud.currentTime || 0;
    const dur = aud.duration || REEL_BY_ID[AUDIO_CUR_ID]?.trackLengthSec || 0;
    document.getElementById('mp-time').textContent = `${fmtClock(cur)} / ${fmtClock(dur)}`;
    if (dur > 0) {
      document.getElementById('mp-progress-fill').style.width = `${Math.min(100, (cur / dur) * 100).toFixed(2)}%`;
    }
  });

  const inp = document.getElementById('search-input');
  inp.addEventListener('input', () => {
    VISIBLE_LIMIT = 24;
    document.getElementById('search-clear').classList.toggle('show', inp.value.length > 0);
    renderGrid();
  });

  const res = await fetch('./data/catalog.json?v=' + Date.now());
  DATA = await res.json();
  REELS = DATA.reels || [];
  REEL_BY_ID = {};
  REELS.forEach(r => { REEL_BY_ID[r.id] = r; });
  MODE_BY_ID = {};
  GUSHEH_BY_ID = {};
  (DATA.radif || []).forEach(m => {
    MODE_BY_ID[m.id] = m;
    (m.gushehs || []).forEach(g => { GUSHEH_BY_ID[g.id] = g; });
  });

  const st = DATA.stats || {};
  document.getElementById('hdr-stats').textContent = `${toFa(st.totalReels || REELS.length)} آواز`;

  renderSpotlight();
  renderGrid();
  handleDeepLink();
}

bootstrap().catch(err => {
  console.error(err);
  toast('خطا در بارگذاری داده‌های خنیاگران');
});
