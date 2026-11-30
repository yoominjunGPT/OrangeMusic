import { NS, armIdle, closeNow, nsApply, nsBegin, nsGo } from '../now-playing/transition.js';
import { previewSeek, refreshPlayback, seekPlayback } from '../player.js';
import { go, loadLibrary, searchMusic, songMenu } from '../screens.js';
import { api, showSettings, toast } from '../spotify/auth.js';
import { esc } from './render.js';
import { artFor, colorsAt, fillArt, genreOf } from '../features/browse-art.js';
import { $, $$ } from '../utils/dom.js';
import { state } from '../state.js';
import { openDevices } from '../player.js';
import { ownDeviceId, setWebVolume } from '../features/web-playback.js';

const st = (d) => `<svg viewBox="0 0 24 24" class="st">${d}</svg>`,
  fl = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;

export const IC = {
  home: fl(
    '<path d="M12 2.9 2.7 10.4V20a1.1 1.1 0 0 0 1.1 1.1h5.7v-6.2h5v6.2h5.7a1.1 1.1 0 0 0 1.1-1.1v-9.6z"/>',
  ),
  new: fl(
    '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/>',
  ),
  library: fl(
    '<mask id="lm"><rect width="24" height="24" fill="#fff"/><g fill="#000"><circle cx="9.6" cy="16.2" r="2"/><rect x="11.2" y="8" width="1.5" height="8.4"/><path d="M11.2 8l5 1.3v2l-5-1.3z"/></g></mask><rect x="3" y="3" width="18" height="18" rx="4.5" mask="url(#lm)"/>',
  ),
  search: st('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>'),
  share: st(
    '<path d="M12 3.5v11M7.5 8 12 3.5 16.5 8"/><path d="M6 11.5H5a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 5 20.5h14a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5h-1"/>',
  ),
  clock: st('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  play: fl(
    '<path d="M7 4.5v15l12.5-7.5z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  ),
  pause: fl(
    '<rect x="5.5" y="4" width="4.6" height="16" rx="1.2"/><rect x="13.9" y="4" width="4.6" height="16" rx="1.2"/>',
  ),
  next: fl(
    '<path d="M3.5 5.5v13l9-6.5zM12.5 5.5v13l9-6.5z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  ),
  prev: fl(
    '<path d="M20.5 5.5v13l-9-6.5zM11.5 5.5v13l-9-6.5z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  ),
  shuffle: st(
    '<path d="M3 7h3.5c4 0 5 10 9 10H21M3 17h3.5c1.3 0 2.2-.8 3-2M14.5 8.2c.8-.7 1.6-1.2 2.5-1.2H21M18.5 4 21.5 7l-3 3M18.5 14l3 3-3 3"/>',
  ),
  repeat: st(
    '<path d="M17 3.5 20.5 7 17 10.5M20.5 7H8a4.5 4.5 0 0 0-4.5 4.5V12M7 20.5 3.5 17 7 13.5M3.5 17H16a4.5 4.5 0 0 0 4.5-4.5V12"/>',
  ),
  star: st(
    '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9-4.3-4.1 5.9-.8z"/>',
  ),
  starFill: fl(
    '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9-4.3-4.1 5.9-.8z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  ),
  dots: fl(
    '<circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/>',
  ),
  lyrics: st(
    '<path d="M5 4h14a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 5 4z"/><path d="M8 9h8M8 12.5h5"/>',
  ),
  airplay: st(
    '<path d="M6 17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-1"/><path d="m12 14 5 6H7z"/>',
  ),
  queue: st('<path d="M4 6.5h16M4 12h16M4 17.5h10"/>'),
  infinity: st(
    '<path d="M12 12c2-3 3.5-4 5.2-4a4 4 0 0 1 0 8c-1.7 0-3.2-1-5.2-4Zm0 0c-2-3-3.5-4-5.2-4a4 4 0 0 0 0 8c1.7 0 3.2-1 5.2-4Z"/>',
  ),
  mix: st('<circle cx="8.5" cy="12" r="4"/><circle cx="15.5" cy="12" r="4" fill="currentColor"/>'),
  viewTiles: fl(
    '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
  ),
  viewList: st(
    '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2.6"/>',
  ),
  grip: st('<path d="M5 9h14M5 12h14M5 15h14"/>'),
  plus: st('<path d="M12 5v14M5 12h14"/>'),
  recs: fl(
    '<path d="M10 2.5l1.9 5.1 5.1 1.9-5.1 1.9L10 16.5l-1.9-5.1L3 9.5l5.1-1.9z"/><path d="M18 13l.9 2.6 2.6.9-2.6.9L18 20l-.9-2.6-2.6-.9 2.6-.9z"/>',
  ),
  heart: st(
    '<path d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.8 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.4 0 5.7 3.3 4.5 6.7-1.7 4.7-9.2 9.3-9.2 9.3z"/>',
  ),
  heartFill: fl(
    '<path d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.8 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.4 0 5.7 3.3 4.5 6.7-1.7 4.7-9.2 9.3-9.2 9.3z"/>',
  ),
  chart: st('<path d="M5 20V11M12 20V5M19 20v-6"/>'),
  friends: st(
    '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c0-3.2 2.5-5 5.5-5s5.5 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M15.5 14.2c3 .2 5 1.9 5 4.8"/>',
  ),
  gear: st(
    '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  ),
  person: fl('<circle cx="12" cy="8.5" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/>'),
  vol0: fl('<path d="M3 9.5v5h3.5l5 4v-13l-5 4z"/>'),
  vol1: fl(
    '<path d="M3 9.5v5h3.5l5 4v-13l-5 4z"/><path class="stp" d="M15 9a4.5 4.5 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11"/>',
  ),
  icpl: st(
    '<path d="M3.5 6.5h12M3.5 11.5h12M3.5 16.5h6M19 8v8.5"/><circle cx="17" cy="16.7" r="2"/>',
  ),
  icar: st(
    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  ),
  ical: st('<rect x="3.5" y="6.5" width="17" height="14" rx="2.5"/><path d="M6.5 3.5h11"/>'),
  icso: st(
    '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  ),
};

export const SCR = {
  home: '홈',
  new: '새로운 음악',
  recs: '추천곡',
  library: '보관함',
  search: '검색',
};

function syncArt() {
  $('#nowPlaying').classList.toggle('playing', !!state.isPlaying);
}

export function setPlay() {
  const h = IC[state.isPlaying ? 'pause' : 'play'];
  if (setPlay.h !== h) {
    const first = !setPlay.h;
    setPlay.h = h;
    $('#miniPlay').innerHTML = h;
    $('#nowPlay').innerHTML = h;
    // Play ⇄ pause: the new icon grows in with a small spring instead of snapping.
    if (!first && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      ['#miniPlay svg', '#nowPlay svg'].forEach((q) =>
        $(q)?.animate(
          [
            { transform: 'scale(.45)', opacity: 0 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 320, easing: 'cubic-bezier(.34,1.56,.64,1)' },
        ),
      );
  }
  if (Date.now() >= state.artHold) syncArt();
}

/** One browse card: two-colour gradient, title, and tilted album art (icon until it loads). */
function catCard(c, i) {
  const [c1, c2] = colorsAt(i);
  const g = genreOf(c.name);
  const url = c.icon || artFor(c.name);
  const click = c.id
    ? `openCategory('${esc(c.id)}','${encodeURIComponent(c.name)}')`
    : `quickSearch('${encodeURIComponent(c.name)}')`;
  return (
    `<button class="cat${url ? ' hasart' : ''}" style="--c1:${c1};--c2:${c2};--i:${i}" data-cat="${esc(c.name)}" onclick="${click}">` +
    `<span class="catglow"></span><span class="caticon">${g.icon}</span>` +
    `<span class="catart">${url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" onload="this.parentNode.parentNode.classList.add('artin')">` : ''}</span>` +
    `<b>${esc(c.name)}</b></button>`
  );
}

/** Puts newly found art on its card, fading it in over the icon. */
function showCatArt(name, url) {
  const card = [...document.querySelectorAll('#browseGrid .cat')].find(
    (b) => b.dataset.cat === name,
  );
  if (!card || card.classList.contains('hasart')) return;
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  img.onload = () => {
    card.querySelector('.catart').append(img);
    card.classList.add('hasart');
    requestAnimationFrame(() => card.classList.add('artin'));
  };
  img.src = url;
}

export function renderCats() {
  const grid = $('#browseGrid');
  if (!grid) return;
  const html = state.cats.map(catCard).join('');
  if (grid.dataset.html === html) return;
  // The cards slide in only the first time; later updates (Spotify's list arriving) just swap.
  grid.classList.toggle('enter', !grid.dataset.html);
  grid.dataset.html = html;
  grid.innerHTML = html;
  if (state.token) setTimeout(() => fillArt(showCatArt), 1500);
}

export function showBrowse() {
  $('#searchContent').innerHTML =
    '<div class="heading"><h2>카테고리 둘러보기</h2></div><div class="cats" id="browseGrid"></div>';
  renderCats();
}

export function quickSearch(q) {
  go('search');
  $('#searchInput').value = decodeURIComponent(q);
  searchMusic();
}

export function openLib(k) {
  state.libKind = k;
  $('#libMenu').hidden = true;
  $('#libHead').hidden = true;
  $('#libBack').hidden = false;
  $('#libTitle').textContent = {
    playlists: '플레이리스트',
    artists: '아티스트',
    albums: '앨범',
    songs: '노래',
  }[k];
  loadLibrary(k);
}

export function backLib() {
  state.libKind = 'recent';
  $('#libMenu').hidden = false;
  $('#libHead').hidden = false;
  $('#libBack').hidden = true;
  $('#libTitle').textContent = '보관함';
  loadLibrary('recent');
}

export function showDevice() {
  openDevices();
}

async function volTarget() {
  if (state.lastDev?.id) return state.lastDev.id;
  try {
    const r = await api('/me/player/devices'),
      d = (r.devices || []).find((x) => x.is_active) || (r.devices || [])[0];
    if (d) {
      state.lastDev = d;
      return d.id;
    }
  } catch (e) {}
  return '';
}

async function setVolume(v, quiet) {
  // Playing in this browser: set it on the browser player itself (instant, no request).
  // Spotify's volume request does not reach the browser player reliably.
  const dev = state.lastDev?.id;
  if ((!dev || dev === ownDeviceId()) && (await setWebVolume(v).catch(() => false))) return;
  const NO =
    '이 기기는 Spotify가 앱에서 음량 조절을 허용하지 않아요. 기기의 음량 버튼을 사용해 주세요';
  if (state.lastDev && state.lastDev.supports_volume === false) {
    if (!quiet || Date.now() - (window.__nvt || 0) > 3000) {
      window.__nvt = Date.now();
      toast(NO);
    }
    return;
  }
  try {
    const id = await volTarget();
    await api(
      '/me/player/volume?volume_percent=' + v + (id ? '&device_id=' + encodeURIComponent(id) : ''),
      'PUT',
    );
  } catch (e) {
    if (!quiet || Date.now() - (window.__nvt || 0) > 3000) {
      window.__nvt = Date.now();
      toast(
        /volume|restrict|disallow|control/i.test(e.message)
          ? NO
          : /no active device|device/i.test(e.message)
            ? '재생 중인 기기가 없어요. Spotify에서 먼저 재생해 주세요'
            : e.message,
      );
    }
    state.volHold = 0;
    setTimeout(refreshPlayback, 400);
  }
}

/** While dragging: this browser follows at once; other devices at most every 300 ms. */
function liveVolume(v) {
  const n = Date.now();
  const own = !state.lastDev?.id || state.lastDev.id === ownDeviceId();
  if (own || n - state.volT > 300) {
    state.volT = n;
    setVolume(v, true);
  }
  paintVolIcons(v);
}

/** The speaker icons react to the volume (quiet side dims, loud side grows a little). */
function paintVolIcons(v) {
  const box = $('#nowPlaying .volume');
  if (box) box.style.setProperty('--vol', v / 100);
}

const TC = [...document.querySelectorAll('meta[name=theme-color]')],
  TC0 = TC.map((m) => m.content);

export function setTheme(on) {
  TC.forEach((m, i) => (m.content = on ? state.tintCol || '#4a4a50' : TC0[i]));
}

export function layoutVars() {
  const r = document.documentElement.style,
    mob = matchMedia('(pointer:coarse)').matches && innerWidth <= 820;
  const sh = mob ? screen.height : innerHeight,
    off = mob ? Math.min(100, Math.max(0, screen.height - innerHeight)) : 0;
  r.setProperty('--sh', sh + 'px');
  r.setProperty('--off', off + 'px');
  // Wide/landscape player (styles/features.css): lay out at >= 720px tall, then scale down.
  const MIN_H = 720;
  r.setProperty('--npH', Math.max(innerHeight, MIN_H) + 'px');
  r.setProperty('--npScale', String(Math.min(1, innerHeight / MIN_H)));
}

export function tint(u) {
  if (tint.u === u) return;
  tint.u = u;
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 8;
      const x = c.getContext('2d');
      x.drawImage(im, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 4).data;
      let r = 0,
        g = 0,
        b = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
      }
      const k = 0.72 / n;
      state.tintCol = 'rgb(' + ((r * k) | 0) + ',' + ((g * k) | 0) + ',' + ((b * k) | 0) + ')';
      $('#nowPlaying').style.setProperty('--bgc', state.tintCol);
      if ($('#nowPlaying').classList.contains('show')) setTheme(true);
    } catch (e) {}
  };
  im.src = u;
}

function bindSlider(sl, onInput, onCommit, onState) {
  const inp = sl.querySelector('input'),
    min = +inp.min,
    max = +inp.max,
    span = max - min;
  let pid = null,
    x0 = 0,
    r0 = 0,
    v0 = 0,
    touch = false;
  const apply = (r) => {
    r = Math.min(1, Math.max(0, r));
    const v = Math.round(min + r * span);
    inp.value = v;
    sl.style.setProperty('--p', ((v - min) / span) * 100 + '%');
    onInput(v);
  };
  sl.addEventListener('pointerdown', (e) => {
    if (pid !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pid = e.pointerId;
    try {
      sl.setPointerCapture(pid);
    } catch (_) {}
    const b = sl.getBoundingClientRect();
    v0 = +inp.value;
    x0 = e.clientX;
    r0 = (v0 - min) / span;
    touch = e.pointerType !== 'mouse';
    sl.classList.remove('snap');
    sl.classList.add('press');
    onState && onState(true);
    if (!touch) apply((e.clientX - b.left) / b.width);
    e.preventDefault();
  });
  sl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const b = sl.getBoundingClientRect();
    apply(touch ? r0 + (e.clientX - x0) / b.width : (e.clientX - b.left) / b.width);
  });
  const end = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    sl.classList.remove('press');
    onState && onState(false);
    if (e.type === 'pointerup' && +inp.value !== v0) onCommit(+inp.value);
  };
  sl.addEventListener('pointerup', end);
  sl.addEventListener('pointercancel', end);
  inp.addEventListener('input', () => {
    sl.style.setProperty('--p', ((inp.value - min) / span) * 100 + '%');
    onInput(+inp.value);
  });
  inp.addEventListener('change', () => onCommit(+inp.value));
}

export function nowMenu() {
  if (!state.current) return showSettings();
  songMenu(
    state.current.id,
    state.current.uri,
    encodeURIComponent(state.current.external_urls?.spotify || ''),
  );
}

export const atBot = () =>
  scrollY > 80 && innerHeight + scrollY >= document.documentElement.scrollHeight - 24;

function flipBottom() {
  let b = $('#bottom');
  b.classList.toggle('min');
  state.bFlip = !b.classList.contains('min');
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  $$('[data-ic]').forEach((e) => (e.innerHTML = IC[e.dataset.ic]));
  setPlay();
  showBrowse();
  layoutVars();
  addEventListener('resize', layoutVars);
  addEventListener('orientationchange', () => setTimeout(layoutVars, 300));
  bindSlider(
    $('#seekSl'),
    previewSeek,
    (v) => {
      state.seekHold = Date.now() + 1800;
      seekPlayback(v);
    },
    (d) => {
      state.seekDrag = d;
      if (d) state.seekHold = 0;
    },
  );
  bindSlider(
    $('#volSl'),
    liveVolume,
    (v) => {
      state.volHold = Date.now() + 2500;
      setVolume(v);
    },
    (d) => {
      state.volDrag = d;
      if (d) state.volHold = 0;
    },
  );
  (() => {
    const n = $('#nowPlaying'),
      sc = n.querySelector('.nowscroll');
    let y0 = 0,
      dy = 0,
      drag = false,
      live = false,
      hist = [];
    /* 아래로 끌어 닫기: 손가락을 따라 시트 위쪽 가장자리가 1:1로 내려가며(p=1-dy/거리) 전환도 같이 진행, 놓으면 스프링으로 마무리 */
    const dist = () => Math.max(300, NS.g ? NS.g.r.top : 600);
    const fin = (ok) => {
      if (!drag) return;
      drag = false;
      if (!live) return;
      live = false;
      const a = hist[0],
        z = hist[hist.length - 1],
        vy = z && a && z[0] > a[0] ? ((z[1] - a[1]) / (z[0] - a[0])) * 1000 : 0,
        v0 = -vy / dist();
      if (ok && ((dy > n.offsetHeight / 2 && vy > -600) || (vy > 650 && dy > 14))) {
        /* 화면 가운데를 지나 놓거나, 가운데 전이라도 아래로 세게 튕기면(≥650px/s) 닫힘. 가운데를 넘었어도 위로 세게 튕기면 다시 열림 */ clearTimeout(
          state.idleT,
        );
        setTheme(false);
        n.classList.remove('show');
        nsGo(0, v0, 13, true);
      } else nsGo(1, v0, 22, true);
    };
    n.addEventListener(
      'touchstart',
      (e) => {
        if (
          !n.classList.contains('show') ||
          NS.on ||
          sc.scrollTop > 0 ||
          e.target.closest('input,.sl,#lyricsView,#queueView')
        )
          return;
        y0 = e.touches[0].clientY;
        dy = 0;
        drag = true;
        live = false;
        hist = [[performance.now(), 0]];
      },
      {
        passive: true,
      },
    );
    n.addEventListener(
      'touchmove',
      (e) => {
        if (!drag || window.__hs) return;
        dy = e.touches[0].clientY - y0;
        if (dy <= 0 && !live) return;
        e.preventDefault();
        if (!live) {
          live = true;
          nsBegin(false);
        }
        hist.push([performance.now(), dy]);
        if (hist.length > 6) hist.shift();
        cancelAnimationFrame(NS.raf);
        NS.raf = 0;
        NS.p = 1 - Math.max(0, dy) / dist();
        NS.s = 1;
        NS.v = NS.sv = 0;
        nsApply(NS.p, 1);
      },
      {
        passive: false,
      },
    );
    n.addEventListener('touchend', () => fin(true));
    n.addEventListener('touchcancel', () => fin(false));
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeNow();
    });
  })();
  (() => {
    const n = $('#nowPlaying'),
      lv = $('#lyricsView');
    let eat = false,
      eatT = 0;
    n.addEventListener(
      'pointerdown',
      (e) => {
        if (!n.classList.contains('lyr')) return;
        if (n.classList.contains('idle')) {
          e.stopPropagation();
          eat = true;
          clearTimeout(eatT);
          eatT = setTimeout(() => (eat = false), 700);
        }
        armIdle();
      },
      true,
    );
    n.addEventListener(
      'click',
      (e) => {
        if (eat) {
          e.stopPropagation();
          e.preventDefault();
          eat = false;
        }
      },
      true,
    );
    ['touchstart', 'touchmove', 'wheel', 'keydown'].forEach((t) =>
      n.addEventListener(
        t,
        () => {
          if (n.classList.contains('lyr') && !n.classList.contains('idle')) armIdle();
        },
        {
          capture: true,
          passive: true,
        },
      ),
    );
    ['touchstart', 'wheel'].forEach((t) =>
      lv.addEventListener(
        t,
        () => {
          state.userScroll = Date.now() + 3500;
        },
        {
          passive: true,
        },
      ),
    );
  })();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((t) =>
    document.addEventListener(t, (e) => e.preventDefault()),
  );
  if (
    navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand)) &&
    !/Mobile.*Safari.*Version/.test(navigator.userAgent)
  )
    document.documentElement.classList.add('lg');
  addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        return;
      }
      if (e.deltaY > 0 && atBot()) {
        if (!state.wheelLock) flipBottom();
        state.wheelLock = true;
        clearTimeout(state.wheelT);
        state.wheelT = setTimeout(() => (state.wheelLock = false), 350);
      }
    },
    {
      passive: false,
    },
  );
  addEventListener(
    'touchstart',
    (e) => {
      state.touchY = e.touches[0].clientY;
      state.touchDone = false;
    },
    {
      passive: true,
    },
  );
  addEventListener(
    'touchmove',
    (e) => {
      if (state.touchDone || !atBot()) return;
      if (state.touchY - e.touches[0].clientY > 24) {
        state.touchDone = true;
        flipBottom();
      }
    },
    {
      passive: true,
    },
  );
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) e.preventDefault();
  });
  addEventListener(
    'scroll',
    () => {
      if (scrollX) scrollTo(0, scrollY);
    },
    {
      passive: true,
    },
  );
  (() => {
    const hosts = ['#miniTitle', '#miniArtist', '#nowTitle', '#nowArtist']
        .map((q) => $(q))
        .filter(Boolean),
      GAP = 32,
      timers = new Map();
    function render(el, t) {
      el.classList.remove('over');
      el.style.removeProperty('--md');
      el.style.removeProperty('--mt');
      el.replaceChildren();
      if (!t) {
        el.classList.remove('mq-host');
        return;
      }
      el.classList.add('mq-host');
      const sp = document.createElement('span'),
        a = document.createElement('span'),
        b = document.createElement('span');
      sp.className = 'mq';
      a.className = 'mq-a';
      b.className = 'mq-b';
      b.setAttribute('aria-hidden', 'true');
      a.textContent = t;
      b.textContent = t;
      sp.append(a, b);
      el.appendChild(sp);
      measure(el);
    }
    function measure(el) {
      const sp = el.firstElementChild;
      if (!sp || !sp.classList.contains('mq')) return;
      const w = sp.firstElementChild.offsetWidth,
        c = el.clientWidth,
        over = c > 0 && w > c + 1;
      if (!over) {
        el.classList.remove('over');
        return;
      }
      const D = w + GAP,
        md = -D + 'px',
        mt = Math.max(6, D / 38 / 0.8).toFixed(2) + 's';
      if (el.style.getPropertyValue('--md') !== md) el.style.setProperty('--md', md);
      if (el.style.getPropertyValue('--mt') !== mt) el.style.setProperty('--mt', mt);
      el.classList.add('over');
    }
    const later = (el) => {
      clearTimeout(timers.get(el));
      timers.set(
        el,
        setTimeout(() => measure(el), 150),
      );
    };
    hosts.forEach((el) => {
      let txt = el.textContent || '';
      Object.defineProperty(el, 'textContent', {
        configurable: true,
        get() {
          return txt;
        },
        set(v) {
          v = v == null ? '' : String(v);
          if (v === txt && el.firstElementChild?.classList.contains('mq')) return;
          txt = v;
          render(el, v);
        },
      });
      render(el, txt);
      new ResizeObserver(() => later(el)).observe(el);
    });
    if (document.fonts?.ready) document.fonts.ready.then(() => hosts.forEach(measure));
    addEventListener('load', () => hosts.forEach(measure));
  })();
}
