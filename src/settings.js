/**
 * User settings, saved on this device (localStorage).
 * Read with `settings.x`, change with `setSetting('x', value)`.
 */
const KEY = 'om_settings';

const DEFAULTS = {
  /** Colours: 'auto' (follow the system), 'light' or 'dark'. */
  theme: 'auto',
  /** Where songs play: 'auto' (this browser on computers, Spotify app on phones), 'web', 'remote'. */
  playback: 'auto',
  /** Show a Korean translation under foreign lyric lines (Aria). */
  translate: true,
  /** Show the "늦게 / 빠르게" lyric timing buttons under the lyrics. */
  lyricSync: true,
  /** When a song ends and nothing is queued, keep playing recommended songs. */
  autoplay: true,
  /** Lyric text size: 's' | 'm' | 'l'. */
  lyricSize: 'm',
  /** Crossfade group invite code. Empty = the public group published by Crossfade. */
  crossfadeCode: '',
  /** Show "friends listening now" on the home screen. */
  friendsOnHome: true,
  /** How 새로운 음악 shows albums: 'tile' (grid of covers) | 'list' (rows). */
  newView: 'tile',
  /** How 추천곡 shows songs: 'list' (rows) | 'tile' (grid of covers). */
  recsView: 'list',
};

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings = load();
const listeners = new Set();

export function setSetting(name, value) {
  settings[name] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage may be full or blocked; the setting still applies until reload.
  }
  listeners.forEach((fn) => fn(name, value));
}

/** Call `fn(name, value)` whenever a setting changes. */
export function onSettingChange(fn) {
  listeners.add(fn);
}

export const isPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

/** Resolved playback target: 'web' (this browser) or 'remote' (a Spotify app). */
export function playbackMode() {
  if (settings.playback === 'auto') return isPhone() ? 'remote' : 'web';
  return settings.playback;
}
