/**
 * My listening history, kept on this device (same idea as Luma's stats).
 *
 * Spotify only returns the last 50 plays, so every time the app is open we merge
 * /me/player/recently-played into a local list. The longer you use Orange Music,
 * the longer the history becomes.
 */
import { api } from '../spotify/auth.js';

const KEY = 'om_history';
const MAX_PLAYS = 6000;
const SYNC_GAP_MS = 3 * 60_000;

let cache = null;
let lastSync = 0;
let syncing = null;

function read() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    cache = [];
  }
  return cache;
}

function write(list) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Full storage: keep the newest half and try once more.
    cache = list.slice(0, Math.floor(list.length / 2));
    try {
      localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {}
  }
}

/** One stored play. Kept small because thousands of them live in localStorage. */
function toPlay(item) {
  const t = item.track;
  const images = t.album?.images || [];
  return {
    at: Date.parse(item.played_at),
    id: t.id,
    uri: t.uri,
    name: t.name,
    artist: (t.artists || []).map((a) => a.name).join(', '),
    artistId: t.artists?.[0]?.id || '',
    artistName: t.artists?.[0]?.name || '',
    album: t.album?.name || '',
    image: (images[images.length - 1] || images[0])?.url || '',
    cover: images[0]?.url || '',
    dur: t.duration_ms || 0,
  };
}

/** All plays, newest first. */
export function plays() {
  return read();
}

/** Merge the latest 50 plays from Spotify. Throttled unless `force`. */
export function syncHistory(force = false) {
  if (syncing) return syncing;
  if (!force && Date.now() - lastSync < SYNC_GAP_MS) return Promise.resolve(read());
  syncing = (async () => {
    try {
      const r = await api('/me/player/recently-played?limit=50');
      const seen = new Set(read().map((p) => p.at + '|' + p.id));
      const fresh = (r.items || [])
        .filter((x) => x?.track?.id && x.played_at)
        .map(toPlay)
        .filter((p) => !seen.has(p.at + '|' + p.id));
      if (fresh.length) {
        write([...fresh, ...read()].sort((a, b) => b.at - a.at).slice(0, MAX_PLAYS));
      }
      lastSync = Date.now();
    } finally {
      syncing = null;
    }
    return read();
  })();
  return syncing;
}

export function clearHistory() {
  write([]);
}
