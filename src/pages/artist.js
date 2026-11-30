/**
 * Artist page, like Apple Music's:
 *   big photo with the name and ⓘ / ▶ / ☆ buttons on it, the page coloured after the photo,
 *   then 최신 발매 · 인기곡 (columns of three) · 앨범 · 싱글 및 EP · 피처링 · 컴필레이션 ·
 *   아티스트 플레이리스트 · 유사한 아티스트.
 * Spotify removed top-tracks and related-artists for apps like this one, so 인기곡 comes from
 * search and 유사한 아티스트 from the same genre and the artist's collaborators. The lower
 * sections load only when scrolled near (fewer requests).
 */
import { api, toast } from '../spotify/auth.js';
import { IC } from '../ui/controls.js';
import { art, esc } from '../ui/render.js';
import { actionSheet } from '../ui/sheet.js';
import { rememberAlbum, rememberList, rememberTrack } from '../features/tracks.js';
import { $ } from '../utils/dom.js';

const year = (d) => String(d || '').slice(0, 4);
const kindOf = (a) =>
  a.album_type === 'single'
    ? a.total_tracks > 3
      ? 'EP'
      : '싱글'
    : a.album_type === 'compilation'
      ? '컴필레이션'
      : '앨범';
const unique = (list) => {
  const seen = new Set();
  return list.filter((x) => x?.id && !seen.has(x.id) && seen.add(x.id));
};
const safe = (p, empty = {}) => p.catch(() => empty);

let current = null; // { id, x, tracks }

/** Biggest photo (the page header is large). */
const bigArt = (x) =>
  [...(x?.images || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || art(x);

/** Average colour of the photo, made dark enough for white text. */
function pageColour(url) {
  return new Promise((resolve) => {
    if (!url) return resolve('');
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 12;
        const g = c.getContext('2d');
        g.drawImage(im, 0, 0, 12, 12);
        // the lower part of the photo is what meets the page
        const d = g.getImageData(0, 6, 12, 6).data;
        let r = 0,
          gr = 0,
          b = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i];
          gr += d[i + 1];
          b += d[i + 2];
        }
        const n = d.length / 4;
        [r, gr, b] = [r / n, gr / n, b / n];
        const lum = (0.2126 * r + 0.7152 * gr + 0.0722 * b) / 255;
        const k = lum > 0.26 ? 0.26 / lum : 1;
        resolve(`rgb(${(r * k) | 0},${(gr * k) | 0},${(b * k) | 0})`);
      } catch {
        resolve('');
      }
    };
    im.onerror = () => resolve('');
    im.src = url;
  });
}

function albumCard(a) {
  rememberAlbum(a);
  return `<div class="acard" onclick="openDetail('album','${esc(a.id)}')"><img decoding="async" loading="lazy" src="${esc(art(a))}" alt=""><b>${esc(a.name)}</b><small>${esc(year(a.release_date))}</small></div>`;
}

function shelfSection(title, items, render = albumCard) {
  if (!items.length) return '';
  return `<section class="asec"><div class="heading"><h2>${esc(title)}</h2></div><div class="shelf ashelf">${items.map(render).join('')}</div></section>`;
}

function latestHTML(a) {
  if (!a) return '';
  const date =
    String(a.release_date || '').replace(/-/g, '. ') + (a.release_date?.length === 10 ? '.' : '');
  return `<section class="asec alatest"><div class="heading"><h2>최신 발매</h2></div><div class="latest" onclick="openDetail('album','${esc(a.id)}')"><img decoding="async" src="${esc(art(a))}" alt=""><span><small>${esc(date)}</small><b>${esc(a.name)}</b><small>${esc(kindOf(a))}${a.total_tracks ? ' · ' + a.total_tracks + '곡' : ''}</small></span></div></section>`;
}

function topSongsHTML(tracks) {
  if (!tracks.length) return '';
  rememberList('artist', tracks);
  return `<section class="asec atop"><div class="heading"><h2>인기곡</h2></div><div class="songcols">${tracks
    .map(
      (t, i) =>
        `<div class="scol" onclick="playListAt('artist',${i})"><img decoding="async" loading="lazy" src="${esc(art(t))}" alt=""><span><b>${esc(t.name)}${t.explicit ? '<i class="explicit">E</i>' : ''}</b><small>${esc(t.album?.name || '')}${t.album?.release_date ? ' · ' + year(t.album.release_date) : ''}</small></span><button class="songaction" onclick="event.stopPropagation();songMenu('${t.id}','${t.uri}','${encodeURIComponent(t.external_urls?.spotify || '')}')" aria-label="더 보기">•••</button></div>`,
    )
    .join('')}</div></section>`;
}

function artistCircle(a) {
  return `<div class="acircle" onclick="openArtist('${esc(a.id)}')"><img decoding="async" loading="lazy" src="${esc(art(a))}" alt=""><b>${esc(a.name)}</b></div>`;
}

function playlistCard(p) {
  return `<div class="acard" onclick="openDetail('playlist','${esc(p.id)}')"><img decoding="async" loading="lazy" src="${esc(art(p))}" alt=""><b>${esc(p.name)}</b><small>${esc(p.owner?.display_name || '플레이리스트')}</small></div>`;
}

/* ---- sections that load when scrolled near ---- */
const LATER = {
  async appears(x) {
    const r = await safe(api(`/artists/${x.id}/albums?include_groups=appears_on&limit=20`));
    return shelfSection('피처링', unique(r.items || []).slice(0, 20));
  },
  async compilation(x) {
    const r = await safe(api(`/artists/${x.id}/albums?include_groups=compilation&limit=20`));
    return shelfSection('컴필레이션 앨범', unique(r.items || []));
  },
  async playlists(x) {
    const r = await safe(
      api('/search?' + new URLSearchParams({ q: x.name, type: 'playlist', limit: '10' })),
    );
    return shelfSection('아티스트 플레이리스트', unique(r.playlists?.items || []), playlistCard);
  },
  async similar(x) {
    const out = [];
    const genre = (x.genres || [])[0];
    if (genre) {
      const r = await safe(
        api(
          '/search?' + new URLSearchParams({ q: `genre:"${genre}"`, type: 'artist', limit: '10' }),
        ),
      );
      out.push(...(r.artists?.items || []));
    }
    // People the artist works with (from the songs above), with their photos.
    const collab = unique(
      (current?.tracks || []).flatMap((t) => t.artists || []).filter((a) => a.id !== x.id),
    ).slice(0, 6);
    const full = await Promise.all(collab.map((a) => safe(api('/artists/' + a.id), null)));
    out.push(...full.filter(Boolean));
    const list = unique(out.filter((a) => a.id !== x.id && a.images?.length)).slice(0, 14);
    if (!list.length) return '';
    return `<section class="asec"><div class="heading"><h2>유사한 아티스트</h2></div><div class="shelf ashelf circles">${list
      .map(artistCircle)
      .join('')}</div></section>`;
  },
};

let watcher = null;
function loadLater(box, x, isCurrent) {
  watcher?.disconnect();
  if (!('IntersectionObserver' in window)) return;
  watcher = new IntersectionObserver(
    (es) =>
      es.forEach(async (e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        watcher.unobserve(el);
        const html = await LATER[el.dataset.later](x).catch(() => '');
        if (!isCurrent() || !el.isConnected) return;
        if (!html) return el.remove();
        el.outerHTML = html.replace('class="asec"', 'class="asec appear"');
      }),
    { rootMargin: '700px 0px' },
  );
  box.querySelectorAll('[data-later]').forEach((el) => watcher.observe(el));
}

/* ---- follow (☆) ---- */
const artistUri = (id) => 'spotify:artist:' + id;

async function isFollowing(id) {
  try {
    const r = await api('/me/library/contains?uris=' + encodeURIComponent(artistUri(id)));
    return Array.isArray(r) && !!r[0];
  } catch {
    const r = await safe(api('/me/following/contains?type=artist&ids=' + id), []);
    return Array.isArray(r) && !!r[0];
  }
}

function paintStar(on) {
  const b = $('#artistStar');
  if (!b) return;
  b.innerHTML = IC[on ? 'starFill' : 'star'];
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
}

export async function toggleFollowArtist() {
  if (!current) return;
  const id = current.id;
  const on = !$('#artistStar')?.classList.contains('on');
  paintStar(on);
  $('#artistStar')?.animate(
    [{ transform: 'scale(.6) rotate(-60deg)' }, { transform: 'scale(1.2)' }, { transform: 'none' }],
    { duration: 500, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  );
  try {
    try {
      await api('/me/library?uris=' + encodeURIComponent(artistUri(id)), on ? 'PUT' : 'DELETE');
    } catch (e) {
      if (![403, 404, 410].includes(e.status)) throw e;
      await api('/me/following?type=artist&ids=' + id, on ? 'PUT' : 'DELETE');
    }
    toast(
      on
        ? `${current.x.name}을(를) 즐겨찾는 아티스트에 추가했어요`
        : '즐겨찾는 아티스트에서 뺐어요',
    );
  } catch (e) {
    paintStar(!on);
    toast(
      e.status === 403
        ? '아티스트 즐겨찾기는 계정에서 로그아웃 후 다시 로그인하면 쓸 수 있어요'
        : e.message,
    );
  }
}

export function artistInfo() {
  if (!current) return;
  const x = current.x;
  const items = [];
  (x.genres || []).slice(0, 4).forEach((g) =>
    items.push({
      label: g,
      sub: '장르 · 같은 장르 검색',
      icon: IC.search,
      onclick: () => window.searchFor?.(encodeURIComponent(g)),
    }),
  );
  if (x.external_urls?.spotify)
    items.push({
      label: 'Spotify에서 열기',
      icon: IC.airplay,
      onclick: () => window.open(x.external_urls.spotify, '_blank', 'noopener'),
    });
  items.push({ label: '공유', icon: IC.share || IC.queue, onclick: shareArtist });
  actionSheet(x.name, items);
}

export async function shareArtist() {
  const x = current?.x;
  const url = x?.external_urls?.spotify;
  if (!url) return;
  try {
    if (navigator.share) await navigator.share({ title: x.name, url });
    else {
      await navigator.clipboard.writeText(url);
      toast('링크를 복사했어요');
    }
  } catch {
    // closed the share sheet
  }
}

/**
 * Draw the artist page into #detailContent. `isCurrent()` turns false when another page
 * was opened meanwhile (then nothing is drawn).
 */
export async function renderArtist(id, paint, isCurrent, early = null) {
  document.documentElement.classList.add('artistmode');
  document.documentElement.style.removeProperty('--abg');
  // The photo and name at once when the artist was on screen before (search, circles).
  if (early?.name)
    paint(
      `<div class="artistpage"><div class="ahero"><img class="aphoto" crossorigin="anonymous" decoding="async" src="${esc(bigArt(early))}" alt=""><div class="ahero-fade"></div><div class="ahero-cap"><h1>${esc(early.name)}</h1></div></div><div class="abody"><div class="empty">불러오는 중…</div></div></div>`,
    );
  const artistP = api('/artists/' + id);
  const albumsP = safe(api(`/artists/${id}/albums?include_groups=album&limit=20`));
  const singlesP = safe(api(`/artists/${id}/albums?include_groups=single&limit=20`));
  const x = await artistP;
  const q = `artist:"${x.name}"`;
  const search = (offset) =>
    safe(
      api(
        '/search?' + new URLSearchParams({ q, type: 'track', limit: '10', offset: String(offset) }),
      ),
    );
  const [albumsR, singlesR, s1, s2] = await Promise.all([albumsP, singlesP, search(0), search(10)]);
  if (!isCurrent()) return;
  rememberAlbum(x);
  const albums = unique(albumsR.items || []);
  const singles = unique(singlesR.items || []);
  const tracks = unique([...(s1.tracks?.items || []), ...(s2.tracks?.items || [])]).filter((t) =>
    t.artists?.some((a) => a.id === id),
  );
  tracks.forEach(rememberTrack);
  current = { id, x, tracks };
  const latest = [...albums, ...singles].sort((a, b) =>
    String(b.release_date || '').localeCompare(String(a.release_date || '')),
  )[0];
  const photo = bigArt(x);
  paint(
    `<div class="artistpage"><div class="ahero"><img class="aphoto" crossorigin="anonymous" decoding="async" src="${esc(photo)}" alt=""><div class="ahero-fade"></div>` +
      `<div class="ahero-tools"><button class="acirc" onclick="shareArtist()" aria-label="공유">${IC.share || IC.airplay}</button><button class="acirc" onclick="artistInfo()" aria-label="더 보기">${IC.dots}</button></div>` +
      `<div class="ahero-cap"><h1>${esc(x.name)}</h1><div class="abtns"><button class="acirc" onclick="artistInfo()" aria-label="정보"><span class="ai">i</span></button><button class="aplay" onclick="playContext('${esc(x.uri)}')" aria-label="재생">${IC.play}</button><button class="acirc" id="artistStar" onclick="toggleFollowArtist()" aria-label="즐겨찾는 아티스트" aria-pressed="false">${IC.star}</button></div></div></div>` +
      `<div class="abody"><div class="atoprow">${latestHTML(latest)}${topSongsHTML(tracks.slice(0, 18))}</div>` +
      shelfSection('앨범', albums) +
      shelfSection('싱글 및 EP', singles) +
      '<div class="asec-later" data-later="appears"></div>' +
      '<div class="asec-later" data-later="compilation"></div>' +
      '<div class="asec-later" data-later="playlists"></div>' +
      '<div class="asec-later" data-later="similar"></div>' +
      '</div></div>',
  );
  const box = $('#detailContent');
  pageColour(photo).then((c) => {
    if (c && isCurrent()) document.documentElement.style.setProperty('--abg', c);
  });
  isFollowing(id)
    .then((on) => isCurrent() && paintStar(on))
    .catch(() => {});
  loadLater(box, x, isCurrent);
}

/** Leaving the artist page: page colours back to normal. */
export function leaveArtist() {
  document.documentElement.classList.remove('artistmode');
  document.documentElement.style.removeProperty('--abg');
  watcher?.disconnect();
}
