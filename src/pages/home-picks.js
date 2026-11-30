/**
 * Home: big recommendation cards (Apple Music "인기 추천곡" style) and the 추천곡 list.
 *   1. {이름}의 스테이션  — a star; plays songs picked for this account
 *   2. {이름}의 믹스      — your favourite and liked songs
 *   3. 분위기별 음악      — a playlist for the time of day
 *   4. 최신 발매          — newest release from your top artists
 *   5. {아티스트} 피처링  — that artist and similar artists
 * Logged out, index.html keeps its "Spotify로 로그인" card.
 */
import {
  artistStation,
  currentMood,
  moodPlaylist,
  newestRelease,
  recSeeds,
  recommendations,
} from '../features/recommend.js';
import { playContext, playUris } from '../player.js';
import { openDetail } from '../screens.js';
import { toast } from '../spotify/auth.js';
import { IC } from '../ui/controls.js';
import { art, artistNames, cssUrl, esc } from '../ui/render.js';
import { $ } from '../utils/dom.js';
import { settings } from '../settings.js';
import { state } from '../state.js';

const STAR =
  '<svg class="pstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>';
const MOOD_ICONS = {
  bolt: '<path d="M13.5 2 5 13.5h6L9.5 22 19 9.5h-6.2z"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
  wave: '<path d="M2 12c2.5-4 5-4 7.5 0s5 4 7.5 0 3.5-3 5-1.5"/><path d="M2 17c2.5-4 5-4 7.5 0s5 4 7.5 0 3.5-3 5-1.5"/>',
};

let cards = []; // click handlers, by card index
let recTracks = [];

const userName = () => {
  try {
    return (JSON.parse(localStorage.getItem('om_me') || '{}') || {}).name || '나';
  } catch {
    return '나';
  }
};

/**
 * `hdr`: Apple-Music-like glowing card — bright, slowly moving colour light (wide-gamut P3
 * colours where the screen supports them) behind the symbol. Value = colour theme name.
 */
// The glowing cards' light only moves while the card is on screen (saves the GPU work).
const glowWatch =
  'IntersectionObserver' in window
    ? new IntersectionObserver((es) =>
        es.forEach((e) => e.target.classList.toggle('still', !e.isIntersecting)),
      )
    : null;

function card({ label, title, desc = '', bg, body, cover = '', hdr = '', onclick }) {
  const i = cards.push(onclick) - 1;
  const style = cover ? `--cover:${esc(cssUrl(cover))}` : `--c1:${bg[0]};--c2:${bg[1]}`;
  const cls = `pcard${cover ? ' cover' : ''}${hdr ? ` hdr hdr-${hdr}` : ''}`;
  const aura = hdr ? '<span class="paura" aria-hidden="true"><i></i><i></i><i></i></span>' : '';
  return `<div class="${cls}" style="${style}" role="button" tabindex="0" onclick="openPick(${i})">${aura}<span class="pmark"><i></i>Music</span><div class="pbody">${body || ''}</div><div class="pcap">${
    label ? `<small>${esc(label)}</small>` : ''
  }<b>${esc(title)}</b>${desc ? `<span>${esc(desc)}</span>` : ''}</div></div>`;
}

export function openPick(i) {
  cards[i]?.();
}

export function playRec(i) {
  playUris(
    recTracks.map((t) => t.uri),
    i,
  );
}

async function guard(fn) {
  try {
    await fn();
  } catch (e) {
    toast(e.message);
  }
}

/** Fill the home cards and the 추천곡 list. Safe to call again (e.g. after login). */
const recFailed = (msg) =>
  `<div class="empty">추천곡을 불러오지 못했어요.<br><small>${esc(msg)}</small><button class="primary loginbtn" onclick="refreshRecs()">다시 시도</button></div>`;

/**
 * Fill the home cards and the 추천곡 list. Safe to call again (e.g. after login).
 * The cards need only who you listen to (a few shared requests), so they come first;
 * the 추천곡 list follows when the song searches are done.
 */
export async function renderHomePicks() {
  if (!state.token) return;
  const list = $('#recList');
  if (list && !recTracks.length)
    list.innerHTML = '<div class="empty">이 계정에 맞는 추천곡을 고르는 중…</div>';
  let rec;
  try {
    rec = await recSeeds();
  } catch (e) {
    if (list) list.innerHTML = recFailed(e.message);
    return;
  }
  renderCards(rec);
  try {
    const full = await recommendations();
    recTracks = full.tracks;
  } catch (e) {
    if (list && !recTracks.length) list.innerHTML = recFailed(e.message);
    return;
  }
  renderRecList();
}

function renderCards(rec) {
  const box = $('#topPicks');
  const name = userName();
  cards = [];
  const top = rec.artists;
  const mood = currentMood();
  const html = [
    card({
      label: '나만을 위한 스테이션',
      title: `${name}의 스테이션`,
      desc: '좋아하는 음악을 바탕으로 고른 추천곡이 이어서 재생돼요',
      bg: ['#fa243c', '#ff7a59'],
      hdr: 'station',
      body: STAR,
      onclick: () => {
        toast(`${name}의 스테이션을 재생할게요`);
        guard(async () => playUris((await recommendations()).tracks.map((t) => t.uri)));
      },
    }),
    card({
      label: '나만을 위한 추천',
      title: `${name}의 믹스`,
      desc: top.length
        ? `${top
            .slice(0, 6)
            .map((a) => a.name)
            .join(', ')} 외 기타`
        : '자주 듣는 곡과 좋아요 표시한 곡',
      bg: ['#0f8a9d', '#25c6d9'],
      hdr: 'mix',
      body: '<span class="pword">Mix</span>',
      onclick: () => playUris(rec.mix.map((t) => t.uri)),
    }),
    card({
      label: '분위기별 음악',
      title: mood.title,
      desc: mood.desc,
      bg: mood.bg,
      body: `<svg class="picon" viewBox="0 0 24 24" aria-hidden="true">${MOOD_ICONS[mood.icon]}</svg>`,
      onclick: () =>
        guard(async () => {
          const pl = await moodPlaylist(mood);
          if (!pl) throw Error('어울리는 플레이리스트를 찾지 못했어요');
          await playContext(pl.uri);
        }),
    }),
  ];
  if (top[0]) {
    const withPhoto = top.filter((a) => a.images?.length);
    const pics = (withPhoto.length ? withPhoto : top)
      .slice(0, 3)
      .map(
        (a, i) =>
          `<img decoding="async" class="pc pc${i}" src="${esc(art(a))}" alt="" loading="lazy">`,
      )
      .join('');
    html.push(
      card({
        label: `${top[0].name} 피처링`,
        title: `${top[0].name} 및 비슷한 아티스트`,
        bg: ['#b30000', '#ff1f1f'],
        body: `<div class="pcircles">${pics}</div>`,
        onclick: () =>
          guard(async () => {
            const list = await artistStation(top[0], top.slice(1));
            await playUris(list.map((t) => t.uri));
          }),
      }),
    );
  }
  box.innerHTML = html.join('');
  box.querySelectorAll('.pcard.hdr').forEach((c) => glowWatch?.observe(c));

  // The newest release needs a few more requests; add it when ready (2nd from the end).
  newestRelease(top)
    .then((album) => {
      if (!album || !box.isConnected) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = card({
        label: '최신 발매',
        title: album.name,
        desc: artistNames(album),
        cover: art(album),
        onclick: () => openDetail('album', album.id),
      });
      box.insertBefore(tmp.firstChild, box.children[3] || null);
    })
    .catch(() => {});
}

/** The 추천곡 tab (bottom tab bar): up to 50 songs as a list or tiles (설정 → 보기 방식). */
export function renderRecList() {
  const box = $('#recList');
  if (!box || !state.token) return;
  const tiles = settings.recsView === 'tile';
  box.classList.toggle('grid', tiles);
  box.classList.toggle('list', !tiles);
  if (!recTracks.length) {
    box.innerHTML =
      '<div class="empty">추천할 곡을 찾지 못했어요.<br><small>Spotify에서 노래를 몇 곡 듣거나 좋아요를 누른 뒤 다시 시도해 보세요.</small><button class="primary loginbtn" onclick="refreshRecs()">다시 시도</button></div>';
    return;
  }
  box.innerHTML = recTracks
    .map((t, i) => {
      const explicit = t.explicit ? '<i class="explicit" aria-label="Explicit">E</i>' : '';
      if (tiles)
        return `<div class="tile rectile" onclick="playRec(${i})"><div class="rtart"><img decoding="async" class="album" src="${esc(art(t))}" alt="" loading="lazy"><span class="rtplay" aria-hidden="true">${IC.play}</span></div><b>${esc(t.name)}${explicit}</b><small>${esc(artistNames(t))}</small></div>`;
      return `<div class="song"><img decoding="async" class="songart" src="${esc(art(t))}" alt="" loading="lazy" onclick="playRec(${i})"><div class="songmeta" onclick="playRec(${i})"><b>${esc(t.name)}${explicit}</b><small>${esc(artistNames(t))}${t.album?.name ? ' · ' + esc(t.album.name) : ''}</small></div><button class="songaction" onclick="songMenu('${t.id}','${t.uri}','${encodeURIComponent(t.external_urls?.spotify || '')}')">•••</button></div>`;
    })
    .join('');
  const who = userName();
  $('#recSub').textContent =
    `${who === '나' ? '내가' : who + '님이'} 많이 듣는 아티스트의 곡과 좋아하는 곡 중에서 ${recTracks.length}곡을 골랐어요.`;
}

/** "모두 재생" / "새로 고르기" buttons of the 추천곡 section. */
export function playAllRecs() {
  playRec(0);
}

export function shuffleRecs() {
  const list = [...recTracks].sort(() => Math.random() - 0.5);
  playUris(list.map((t) => t.uri));
}

export async function refreshRecs() {
  $('#recList').innerHTML = '<div class="empty">새로 고르는 중…</div>';
  await recommendations(true).catch(() => {});
  renderHomePicks();
}
