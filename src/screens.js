import { addToQueue, saveTrack } from './player.js';
import { api, toast } from './spotify/auth.js';
import { IC, SCR, backLib, openLib, quickSearch } from './ui/controls.js';
import { albumRow, art, artistNames, esc, shelf, song, tile } from './ui/render.js';
import { $, $$ } from './utils/dom.js';
import { state } from './state.js';
import { myNewReleases } from './features/library.js';
import { settings } from './settings.js';
import { knownAlbum, knownTrack, rememberAlbum, rememberList } from './features/tracks.js';
import { actionSheet } from './ui/sheet.js';
import { runSearch } from './pages/search.js';
import { leaveArtist, renderArtist } from './pages/artist.js';
import { closeNow } from './now-playing/transition.js';

let newAlbums = null; // last "내 아티스트의 새 앨범" result

/** 새로운 음악 tab: tiles or a list, depending on 설정 → 보기 방식. */
export function renderNewMusic() {
  const box = $('#newGrid');
  if (!box || !newAlbums) return;
  const list = settings.newView === 'list';
  box.classList.toggle('list', list);
  box.classList.toggle('grid', !list);
  box.innerHTML =
    newAlbums.map((x) => (list ? albumRow(x) : tile(x, 'album'))).join('') ||
    '<div class="empty">내 아티스트의 새 앨범을 찾지 못했어요.</div>';
}

/**
 * 홈 / 새로운 음악 sections. Each section loads and appears on its own, in parallel;
 * `onFirst` is called as soon as the first one (최근 재생) is on screen.
 * Spotify removed /browse/featured-playlists for apps like this one, so playlists come
 * from search and your own playlists.
 */
export async function loadHome(onFirst = () => {}) {
  const S = (p) =>
    p.then(
      (v) => v || {},
      (e) => ({
        __err: e.message,
      }),
    );
  const recent = (async () => {
    const rr = await S(api('/me/player/recently-played?limit=50'));
    if (rr.__err) toast('최근 재생을 불러오지 못했어요: ' + rr.__err);
    // 최근 재생 (앨범 중복 제거, 비면 저장한 곡의 앨범)
    state.recent = (rr.items || []).map((x) => x.track).filter((x) => x?.album);
    let seen = {},
      ra = state.recent
        .map((x) => x.album)
        .filter((a) => a && a.id && !seen[a.id] && (seen[a.id] = 1))
        .slice(0, 10);
    if (!ra.length) {
      const sv = await S(api('/me/tracks?limit=50'));
      seen = {};
      ra = (sv.items || [])
        .map((x) => x.track?.album)
        .filter((a) => a && a.id && !seen[a.id] && (seen[a.id] = 1))
        .slice(0, 10);
    }
    $('#recentShelf').innerHTML = ra.length
      ? ra.map((x) => shelf(x, 'album')).join('')
      : '<div class="empty">최근 재생한 음악이 없어요.</div>';
  })().finally(onFirst);

  // 요즘 자주 듣는 곡 (same request as the recommendations, so it is shared)
  const top = (async () => {
    const tr = await S(api('/me/top/tracks?time_range=short_term&limit=30'));
    const tt = (tr.items || []).filter((x) => x && x.id).slice(0, 10);
    rememberList('top', tt);
    $('#newTop').innerHTML = tt.map((x, i) => song(x, { list: 'top', i })).join('');
    $('#secTop').hidden = !tt.length;
  })();

  // 추천 플레이리스트: two searches at once, then my playlists if still short
  const playlists = (async () => {
    const rs = await Promise.all(
      ['K-pop', 'Top Hits'].map((q) =>
        S(api('/search?type=playlist&limit=10&q=' + encodeURIComponent(q))),
      ),
    );
    let perr = rs.find((r) => r.__err)?.__err || '';
    const seen = {};
    let ps = rs
      .flatMap((r) => r.playlists?.items || [])
      .filter((x) => x && x.id && !seen[x.id] && (seen[x.id] = 1))
      .slice(0, 12);
    if (ps.length < 6) {
      const mp = await S(api('/me/playlists?limit=50'));
      if (mp.__err) perr = perr || mp.__err;
      ps = ps
        .concat((mp.items || []).filter((x) => x && x.id && !seen[x.id] && (seen[x.id] = 1)))
        .slice(0, 12);
    }
    const none =
      '<div class="empty">추천 플레이리스트를 불러올 수 없어요.' +
      (perr ? '<br><small>' + esc(perr) + '</small>' : '') +
      '</div>';
    $('#featuredShelf').innerHTML = ps.map((x) => shelf(x, 'playlist')).join('') || none;
    $('#newPlaylists').innerHTML = ps.map((x) => tile(x, 'playlist')).join('') || none;
  })();

  // 새 앨범: 내가 많이 듣거나 팔로우한 아티스트의 새 앨범·싱글 (최신순)
  const releases = (async () => {
    const ns = await myNewReleases(24).catch(() => []);
    $('#newShelf').innerHTML =
      ns
        .slice(0, 12)
        .map((x) => shelf(x, 'album'))
        .join('') || '<div class="empty">내 아티스트의 새 앨범을 찾지 못했어요.</div>';
    newAlbums = ns;
    renderNewMusic();
  })();

  const parts = await Promise.allSettled([recent, top, playlists, releases]);
  const failed = parts.find((p) => p.status === 'rejected');
  if (failed) throw failed.reason;
}

/**
 * Spotify removed /browse/categories for development-mode apps, so the built-in genre list
 * (state.cats) is used. Kept as a function so a future (extended quota) app can ask again.
 */
export async function loadCategories() {}

// Spotify stopped giving category playlists to apps in development mode (404/403).
// Once that is seen, categories open as a search right away.
let categoryListsGone = false;

export async function openCategory(id, name) {
  if (!categoryListsGone) {
    try {
      const r = await api('/browse/categories/' + id + '/playlists?limit=30');
      const lists = (r?.playlists?.items || []).filter(Boolean);
      if (lists.length) return openPage(() => renderCategory(name, lists));
      categoryListsGone = true;
    } catch (e) {
      if ([403, 404].includes(e.status)) categoryListsGone = true;
    }
  }
  quickSearch(name);
}

function renderCategory(name, lists) {
  go('detail');
  $('#detailContent').innerHTML =
    '<div class="heading"><h1>' +
    esc(decodeURIComponent(name)) +
    '</h1></div><div class="grid">' +
    lists.map((x) => tile(x, 'playlist')).join('') +
    '</div>';
}

const libCache = {};

export async function loadLibrary(kind = 'recent') {
  const box = $('#libraryContent');
  if (!state.token) {
    box.innerHTML =
      '<div class="empty"><b>Spotify에 연결하세요</b>계정을 연결하면 보관함이 표시됩니다.</div>';
    state.libShown = state.libShownHtml = '';
    return;
  }
  /* 같은 내용이면 건드리지 않고, 이미 본 화면의 갱신은 애니메이션 없이(still) 반영 */
  const paint = (html, still) => {
    if (state.libShown === kind && state.libShownHtml === html) return;
    if (still) box.dataset.still = 1;
    box.innerHTML = html;
    state.libShown = kind;
    state.libShownHtml = html;
  };
  if (libCache[kind] != null) paint(libCache[kind], true);
  else if (state.libShown && state.libShown !== kind) {
    box.dataset.still = 1;
    box.innerHTML = '';
    state.libShown = state.libShownHtml = '';
  }
  try {
    let r,
      items = [],
      html = '';
    if (kind === 'recent') {
      r = await api('/me/tracks?limit=50');
      let seen = {};
      items = (r.items || [])
        .map((x) => x.track.album)
        .filter((a) => a && !seen[a.id] && (seen[a.id] = 1))
        .slice(0, 12);
      html = items.length
        ? '<div class="grid">' + items.map((x) => tile(x, 'album')).join('') + '</div>'
        : '<div class="empty">저장한 노래가 없어요.</div>';
    } else if (kind === 'playlists') {
      r = await api('/me/playlists?limit=50');
      items = r.items || [];
      html = '<div class="grid">' + items.map((x) => tile(x, 'playlist')).join('') + '</div>';
    } else if (kind === 'albums') {
      r = await api('/me/albums?limit=50');
      items = (r.items || []).map((x) => x.album);
      html = '<div class="grid">' + items.map((x) => tile(x, 'album')).join('') + '</div>';
    } else if (kind === 'artists') {
      r = await api('/me/following?type=artist&limit=50');
      items = r.artists?.items || [];
      html = '<div class="grid">' + items.map((x) => tile(x, 'artist')).join('') + '</div>';
    } else if (kind === 'songs') {
      r = await api('/me/tracks?limit=50');
      items = (r.items || []).map((x) => x.track);
      html = items.length
        ? '<div class="list">' +
          (rememberList('liked', items),
          items.map((x, i) => song(x, { list: 'liked', i })).join('')) +
          '</div>'
        : '<div class="empty">저장한 노래가 없어요.</div>';
    }
    libCache[kind] = html;
    if (kind !== state.libKind) return;
    paint(html, state.libShown === kind);
  } catch (e) {
    if (libCache[kind] == null && kind === state.libKind) {
      box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
      state.libShown = state.libShownHtml = '';
    }
  }
}

/** Search for what is in the search box now (Enter, 카테고리 cards). See pages/search.js. */
export function searchMusic() {
  return runSearch($('#searchInput').value, { save: true });
}

export function openDetail(type, id) {
  openPage(() => renderDetail(type, id));
}

const detailPath = (type, id) =>
  '/' + (type === 'artist' ? 'artists' : type === 'playlist' ? 'playlists' : 'albums') + '/' + id;

/**
 * Start loading an album/playlist/artist page as soon as a finger or mouse goes down on
 * it (the tap itself comes ~100–300 ms later). The answer is shared with the page.
 */
export function prefetchDetail(type, id) {
  if (state.token && id) api(detailPath(type, id)).catch(() => {});
}

/** Artist names that open the artist page (album header, now playing). */
export function artistLinks(x) {
  return (x?.artists || [])
    .map((a) =>
      a.id
        ? `<a class="artlink" role="link" tabindex="0" onclick="event.stopPropagation();openArtist('${esc(a.id)}')">${esc(a.name)}</a>`
        : esc(a.name),
    )
    .join(', ');
}

function detailHero(type, x, enter) {
  const sub =
    type === 'artist'
      ? '아티스트'
      : type === 'playlist'
        ? esc(x.owner?.display_name || '플레이리스트')
        : artistLinks(x);
  return `<div class="detailhero ${type}${enter ? ' enter' : ''}"><img decoding="async" src="${art(x)}" alt=""><h1>${esc(x.name || '')}</h1><p>${sub}</p><small>${esc(detailMeta(type, x))}</small><div class="btns"><button class="primary" onclick="playContext('${x.uri}')">${IC.play} 재생</button><button class="primary" onclick="playContext('${x.uri}',true)">${IC.shuffle} 임의 재생</button></div></div>`;
}

/** Set the page without the image-wait fade (the page has its own slide-in). */
function paintDetail(html) {
  const box = $('#detailContent');
  box.dataset.still = 1;
  box.innerHTML = html;
}

let detailTok = 0;

async function renderDetail(type, id) {
  go('detail');
  const tok = ++detailTok;
  if (type === 'artist') {
    try {
      await renderArtist(id, paintDetail, () => tok === detailTok, knownAlbum(id));
    } catch (e) {
      if (tok === detailTok) paintDetail('<div class="empty">' + esc(e.message) + '</div>');
    }
    return;
  }
  leaveArtist();
  // Draw the header at once from the tile that was tapped; the songs follow.
  const early = knownAlbum(id);
  const shownEarly = !!(early?.name && early.uri);
  paintDetail(
    shownEarly
      ? detailHero(type, early, true) +
          '<div class="list"><div class="empty">곡을 불러오는 중…</div></div>'
      : '<div class="empty">불러오는 중…</div>',
  );
  try {
    const x = await api(detailPath(type, id));
    rememberAlbum(x);
    let tracks = [];
    if (type === 'artist') {
      // /top-tracks was removed for development-mode apps (Feb 2026): search instead.
      const r = await api(
        '/search?' + new URLSearchParams({ q: `artist:"${x.name}"`, type: 'track', limit: '10' }),
      );
      tracks = (r.tracks?.items || []).filter((t) => t?.artists?.some((a) => a.id === id));
      rememberList('artist', tracks);
    } else if (type === 'album') {
      // The album answer already holds its songs; ask for more only for long albums.
      let items = x.tracks?.items || [];
      if (!items.length || (x.tracks?.total || 0) > items.length) {
        const r = await api('/albums/' + id + '/tracks?limit=50&market=KR');
        items = r.items || items;
      }
      tracks = items.map((t) => ({
        ...t,
        album: x,
      }));
    } else {
      let r;
      try {
        r = await api('/playlists/' + id + '/items?limit=50');
      } catch (e1) {
        try {
          r = await api('/playlists/' + id + '/tracks?limit=50');
        } catch (e2) {
          throw Error('이 플레이리스트의 곡 목록은 Spotify 정책상 불러올 수 없어요.', {
            cause: e2,
          });
        }
      }
      tracks = (r.items || []).map((y) => y.item || y.track).filter((t) => t && t.id);
    }
    if (tok !== detailTok) return; // another page was opened meanwhile
    paintDetail(
      detailHero(type, x, !shownEarly) +
        (type === 'album'
          ? '<div class="heading"></div>'
          : `<div class="heading"><h2>${type === 'artist' ? '인기 노래' : '노래'}</h2></div>`) +
        `<div class="list rowsin">${
          tracks
            .map((t, i) =>
              song(t, {
                numbered: type === 'album',
                albumArtists: artistNames(x),
                ctx: type === 'artist' ? '' : x.uri,
                list: type === 'artist' ? 'artist' : '',
                i,
              }),
            )
            .join('') || '<div class="empty">트랙이 없습니다.</div>'
        }</div>${detailFooter(type, x, tracks)}`,
    );
  } catch (e) {
    if (tok !== detailTok) return;
    paintDetail('<div class="empty">' + esc(e.message) + '</div>');
  }
}

function detailMeta(type, x) {
  if (type === 'artist') return '아티스트';
  if (type === 'playlist') return '플레이리스트';
  const kind = { single: '싱글', compilation: '컴필레이션' }[x.album_type] || '앨범';
  const year = (x.release_date || '').slice(0, 4);
  return year ? `${kind} · ${year}` : kind;
}

/** Footer below the track list: release date, "N곡, M분" and label. */
function detailFooter(type, x, tracks) {
  if (type === 'artist' || !tracks.length) return '';
  const min = Math.round(tracks.reduce((s, t) => s + (t.duration_ms || 0), 0) / 60000);
  const lines = [];
  if (type === 'album' && /^\d{4}-\d{2}-\d{2}$/.test(x.release_date || '')) {
    const [y, m, d] = x.release_date.split('-').map(Number);
    lines.push(`${y}년 ${m}월 ${d}일`);
  }
  const len = min >= 60 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${min}분`;
  lines.push(`${tracks.length}곡, ${len}`);
  if (type === 'album' && x.label) lines.push(x.label);
  return `<div class="detailfoot">${lines.map(esc).join('<br>')}</div>`;
}

/* ===== Page stack =====
   Album, artist, account, stats, friends and settings pages all use the one "detail" screen.
   Each opened page is a render function on a stack, so "back" returns to the previous page
   (e.g. 계정 → 청취 통계 → 아티스트 → back → 청취 통계). Switching tabs clears the stack. */

/** Open a new page. `render(box, alive)` fills #detailContent; `alive()` is false once the user left. */
export function openPage(render) {
  state.pages.push(render);
  showPage();
}

function showPage() {
  const render = state.pages[state.pages.length - 1];
  const tok = ++state.pageTok;
  go('detail');
  const box = $('#detailContent');
  box.innerHTML = '<div class="empty">불러오는 중…</div>';
  Promise.resolve(render(box, () => tok === state.pageTok)).catch((e) => {
    if (tok === state.pageTok) box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
  });
}

/** Re-render the current page in place (after changing a filter or setting). */
export function refreshPage({ keepScroll = true } = {}) {
  if (state.activeScreen !== 'detail' || !state.pages.length) return;
  const y = scrollY;
  showPage();
  if (keepScroll) requestAnimationFrame(() => scrollTo(0, y));
}

export function pageBack() {
  state.pages.pop();
  if (state.pages.length) showPage();
  else go(state.prevScreen);
}

export function go(name) {
  if (name !== 'detail') {
    state.pages = [];
    leaveArtist();
  }
  if (name === 'detail' && state.activeScreen !== 'detail') state.prevScreen = state.activeScreen;
  state.activeScreen = name;
  let tab = name === 'detail' ? state.prevScreen : name;
  $$('.screen').forEach((x) => x.classList.toggle('active', x.id === 'screen-' + name));
  $$('[data-screen]').forEach((x) => x.classList.toggle('active', x.dataset.screen === tab));
  $('#backLabel').textContent = SCR[state.prevScreen] || '뒤로';
  $('#navTitle').textContent = name === 'detail' ? '' : SCR[name] || '';
  if (name === 'library') backLib();
  window.scrollTo({
    top: 0,
  });
  if (state.lastTf !== 1) {
    state.lastTf = 1;
    document.documentElement.style.setProperty('--tf', 1);
  }
  state.tf0 = false;
  document.documentElement.classList.remove('tf0');
}

/** Open an artist's page (from now playing too: the player closes first). */
export function openArtist(id) {
  if (!id) return;
  if ($('#nowPlaying').classList.contains('show')) closeNow();
  openDetail('artist', id);
}

/** Artist name tapped on a song: one artist opens at once, several ask which one. */
export function showArtistsOf(track) {
  const list = (track?.artists || []).filter((a) => a?.id);
  if (!list.length) return;
  if (list.length === 1) return openArtist(list[0].id);
  actionSheet(
    '아티스트',
    list.map((a) => ({ label: a.name, icon: IC.person, onclick: () => openArtist(a.id) })),
  );
}

/** ••• on a song: queue, favourites, its artist and album, Spotify. */
export function songMenu(id, uri, url) {
  const t = knownTrack(uri) || (state.current?.uri === uri ? state.current : null);
  const items = [
    { label: '재생 대기열에 추가', icon: IC.queue, onclick: () => addToQueue(uri) },
    { label: '즐겨찾기에 추가', icon: IC.star, onclick: () => saveTrack(id) },
  ];
  (t?.artists || [])
    .filter((a) => a?.id)
    .slice(0, 3)
    .forEach((a) =>
      items.push({
        label: a.name,
        sub: '아티스트로 이동',
        icon: IC.person,
        onclick: () => openArtist(a.id),
      }),
    );
  if (t?.album?.id)
    items.push({
      label: t.album.name,
      sub: '앨범으로 이동',
      icon: IC.new,
      onclick: () => {
        if ($('#nowPlaying').classList.contains('show')) closeNow();
        openDetail('album', t.album.id);
      },
    });
  const link = decodeURIComponent(url || '');
  if (link)
    items.push({
      label: 'Spotify에서 열기',
      icon: IC.airplay,
      onclick: () => window.open(link, '_blank', 'noopener'),
    });
  actionSheet(t?.name || '노래', items);
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  $$('[data-lib]').forEach((b) => b.addEventListener('click', () => openLib(b.dataset.lib)));
}
