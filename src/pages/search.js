/**
 * 검색 (Apple Music style).
 *  - Results update while you type (one request ~0.3 s after the last key, the newest only).
 *  - Three suggestions under the search bar (artist / song / album that match what you type);
 *    tap one to search for it.
 *  - 인기 결과: the best artist, songs and albums together, then 노래 / 아티스트 / 앨범 /
 *    플레이리스트, with filter chips (전체 · 노래 · 아티스트 · 앨범 · 플레이리스트).
 *  - 최근 검색 when the box is empty and focused (saved on this device).
 * Spotify often puts empty (null) entries in search results: they are skipped (they used to
 * break the whole result list).
 */
import { api, toast } from '../spotify/auth.js';
import { IC, showBrowse } from '../ui/controls.js';
import { art, artistNames, esc, shelf, song } from '../ui/render.js';
import { rememberList } from '../features/tracks.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';

const RECENT_KEY = 'om_recent_searches';
const DEBOUNCE_MS = 300;
const FILTERS = [
  ['all', '전체'],
  ['tracks', '노래'],
  ['artists', '아티스트'],
  ['albums', '앨범'],
  ['playlists', '플레이리스트'],
];

let timer = 0;
let tok = 0;
let last = { q: '', r: null };
let filter = 'all';
/** 'spotify' (all of Spotify) or 'library' (only what is in my 보관함). */
let scope = 'spotify';

/** Spotify | 보관함 tabs under the search box (shown while there is something typed). */
function paintTabs() {
  const tabs = $('#searchTabs');
  if (!tabs) return;
  tabs.hidden = !$('#searchInput').value.trim();
  tabs
    .querySelectorAll('[data-scope]')
    .forEach((b) => b.classList.toggle('on', b.dataset.scope === scope));
  tabs.classList.toggle('right', scope === 'library');
}

/* ---- 보관함 search: my liked songs, playlists, albums and artists (fetched once) ---- */
let lib = null;
let libAt = 0;
async function libraryItems() {
  if (lib && Date.now() - libAt < 5 * 60_000) return lib;
  const get = (path) => api(path).catch(() => ({}));
  const [tr, pl, al, ar] = await Promise.all([
    get('/me/tracks?limit=50'),
    get('/me/playlists?limit=50'),
    get('/me/albums?limit=50'),
    get('/me/following?type=artist&limit=50'),
  ]);
  lib = {
    tracks: clean((tr.items || []).map((x) => x.track)),
    playlists: clean(pl.items),
    albums: clean((al.items || []).map((x) => x.album)),
    artists: clean(ar.artists?.items),
  };
  libAt = Date.now();
  return lib;
}

function libraryHTML(q, L) {
  const has = (...texts) => texts.some((s) => norm(s).includes(norm(q)));
  const t = L.tracks.filter((x) => has(x.name, artistNames(x), x.album?.name));
  const a = L.artists.filter((x) => has(x.name));
  const al = L.albums.filter((x) => has(x.name, artistNames(x)));
  const p = L.playlists.filter((x) => has(x.name, x.owner?.display_name));
  rememberList('libsearch', t);
  const body =
    (t.length
      ? '<div class="heading"><h2>노래</h2></div><div class="list">' +
        t.map((x, i) => song(x, { list: 'libsearch', i })).join('') +
        '</div>'
      : '') +
    (a.length
      ? '<div class="heading"><h2>아티스트</h2></div><div class="shelf">' +
        a.map((x) => shelf(x, 'artist')).join('') +
        '</div>'
      : '') +
    (al.length
      ? '<div class="heading"><h2>앨범</h2></div><div class="shelf">' +
        al.map((x) => shelf(x, 'album')).join('') +
        '</div>'
      : '') +
    (p.length
      ? '<div class="heading"><h2>플레이리스트</h2></div><div class="shelf">' +
        p.map((x) => shelf(x, 'playlist')).join('') +
        '</div>'
      : '');
  return body || `<div class="empty">보관함에서 '${esc(q)}'을(를) 찾지 못했어요.</div>`;
}

const clean = (list) => (list || []).filter((x) => x && x.id);
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\s+/g, '');

function recent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
}

function saveRecent(q) {
  const list = [q, ...recent().filter((x) => x !== q)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // storage full: fine
  }
}

/** Paint without the image-wait fade (search results must appear at once). */
function paint(html) {
  const box = $('#searchContent');
  box.dataset.still = 1;
  box.innerHTML = html;
}

/** "아이" typed → "<b>아이</b>유": the typed part in bold, like Apple Music. */
function mark(text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (!q || i < 0) return esc(text);
  return (
    esc(text.slice(0, i)) +
    '<b>' +
    esc(text.slice(i, i + q.length)) +
    '</b>' +
    esc(text.slice(i + q.length))
  );
}

/** Three different suggestions: best artist, best song, best album (or more of each). */
function suggestions(q, r) {
  const out = [];
  const seen = new Set([norm(q)]);
  const add = (label, sub) => {
    if (!label || seen.has(norm(label)) || out.length >= 3) return;
    seen.add(norm(label));
    out.push({ label, sub });
  };
  const a = clean(r.artists?.items),
    t = clean(r.tracks?.items),
    al = clean(r.albums?.items);
  add(a[0]?.name, '아티스트');
  add(t[0]?.name, t[0] ? '노래 · ' + artistNames(t[0]) : '');
  add(al[0]?.name, al[0] ? '앨범 · ' + artistNames(al[0]) : '');
  for (const x of [...a.slice(1), ...t.slice(1), ...al.slice(1)])
    add(x.name, x.type === 'artist' ? '아티스트' : x.type === 'album' ? '앨범' : '노래');
  return out;
}

function suggestHTML(q, list) {
  if (!list.length) return '';
  return `<div class="sugg">${list
    .map(
      (s) =>
        `<button class="suggrow" onclick="searchFor('${esc(encodeURIComponent(s.label))}')"><i>${IC.search}</i><span><b>${mark(s.label, q)}</b></span></button>`,
    )
    .join('')}</div>`;
}

/** One row of 인기 결과 (artist, song or album). */
function topRow(x, kind) {
  const img = art(x);
  if (kind === 'artist')
    return `<div class="toprow" onclick="openDetail('artist','${esc(x.id)}')"><img decoding="async" class="round" src="${esc(img)}" alt=""><span><b>${esc(x.name)}</b><small>아티스트</small></span><i class="chev" aria-hidden="true"></i></div>`;
  if (kind === 'album')
    return `<div class="toprow" onclick="openDetail('album','${esc(x.id)}')"><img decoding="async" src="${esc(img)}" alt=""><span><b>${esc(x.name)}</b><small>앨범 · ${esc(artistNames(x))}</small></span><i class="chev" aria-hidden="true"></i></div>`;
  return '';
}

function resultsHTML(q, r) {
  const t = clean(r.tracks?.items),
    a = clean(r.artists?.items),
    al = clean(r.albums?.items),
    p = clean(r.playlists?.items);
  rememberList('search', t);
  const songs = (list) =>
    '<div class="list">' +
    list.map((x) => song(x, { list: 'search', i: t.indexOf(x) })).join('') +
    '</div>';
  const chips = `<div class="chips">${FILTERS.map(
    ([id, label]) =>
      `<button class="chip${filter === id ? ' on' : ''}" onclick="searchFilter('${id}')">${label}</button>`,
  ).join('')}</div>`;
  let body;
  if (filter === 'all') {
    const top =
      (a[0] ? topRow(a[0], 'artist') : '') +
      (t.length ? songs(t.slice(0, 3)) : '') +
      (al[0] ? topRow(al[0], 'album') : '');
    body =
      (top
        ? `<div class="heading"><h2>인기 결과</h2></div><div class="toplist">${top}</div>`
        : '') +
      (t.length > 3 ? '<div class="heading"><h2>노래</h2></div>' + songs(t.slice(3)) : '') +
      (a.length
        ? '<div class="heading"><h2>아티스트</h2></div><div class="shelf">' +
          a.map((x) => shelf(x, 'artist')).join('') +
          '</div>'
        : '') +
      (al.length
        ? '<div class="heading"><h2>앨범</h2></div><div class="shelf">' +
          al.map((x) => shelf(x, 'album')).join('') +
          '</div>'
        : '') +
      (p.length
        ? '<div class="heading"><h2>플레이리스트</h2></div><div class="shelf">' +
          p.map((x) => shelf(x, 'playlist')).join('') +
          '</div>'
        : '');
  } else if (filter === 'tracks') body = t.length ? songs(t) : '';
  else {
    const list = filter === 'artists' ? a : filter === 'albums' ? al : p;
    const type = filter.slice(0, -1);
    body = list.length ? `<div class="grid">${list.map((x) => shelf(x, type)).join('')}</div>` : '';
  }
  return (
    suggestHTML(q, suggestions(q, r)) +
    chips +
    (body || `<div class="empty">'${esc(q)}'에 대한 결과가 없어요.</div>`)
  );
}

function recentHTML() {
  const list = recent();
  if (!list.length) return '';
  return `<div class="heading recenthead"><h2>최근 검색</h2><button class="subtle" onclick="clearRecentSearches()">지우기</button></div><div class="sugg">${list
    .map(
      (q) =>
        `<button class="suggrow" onclick="searchFor('${esc(encodeURIComponent(q))}')"><i>${IC.clock || IC.search}</i><span><b>${esc(q)}</b></span></button>`,
    )
    .join('')}</div>`;
}

/** Search now for `q` (Enter, a suggestion, a category card). */
export async function runSearch(q, { save = false } = {}) {
  q = String(q || '').trim();
  clearTimeout(timer);
  if (!q) {
    last = { q: '', r: null };
    showBrowse();
    return;
  }
  if (!state.token) return toast('Spotify에 먼저 연결해 주세요');
  if (save) saveRecent(q);
  const my = ++tok;
  if (last.q !== q) $('#searchContent').classList.add('searching');
  try {
    if (scope === 'library') {
      const L = await libraryItems();
      if (my !== tok) return;
      last = { q, r: last.q === q ? last.r : null };
      paint(libraryHTML(q, L));
      return;
    }
    const r = await api(
      '/search?type=track,artist,album,playlist&limit=10&market=KR&q=' + encodeURIComponent(q),
    );
    if (my !== tok) return; // a newer search was started meanwhile
    last = { q, r };
    paint(resultsHTML(q, r));
  } catch (e) {
    if (my !== tok) return;
    paint('<div class="empty">' + esc(e.message) + '</div>');
  } finally {
    if (my === tok) $('#searchContent').classList.remove('searching');
  }
}

/** While typing: wait for a short pause, then search. */
function onType() {
  const q = $('#searchInput').value;
  $('#searchbar').classList.toggle('typed', !!q);
  paintTabs();
  clearTimeout(timer);
  if (!q.trim()) {
    tok++;
    last = { q: '', r: null };
    if (document.activeElement === $('#searchInput') && recent().length) paint(recentHTML());
    else showBrowse();
    return;
  }
  timer = setTimeout(() => runSearch(q), DEBOUNCE_MS);
}

export function searchFor(q) {
  const v = decodeURIComponent(q);
  $('#searchInput').value = v;
  $('#searchbar').classList.add('typed');
  paintTabs();
  runSearch(v, { save: true });
}

export function searchScope(s) {
  if (scope === s) return;
  scope = s;
  paintTabs();
  const q = $('#searchInput').value.trim();
  if (q) runSearch(q);
}

export function searchFilter(id) {
  filter = id;
  if (last.r) paint(resultsHTML(last.q, last.r));
}

export function clearSearch() {
  const i = $('#searchInput');
  i.value = '';
  onType();
  i.focus();
}

export function cancelSearch() {
  const i = $('#searchInput');
  i.value = '';
  i.blur();
  $('#searchbar').classList.remove('typed', 'focus');
  paintTabs();
  tok++;
  last = { q: '', r: null };
  showBrowse();
}

export function clearRecentSearches() {
  localStorage.removeItem(RECENT_KEY);
  showBrowse();
}

/** Runs once at start. */
export function setupSearch() {
  const i = $('#searchInput');
  const bar = $('#searchbar');
  bar.querySelector('.sicon').innerHTML =
    `<i class="ic-find">${IC.search}</i><i class="ic-back"><svg viewBox="0 0 24 24" class="st"><path d="M19 12H5.5M11 5.5 4.5 12l6.5 6.5"/></svg></i>`;
  i.addEventListener('input', onType);
  i.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSearch(i.value, { save: true });
      i.blur();
    } else if (e.key === 'Escape') cancelSearch();
  });
  i.addEventListener('focus', () => {
    bar.classList.add('focus');
    if (!i.value.trim() && recent().length) paint(recentHTML());
  });
  i.addEventListener('blur', () => {
    bar.classList.remove('focus');
    if (!i.value.trim()) setTimeout(() => !i.value.trim() && showBrowse(), 200);
  });
}
