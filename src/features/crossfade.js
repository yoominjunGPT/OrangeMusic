/**
 * Friends' listening stats from Crossfade (https://jason2538.github.io/crossfade/).
 *
 * Crossfade's collector publishes each group as an encrypted file on GitHub Pages:
 *   groups/<sha256("crossfade-group-v1:" + code)[0..32]>.enc
 *   = salt(16) | iv(12) | AES-GCM ciphertext, key = PBKDF2-SHA256(code, salt, 600k)
 * GitHub Pages allows cross-origin reads, so we can open it here with the same code.
 * With no code set we use the public group code that Crossfade publishes in site.json.
 */
import { settings } from '../settings.js';

export const CROSSFADE_URL = 'https://jason2538.github.io/crossfade/';
const REFRESH_MS = 60_000;
/** Crossfade hides "listening now" when the collection is older than this... */
const SNAPSHOT_TTL_S = 30 * 60;
/** ...or when that member's song was last seen this long ago. */
const NOW_MAX_AGE_S = 20 * 60;
export const ESTIMATED_TRACK_SECONDS = 210;

let cached = null; // { code, at, snapshot, site }
let loading = null;

async function groupFileId(code) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`crossfade-group-v1:${code}`),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

async function openSnapshot(sealed, code) {
  const salt = sealed.slice(0, 16);
  const iv = sealed.slice(16, 28);
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(code),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed.slice(28));
  return JSON.parse(new TextDecoder().decode(plain));
}

async function fetchSite() {
  const r = await fetch(`${CROSSFADE_URL}site.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw Error('크로스페이드에 연결하지 못했어요');
  return r.json();
}

/**
 * Load (and cache for a minute) the group snapshot.
 * Returns { snapshot, code, isPublic } or throws a readable Error.
 */
export function loadCrossfade(force = false) {
  const wanted = settings.crossfadeCode.trim();
  if (!force && cached && cached.wanted === wanted && Date.now() - cached.at < REFRESH_MS)
    return Promise.resolve(cached);
  if (loading) return loading;
  loading = (async () => {
    try {
      const site = await fetchSite();
      const code = wanted || site.openCode;
      if (!code) throw Error('공개 그룹이 없어요. 설정에서 크로스페이드 초대 코드를 넣어 주세요');
      const id = await groupFileId(code);
      const r = await fetch(`${CROSSFADE_URL}groups/${id}.enc?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (r.status === 404) throw Error('이 초대 코드의 그룹을 찾지 못했어요');
      if (!r.ok) throw Error('그룹 기록을 불러오지 못했어요');
      let snapshot;
      try {
        snapshot = await openSnapshot(new Uint8Array(await r.arrayBuffer()), code);
      } catch {
        throw Error('초대 코드가 맞지 않아요');
      }
      cached = { wanted, code, isPublic: !wanted, snapshot, at: Date.now() };
      return cached;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Cached snapshot if already loaded (no network). */
export const cachedCrossfade = () => cached;

/** This week's overview with stale "listening now" removed (same rules as Crossfade). */
export function weekOverview(snapshot, week = 0) {
  const data = snapshot.overview[week];
  const now = Date.now() / 1000;
  const stale = now - snapshot.generatedAt >= SNAPSHOT_TTL_S;
  return {
    ...data,
    members: data.members.map((m) =>
      stale || (m.nowPlaying?.seen_at && now - m.nowPlaying.seen_at > NOW_MAX_AGE_S)
        ? { ...m, nowPlaying: null }
        : m,
    ),
  };
}

export const memberName = (snapshot, id) =>
  snapshot.overview[0].members.find((m) => m.id === id)?.name ?? '친구';

/** Friends playing right now, then (if nobody is) the latest activity. */
export function friendsListening(snapshot) {
  const members = weekOverview(snapshot).members;
  const now = members
    .filter((m) => m.nowPlaying)
    .map((m) => ({ ...m.nowPlaying, who: m.name, live: true }));
  if (now.length) return now;
  return (snapshot.social?.activity ?? []).slice(0, 12).map((a) => ({
    ...a,
    who: memberName(snapshot, a.memberId),
    live: false,
  }));
}

export function timeAgo(seconds) {
  const s = Math.max(0, Date.now() / 1000 - seconds);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

/** Week label like "11월 23일 – 11월 29일". */
export function weekLabel(week) {
  const { startsOn: a, endsOn: b } = week;
  return `${a.month}월 ${a.day}일 – ${b.month}월 ${b.day}일`;
}
