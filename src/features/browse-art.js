/**
 * 검색 → 카테고리 둘러보기 카드의 꾸밈: 장르별 색(두 가지 색 그라데이션), 아이콘, 기울어진 앨범 아트.
 *
 * 앨범 아트는 장르마다 Spotify 검색 한 번으로 찾고 이 기기에 7일 동안 저장합니다
 * (12개 장르 = 일주일에 검색 12번). 아트를 찾기 전이나 못 찾으면 아이콘이 대신 보입니다.
 * 요청은 하나씩, 앱이 처음 불러오는 것들이 끝난 뒤에, 요청 제한(429) 대기 중이 아닐 때만 보냅니다.
 */
import { api, isCoolingDown } from '../spotify/auth.js';
import { state } from '../state.js';

const s = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const ICON = {
  sparkle: s(
    '<path d="M12 3l1.9 5.6a2 2 0 0 0 1.3 1.3L21 12l-5.8 2.1a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.6a2 2 0 0 0-1.3-1.3L3 12l5.8-2.1a2 2 0 0 0 1.3-1.3z"/>',
  ),
  mic: s(
    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  ),
  headphones: s(
    '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="7" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="7" rx="1.6"/>',
  ),
  heart: s(
    '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  ),
  bolt: s('<path d="M13.5 2.5 4.5 14h7l-1 7.5 9-11.5h-7z"/>'),
  cassette: s(
    '<rect x="2.5" y="5" width="19" height="14" rx="2.2"/><circle cx="8" cy="11" r="2"/><circle cx="16" cy="11" r="2"/><path d="M10 11h4M6.5 19l1.6-3.5h7.8l1.6 3.5"/>',
  ),
  notes: s(
    '<path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  ),
  piano: s(
    '<rect x="3" y="4" width="18" height="16" rx="2.2"/><path d="M9 20v-6M15 20v-6"/><path d="M7.5 4v10h3V4M13.5 4v10h3V4"/>',
  ),
  wave: s('<path d="M2 12h3.5l2.2-6 4 13 3.2-10 2 3H22"/>'),
  sun: s(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ),
  hat: s(
    '<path d="M3 14.5c2.5 3.2 15.5 3.2 18 0"/><path d="M6.2 15.6 7.6 8a2 2 0 0 1 2.9-1.4L12 7.4l1.5-.8A2 2 0 0 1 16.4 8l1.4 7.6"/>',
  ),
  guitar: s(
    '<path d="m14.5 9.5 5-5M18 3l3 3"/><path d="M13.2 10.8a3.6 3.6 0 0 0-4.6-.4l-.6.5a2.8 2.8 0 0 1-2 .7 3.3 3.3 0 0 0-2.3 5.6l1.1 1.1a3.3 3.3 0 0 0 5.6-2.3 2.8 2.8 0 0 1 .7-2l.5-.6a3.6 3.6 0 0 0-.4-4.6z"/><circle cx="8.6" cy="15.4" r="1.2"/>',
  ),
};

/** Words in a category name → [icon, Spotify search words]. First match wins. */
const GENRES = [
  [/k-?pop|케이팝/i, 'sparkle', 'k-pop'],
  [/힙합|hip ?hop|rap|랩/i, 'headphones', 'hip hop'],
  [/r&b|알앤비|soul|소울/i, 'heart', 'r&b'],
  [/일렉|electro|edm|dance|댄스|house/i, 'wave', 'electronic'],
  [/어쿠스틱|acoustic/i, 'guitar', 'acoustic'],
  [/록|rock|metal|메탈/i, 'bolt', 'rock'],
  [/인디|indie|alternative|얼터/i, 'cassette', 'indie'],
  [/재즈|jazz|blues|블루스/i, 'notes', 'jazz'],
  [/클래식|classical|piano|피아노/i, 'piano', 'classical'],
  [/라틴|latin|reggaeton/i, 'sun', 'latin'],
  [/컨트리|country|folk|포크/i, 'hat', 'country'],
  [/팝|pop/i, 'mic', 'pop'],
];

/** Two colours per card: [deep, bright]. */
const PALETTE = [
  ['#e0213f', '#ff7a59'],
  ['#e8590c', '#ffb347'],
  ['#c77700', '#ffd166'],
  ['#0b8a5f', '#3ddc97'],
  ['#0a6e94', '#38c6f4'],
  ['#2547d0', '#6f9bff'],
  ['#5b2fd6', '#a98bff'],
  ['#9425c0', '#ec7bff'],
  ['#c81e68', '#ff7eb3'],
  ['#3d4a5e', '#93a7c4'],
  ['#17694a', '#6fd3a0'],
  ['#a8381f', '#f59a6c'],
];

export function genreOf(name) {
  const g = GENRES.find(([re]) => re.test(name || ''));
  return { icon: ICON[g ? g[1] : 'notes'], query: g ? g[2] : name };
}

export const colorsAt = (i) => PALETTE[i % PALETTE.length];

// ---- album art per category (saved on this device) ----
const KEY = 'om_cat_art';
const KEEP_MS = 7 * 864e5;
const RETRY_MS = 6 * 3600e3;

function saved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

/** Saved art for a category, or '' (not found yet / none). */
export function artFor(name) {
  const a = saved()[name];
  return a && a.url && Date.now() - a.at < KEEP_MS ? a.url : '';
}

function remember(name, url) {
  const all = saved();
  all[name] = { url, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full: fine, we look again next time
  }
}

/** The ~300px image of a list of Spotify images. */
const pick = (imgs = []) =>
  [...imgs].sort((a, b) => Math.abs((a.width || 300) - 300) - Math.abs((b.width || 300) - 300))[0]
    ?.url || '';

async function findArt(query, used) {
  const tries = [`genre:"${query}"`, query];
  for (const q of tries) {
    const r = await api('/search?type=track&limit=10&q=' + encodeURIComponent(q));
    const albums = (r?.tracks?.items || []).map((t) => t?.album).filter((a) => a?.images?.length);
    const a = albums.find((x) => !used.has(x.id)) || albums[0];
    if (a) {
      used.add(a.id);
      return pick(a.images);
    }
  }
  return '';
}

let running = false;

/**
 * Looks up the art the cards don't have yet, one at a time, and calls show(name, url)
 * for each one found. Safe to call often: only one run at a time.
 */
export async function fillArt(show) {
  if (running || !state.token) return;
  running = true;
  try {
    const all = saved();
    const used = new Set();
    for (const c of state.cats) {
      if (!state.token || isCoolingDown()) break;
      const had = all[c.name];
      if (c.icon || artFor(c.name) || (had && !had.url && Date.now() - had.at < RETRY_MS)) continue;
      let url = '';
      try {
        url = await findArt(genreOf(c.name).query, used);
      } catch {
        break; // offline or rate limited: try again another time
      }
      remember(c.name, url);
      if (url) show(c.name, url);
      await new Promise((r) => setTimeout(r, 300));
    }
  } finally {
    running = false;
  }
}
