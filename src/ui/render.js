import { loadDevices, refreshPlayback } from '../player.js';
import { loadCategories, loadHome, loadLibrary } from '../screens.js';
import { api, toast } from '../spotify/auth.js';
import { $$ } from '../utils/dom.js';
import { state } from '../state.js';
import { syncHistory } from '../features/history.js';
import { rememberAlbum, rememberTrack } from '../features/tracks.js';

export function art(x) {
  return (
    x?.album?.images?.[0]?.url ||
    x?.images?.[0]?.url ||
    'https://placehold.co/500x500/e2e2e5/777?text=Music'
  );
}

/** Value for a CSS url(), safe for any image URL (quotes and parens are percent-encoded). */
export function cssUrl(u) {
  const safe = String(u).replace(
    /['"()\\\s]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'),
  );
  return `url('${safe}')`;
}

export function artistNames(x) {
  return (x?.artists || []).map((a) => a.name).join(', ');
}

export function esc(s = '') {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );
}

export function tile(x, type = 'album') {
  rememberAlbum(x);
  let image = art(x),
    subtitle =
      type === 'artist'
        ? '아티스트'
        : type === 'playlist'
          ? x.owner?.display_name || '플레이리스트'
          : artistNames(x);
  return `<div class="tile" onclick="openDetail('${type}','${x.id}')"><img decoding="async" class="${type}" src="${image}" alt=""><b>${esc(x.name)}</b><small>${esc(subtitle)}</small></div>`;
}

export function shelf(x, type = 'album') {
  rememberAlbum(x);
  return `<div class="album ${type}" onclick="openDetail('${type}','${x.id}')"><img decoding="async" class="art ${type}" src="${art(x)}" alt=""><b>${esc(x.name)}</b><small>${esc(type === 'playlist' ? x.owner?.display_name || '플레이리스트' : artistNames(x))}</small></div>`;
}

/** One album row (list view of 새로운 음악): cover, name, artist · year · type. */
export function albumRow(x) {
  rememberAlbum(x);
  const kind =
    x.album_type === 'single' ? '싱글' : x.album_type === 'compilation' ? '컴필레이션' : '앨범';
  const meta = [artistNames(x), (x.release_date || '').slice(0, 10).replace(/-/g, '.'), kind]
    .filter(Boolean)
    .join(' · ');
  return `<div class="song albumrow" onclick="openDetail('album','${x.id}')"><img decoding="async" class="songart" src="${art(x)}" alt="" loading="lazy"><div class="songmeta"><b>${esc(x.name)}</b><small>${esc(meta)}</small></div><i class="chev" aria-hidden="true"></i></div>`;
}

/**
 * One track row. Album pages pass `numbered` (track number instead of artwork) and hide
 * the artist line when it matches the album artist, like Apple Music.
 * What a tap plays:
 *  - `ctx` (album/playlist URI): this song, then the rest of that album/playlist;
 *  - `list` + `i` (a list saved with rememberList): this song and the ones after it;
 *  - otherwise just this song.
 * Note: also used as `array.map(song)`, so the 2nd argument may be an index number.
 */
export function song(x, opts) {
  const {
    numbered = false,
    albumArtists = '',
    ctx = '',
    list = '',
    i = 0,
  } = typeof opts === 'object' && opts ? opts : {};
  let t = x.track || x;
  rememberTrack(t);
  const artists = artistNames(t);
  const play = ctx
    ? `playInContext('${esc(ctx)}','${esc(t.uri)}')`
    : list
      ? `playListAt('${esc(list)}',${i})`
      : `playTrack('${esc(t.uri)}')`;
  const lead = numbered
    ? `<span class="songnum" onclick="${play}">${t.track_number || ''}</span>`
    : `<img decoding="async" class="songart" src="${art(t)}" onclick="${play}">`;
  let sub = esc(artists) + (t.album?.name ? ' · ' + esc(t.album.name) : '');
  if (numbered) sub = artists && artists !== albumArtists ? esc(artists) : '';
  const explicit = t.explicit ? '<i class="explicit" aria-label="Explicit">E</i>' : '';
  return `<div class="song${numbered ? ' num' : ''}">${lead}<div class="songmeta" onclick="${play}"><b>${esc(t.name)}${explicit}</b>${sub ? `<small>${sub}</small>` : ''}</div><button class="songaction" onclick="songMenu('${t.id}','${t.uri}','${encodeURIComponent(t.external_urls?.spotify || '')}')">•••</button></div>`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitImgs(els, ms = 8000) {
  // Lazy images below the fold only load when scrolled to, so don't wait for them.
  const imgs = els
    .flatMap((e) => [...e.querySelectorAll('img')])
    .filter((i) => !i.complete && i.loading !== 'lazy');
  return imgs.length
    ? Promise.race([
        Promise.all(
          imgs.map(
            (i) =>
              new Promise((r) => {
                i.addEventListener('load', r, {
                  once: true,
                });
                i.addEventListener('error', r, {
                  once: true,
                });
              }),
          ),
        ),
        sleep(ms),
      ])
    : Promise.resolve();
}

async function revealAll() {
  // Only the images already on screen, and not for long: a slow image must not keep the
  // whole app hidden.
  await waitImgs($$('.gate'), 800);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  document.body.classList.remove('boot');
}

const gateObs = new MutationObserver((ms) => {
  const boot = document.body.classList.contains('boot');
  new Set(ms.map((m) => m.target)).forEach((el) => {
    if (el.dataset.still) {
      delete el.dataset.still;
      return;
    }
    if (boot) return;
    el.classList.add('gating');
    waitImgs([el], 6000).then(() => requestAnimationFrame(() => el.classList.remove('gating')));
  });
});

function paintAvatar(name, img) {
  let ch = (name || '♪').trim().charAt(0).toUpperCase();
  $$('.avatar').forEach((b) => {
    b.classList.add('on');
    if (!img) {
      b.classList.remove('photo');
      b.textContent = ch;
      return;
    }
    b.classList.add('photo');
    if (b.dataset.src === img && b.querySelector('img')) return;
    b.dataset.src = img;
    let im = new Image();
    im.alt = '';
    im.decoding = 'async';
    im.onerror = () => {
      b.classList.remove('photo');
      delete b.dataset.src;
      b.textContent = ch;
    };
    im.onload = () => {
      b.replaceChildren(im);
    };
    im.src = img;
  });
}

/**
 * A missing element right after a deploy means the browser mixed old cached scripts with the
 * new page. Reload once to get matching files (sw.js prevents this from happening again).
 */
function handleLoadError(e) {
  const stale = e instanceof TypeError && /null|undefined/.test(e.message);
  if (stale && !sessionStorage.getItem('om_reloaded')) {
    sessionStorage.setItem('om_reloaded', '1');
    // Wait (briefly) for sw.js so the reload re-checks every file with the server.
    const ready = navigator.serviceWorker?.ready ?? Promise.resolve();
    Promise.race([ready, sleep(3000)]).then(() => location.reload());
    return;
  }
  console.error(e);
  toast(stale ? '화면을 불러오지 못했어요. 새로고침(Ctrl+F5)해 주세요.' : e.message);
}

/**
 * Start-up after login. The screen appears as soon as 최근 재생 is drawn (at most 2.5 s),
 * not after everything: the other sections fade in by themselves when they arrive
 * (see gateObs). The recommendations start right away too ('om:login'), sharing the
 * requests the home screen makes.
 */
export async function init() {
  let shown = false;
  const show = () => {
    if (shown) return;
    shown = true;
    revealAll();
  };
  try {
    const me = api('/me').then((me) => {
      let ph = (me.images || [])
        .filter((i) => i?.url)
        .sort((a, b) => (b.width || 0) - (a.width || 0))[0];
      let img = ph ? ph.url : '';
      paintAvatar(me.display_name || me.id, img);
      try {
        localStorage.setItem(
          'om_me',
          JSON.stringify({
            name: me.display_name || me.id || '',
            img,
          }),
        );
      } catch (e) {}
    });
    // Each section loads on its own: one failing must not leave the others empty.
    const parts = Promise.allSettled([loadHome(show), loadLibrary(), loadCategories(), me]);
    window.dispatchEvent(new Event('om:login'));
    setTimeout(show, 2500);
    const failed = (await parts).find((p) => p.status === 'rejected');
    if (failed) handleLoadError(failed.reason);
    show();
    await loadDevices();
    await refreshPlayback();
    window.dispatchEvent(new Event('om:ready'));
    syncHistory().catch(() => {});
  } catch (e) {
    handleLoadError(e);
    document.body.classList.remove('boot');
  }
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  $$('.gate').forEach((el) =>
    gateObs.observe(el, {
      childList: true,
    }),
  );
  setTimeout(() => document.body.classList.remove('boot'), 12000);
  try {
    let c = JSON.parse(localStorage.getItem('om_me') || 'null');
    if (c && state.token) paintAvatar(c.name, c.img);
  } catch (e) {}
}
