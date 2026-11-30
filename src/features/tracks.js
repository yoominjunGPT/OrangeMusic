/**
 * Songs and albums the app has already shown, by Spotify URI / album id.
 * Lets the player show a song the moment it is picked (before Spotify confirms it),
 * lets a song row play "the rest of its list", and lets an album page draw its header
 * before Spotify answers.
 */
const tracks = new Map();
const albums = new Map();
const lists = new Map();
const MAX = 4000;

function trim(map) {
  if (map.size <= MAX) return;
  const extra = map.size - MAX;
  let i = 0;
  for (const k of map.keys()) {
    if (i++ >= extra) break;
    map.delete(k);
  }
}

export function rememberTrack(t) {
  if (!t?.uri) return;
  tracks.set(t.uri, t);
  if (t.album?.id && t.album.images?.length) rememberAlbum(t.album);
  trim(tracks);
}

export const knownTrack = (uri) => tracks.get(uri) || null;

export function rememberAlbum(a) {
  if (!a?.id) return;
  albums.set(a.id, { ...albums.get(a.id), ...a });
  trim(albums);
}

export const knownAlbum = (id) => albums.get(id) || null;

/** A named list of songs on screen (search results, liked songs …): play from row i. */
export function rememberList(key, list) {
  const clean = list.filter((t) => t?.uri);
  clean.forEach(rememberTrack);
  lists.set(key, clean);
}

export const listSongs = (key) => lists.get(key) || [];

/** A track object from the Web Playback SDK, in the Web API's shape. */
export function fromSdkTrack(t) {
  if (!t?.uri) return null;
  const idOf = (uri) =>
    String(uri || '')
      .split(':')
      .pop();
  const known = tracks.get(t.uri);
  if (known) return known;
  return {
    id: t.id || idOf(t.uri),
    uri: t.uri,
    name: t.name,
    duration_ms: t.duration_ms,
    artists: (t.artists || []).map((a) => ({ name: a.name, uri: a.uri, id: idOf(a.uri) })),
    album: t.album
      ? { name: t.album.name, uri: t.album.uri, id: idOf(t.album.uri), images: t.album.images }
      : null,
  };
}
