/**
 * Favourites (Spotify "좋아요 표시한 곡") and "new albums from my artists".
 *
 * Saving uses /me/tracks; if Spotify answers that this endpoint is gone (newer apps use
 * the unified /me/library endpoints), we retry with /me/library and remember which works.
 */
import { api } from '../spotify/auth.js';

let useLibraryApi = false;
const liked = new Map(); // track id -> true/false

const gone = (e) => [403, 404, 410].includes(e?.status);

async function call(oldPath, newPath, method) {
  if (!useLibraryApi) {
    try {
      return await api(oldPath, method);
    } catch (e) {
      if (!gone(e)) throw e;
      useLibraryApi = true;
    }
  }
  return api(newPath, method);
}

/** Cached like state for a track id (undefined = not checked yet). */
export const isLikedCached = (id) => liked.get(id);

export async function checkLiked(track) {
  if (!track?.id) return false;
  if (liked.has(track.id)) return liked.get(track.id);
  const r = await call(
    `/me/tracks/contains?ids=${track.id}`,
    `/me/library/contains?uris=${encodeURIComponent(track.uri)}`,
    'GET',
  );
  const on = Array.isArray(r) ? !!r[0] : false;
  liked.set(track.id, on);
  return on;
}

export async function setLiked(track, on) {
  await call(
    `/me/tracks?ids=${track.id}`,
    `/me/library?uris=${encodeURIComponent(track.uri)}`,
    on ? 'PUT' : 'DELETE',
  );
  liked.set(track.id, on);
}

/* ===== 새 앨범: 내가 많이 듣거나 팔로우한 아티스트의 새 앨범·싱글 ===== */
let newCache = null;

/**
 * Newest albums and singles from my top artists (4 weeks + 6 months) and followed artists,
 * newest first. Cached for 30 minutes.
 */
export async function myNewReleases(limit = 24) {
  if (newCache && Date.now() - newCache.at < 30 * 60_000) return newCache.items.slice(0, limit);
  const safe = (p) => p.catch(() => ({}));
  const [shortA, midA, follow] = await Promise.all([
    safe(api('/me/top/artists?time_range=short_term&limit=10')),
    safe(api('/me/top/artists?time_range=medium_term&limit=10')),
    safe(api('/me/following?type=artist&limit=20')),
  ]);
  const artists = [];
  const seenA = new Set();
  for (const a of [
    ...(shortA.items || []),
    ...(follow.artists?.items || []),
    ...(midA.items || []),
  ]) {
    if (a?.id && !seenA.has(a.id)) {
      seenA.add(a.id);
      artists.push(a);
    }
  }
  const lists = await Promise.all(
    artists
      .slice(0, 10)
      .map((a) =>
        safe(api(`/artists/${a.id}/albums?include_groups=album,single&limit=5`)).then(
          (r) => r.items || [],
        ),
      ),
  );
  const seen = new Set();
  const items = lists
    .flat()
    .filter((x) => x?.id && x.release_date && !seen.has(x.id) && seen.add(x.id))
    .sort((a, b) => b.release_date.localeCompare(a.release_date));
  newCache = { at: Date.now(), items };
  return items.slice(0, limit);
}
