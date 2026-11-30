import { SPOTIFY_CLIENT_ID } from './config.js';
import { chosenClientId } from './spotify/client-keys.js';

/**
 * Shared mutable app state. Modules read and write these as `state.x`.
 */
export const state = {
  // --- spotify/auth ---
  token: localStorage.getItem('om_token') || '',
  expires: +(localStorage.getItem('om_exp') || 0),
  // The Client ID from config.js wins; otherwise use one the user typed in settings.
  clientId: chosenClientId() || SPOTIFY_CLIENT_ID || localStorage.getItem('om_client') || '',
  redirectUri: undefined, // set in setup()
  volDrag: false,
  volHold: 0,
  volT: 0,
  lastDev: null,
  current: null,
  isPlaying: false,
  devices: [],
  recent: [],
  libraryCache: {},
  lyrics: [],
  activeLyric: -1,
  lyricsTimer: null,
  lastLyricKey: '',
  activeScreen: 'home',
  artHold: 0,
  seekDrag: false,
  seekHold: 0,
  /** Until this time polling keeps our play/pause (Spotify needs a moment to catch up). */
  playHold: 0,
  idleT: 0,
  userScroll: 0,
  nowMode: '',
  lastP: null,
  qItems: [],
  userQ: [],
  // The song just picked, until Spotify reports it (player.js expectSong).
  expect: null,
  qKey: '',
  // --- screens ---
  libShown: '',
  libShownHtml: '',
  // --- now-playing/transition ---
  lastArtId: '',
  // --- now-playing/lyrics ---
  wordMode: false,
  posRef: {
    ms: 0,
    at: 0,
  },
  wordRaf: 0,
  wordT: 0,
  activeEnd: -1,
  trkOff: (() => {
    try {
      return JSON.parse(localStorage.getItem('lyTrkOff') || '{}');
    } catch (e) {
      return {};
    }
  })(),
  lyricTok: 0,
  // --- ui/controls ---
  prevScreen: 'home',
  libKind: 'recent',
  pages: [],
  pageTok: 0,
  cats: [
    'K-Pop',
    '팝',
    '힙합',
    'R&B',
    '록',
    '인디',
    '재즈',
    '클래식',
    '일렉트로닉',
    '라틴',
    '컨트리',
    '어쿠스틱',
  ].map((name) => ({
    name,
  })),
  tintCol: '',
  bFlip: false,
  wheelLock: false,
  wheelT: 0,
  touchY: 0,
  touchDone: false,
  // --- ui/gestures ---
  lastY: 0,
  lastTf: 1,
  tf0: false,
};
