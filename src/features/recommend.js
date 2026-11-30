/**
 * Personal recommendations, built from the user's own listening (Luma's approach).
 * Spotify's /recommendations API is closed to new apps, so we combine:
 *   - the artists you listen to most (/me/top/artists), searched for songs you have NOT
 *     played recently  → "추천곡" and "{이름}의 스테이션"
 *   - your top and liked songs → "나만을 위한 믹스"
 *   - the newest release from your top artists → "최신 발매"
 *   - a time-of-day playlist → "분위기별 음악"
 * Results are cached for 30 minutes.
 */
import { api } from '../spotify/auth.js';
import { plays } from './history.js';

const CACHE_MS = 30 * 60_000;
let cache = null;
let building = null;

const safe = (p) => p.catch(() => ({ items: [] }));

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Round-robin over several lists: a1, b1, c1, a2, b2, … */
function interleave(lists) {
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++)
    for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

function uniqueById(tracks) {
  const seen = new Set();
  return tracks.filter((t) => t?.id && !seen.has(t.id) && seen.add(t.id));
}

/** Songs by one artist (search works in Spotify's development mode; max 10 results). */
async function artistTracks(artist, limit = 10) {
  const find = async (q) => {
    const r = await safe(
      api(
        '/search?' + new URLSearchParams({ q, type: 'track', limit: String(Math.min(limit, 10)) }),
      ),
    );
    return (r.tracks?.items || []).filter((t) => t?.artists?.some((a) => a.id === artist.id));
  };
  const list = await find(`artist:"${artist.name}"`);
  // Some names (symbols, very short names) do not work with the artist: filter.
  return list.length ? list : find(artist.name);
}

/** Artists that appear most in a list of tracks (most frequent first). */
function artistsOf(tracks) {
  const count = new Map();
  for (const t of tracks)
    for (const a of t?.artists || []) {
      if (!a?.id) continue;
      const c = count.get(a.id) || { artist: a, n: 0 };
      c.n++;
      count.set(a.id, c);
    }
  return [...count.values()].sort((x, y) => y.n - x.n).map((c) => c.artist);
}

/** Time-of-day mood: label, playlist search words and card colours. */
export function currentMood(hour = new Date().getHours()) {
  if (hour < 5)
    return {
      title: '새벽 감성',
      query: '새벽 감성',
      desc: '잠 못 드는 새벽에 어울리는 잔잔한 노래',
      icon: 'moon',
      bg: ['#1d2b64', '#3a1c71'],
    };
  if (hour < 11)
    return {
      title: '상쾌한 아침',
      query: 'morning acoustic',
      desc: '하루를 가볍게 시작하는 어쿠스틱',
      icon: 'sun',
      bg: ['#f7b733', '#fc4a1a'],
    };
  if (hour < 17)
    return {
      title: '에너지',
      query: 'workout energy',
      desc: '한순간도 멈추지 않는 강렬한 리듬으로 활력 충전',
      icon: 'bolt',
      bg: ['#00b809', '#00c40c'],
    };
  if (hour < 21)
    return {
      title: '퇴근길',
      query: '퇴근길',
      desc: '하루를 마무리하는 편안한 플레이리스트',
      icon: 'wave',
      bg: ['#ee0979', '#ff6a00'],
    };
  return {
    title: 'Chill',
    query: 'chill night',
    desc: '밤에 듣기 좋은 차분한 음악',
    icon: 'moon',
    bg: ['#0f8a9d', '#1fc8db'],
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Stage 1 (fast, ~4 requests that other screens share): who and what you listen to.
 * The home cards only need this, so they appear before the song searches are done.
 */
async function seeds() {
  const [topA, topT, saved, recent] = await Promise.all([
    safe(api('/me/top/artists?time_range=short_term&limit=10')),
    safe(api('/me/top/tracks?time_range=short_term&limit=30')),
    safe(api('/me/tracks?limit=50')),
    safe(api('/me/player/recently-played?limit=50')),
  ]);
  let topTracks = (topT.items || []).filter((t) => t?.id);
  const liked = (saved.items || []).map((x) => x.track).filter((t) => t?.id);
  const recentTracks = (recent.items || []).map((x) => x.track).filter((t) => t?.id);

  // Seeds, best first. New or quiet accounts often have no "top" data yet (Spotify needs
  // a few weeks of listening), so fall back to longer ranges, followed artists, and the
  // artists of recently played and liked songs.
  let artists = (topA.items || []).filter((a) => a?.id);
  if (artists.length < 5) {
    const [mid, long, follow] = await Promise.all([
      safe(api('/me/top/artists?time_range=medium_term&limit=10')),
      safe(api('/me/top/artists?time_range=long_term&limit=10')),
      safe(api('/me/following?type=artist&limit=20')),
    ]);
    artists = uniqueById([
      ...artists,
      ...(mid.items || []),
      ...(follow.artists?.items || []),
      ...(long.items || []),
    ]);
  }
  if (!topTracks.length) {
    const mid = await safe(api('/me/top/tracks?time_range=medium_term&limit=30'));
    topTracks = (mid.items || []).filter((t) => t?.id);
  }
  const localRecent = plays()
    .slice(0, 200)
    .map((p) => ({ id: p.artistId, name: (p.artist || '').split(', ')[0] }))
    .filter((a) => a.id && a.name);
  artists = uniqueById([
    ...artists,
    ...artistsOf([...recentTracks, ...liked, ...topTracks]),
    ...localRecent,
  ]).filter((a) => a?.name);
  return {
    artists,
    topTracks,
    liked,
    recentTracks,
    mix: uniqueById(shuffle([...topTracks, ...liked, ...recentTracks])).slice(0, 50),
  };
}

/** How long the song searches may take before we go with what has arrived. */
const SEARCH_BUDGET_MS = 10_000;
const SEARCH_ARTISTS = 6;

/** Stage 2: songs by those artists that you have not played lately. */
async function build(s) {
  const { artists, topTracks, liked, recentTracks } = s;
  // Songs you already know well are not "recommendations".
  const known = new Set([
    ...topTracks.map((t) => t.id),
    ...recentTracks.map((t) => t.id),
    ...plays()
      .slice(0, 400)
      .map((p) => p.id),
  ]);
  // If Spotify is slow or asks us to wait ("Too many requests"), do not keep the list
  // empty: after the budget, use the searches that have finished.
  const seedArtists = artists.slice(0, SEARCH_ARTISTS);
  const perArtist = seedArtists.map(() => []);
  await Promise.race([
    Promise.all(seedArtists.map((a, i) => artistTracks(a).then((l) => (perArtist[i] = l)))),
    wait(SEARCH_BUDGET_MS),
  ]);
  const fresh = perArtist.map((list) => shuffle(list.filter((t) => !known.has(t.id))).slice(0, 6));
  const forgottenLikes = shuffle(liked.filter((t) => !known.has(t.id))).slice(0, 10);
  let tracks = uniqueById(interleave([...fresh, forgottenLikes])).slice(0, 50);
  // Not enough new songs: fill up with songs from those artists you have heard, then your
  // own favourites, so the list is never empty while you have any listening history.
  if (tracks.length < 20)
    tracks = uniqueById([
      ...tracks,
      ...shuffle(perArtist.flat()),
      ...shuffle([...topTracks, ...liked, ...recentTracks]),
    ]).slice(0, 50);

  return { at: Date.now(), artists, tracks, mix: s.mix };
}

let seedsP = null;
let seedsAt = 0;

/** { artists, mix } — quick, for the home cards. */
export function recSeeds(force = false) {
  if (force || !seedsP || Date.now() - seedsAt > CACHE_MS) {
    seedsAt = Date.now();
    seedsP = seeds();
  }
  return seedsP;
}

/** { artists, tracks, mix } — cached; `force` rebuilds. */
export function recommendations(force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache);
  if (building) return building;
  building = recSeeds(force)
    .then(build)
    .then((r) => {
      // An empty result (e.g. Spotify was busy) is not kept, so the next try asks again.
      cache = r.tracks.length ? r : null;
      return r;
    })
    .finally(() => (building = null));
  return building;
}

/** Newest album or single from the top artists (null when none could be loaded). */
export async function newestRelease(artists) {
  const lists = await Promise.all(
    artists
      .slice(0, 5)
      .map((a) =>
        safe(api(`/artists/${a.id}/albums?include_groups=album,single&limit=5`)).then(
          (r) => r.items || [],
        ),
      ),
  );
  return (
    lists
      .flat()
      .filter((x) => x?.id && x.release_date)
      .sort((a, b) => b.release_date.localeCompare(a.release_date))[0] || null
  );
}

/** First playlist found for the current mood. */
export async function moodPlaylist(mood) {
  const r = await safe(
    api('/search?' + new URLSearchParams({ q: mood.query, type: 'playlist', limit: '5' })),
  );
  return (r.playlists?.items || []).find((p) => p?.uri) || null;
}

/** Songs by an artist and similar (other top) artists, mixed together. */
export async function artistStation(main, others) {
  const lists = await Promise.all([main, ...others.slice(0, 2)].map((a) => artistTracks(a)));
  return uniqueById(interleave(lists.map((l) => shuffle(l)))).slice(0, 40);
}
