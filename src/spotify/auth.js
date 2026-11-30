import { SPOTIFY_CLIENT_ID, SPOTIFY_SCOPES } from '../config.js';
import {
  backupExpired,
  chosenClientId,
  markAutoSwitchTried,
  mayAutoSwitch,
  rememberChoice,
} from './client-keys.js';
import { init } from '../ui/render.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';

function defaultRedirect() {
  let o = location.origin;
  if (location.hostname === 'localhost') o = o.replace('localhost', '127.0.0.1');
  return o + location.pathname;
}

const scopes = SPOTIFY_SCOPES;

export function toast(s) {
  let e = $('#toast');
  e.textContent = s;
  e.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => e.classList.remove('show'), 2600);
}

const isConnected = () => !!(state.token || localStorage.getItem('om_refresh'));

export function showSettings() {
  const on = isConnected();
  let who = '';
  if (on) {
    try {
      who = (JSON.parse(localStorage.getItem('om_me') || 'null') || {}).name || '';
    } catch (e) {}
  }
  $('#clientId').value = state.clientId;
  $('#setTitle').textContent = on ? 'Spotify 계정' : 'Spotify 로그인';
  $('#setWho').hidden = !on;
  $('#setWho').textContent = on
    ? who
      ? who + ' 계정으로 연결되어 있어요.'
      : 'Spotify에 연결되어 있어요.'
    : '';
  // With a Client ID in config.js the user only needs to press "Spotify로 로그인".
  $('#clientField').hidden = on || !!SPOTIFY_CLIENT_ID;
  $('#setSave').hidden = on || !!SPOTIFY_CLIENT_ID;
  $('#setConn').hidden = on;
  $('#setOut').hidden = !on;
  $('#settingsModal').classList.add('show');
}

export function logout() {
  shared.clear();
  ['om_token', 'om_exp', 'om_refresh', 'om_me', 'om_verifier', 'om_state'].forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  });
  state.token = '';
  state.expires = 0;
  closeSettings();
  toast('로그아웃했어요');
  setTimeout(() => location.reload(), 400);
}

export function closeSettings() {
  $('#settingsModal').classList.remove('show');
}

export function closeModal(id) {
  $('#' + id).classList.remove('show');
}

export function saveSettings() {
  state.clientId = $('#clientId').value.trim();
  state.redirectUri = defaultRedirect();
  localStorage.setItem('om_client', state.clientId);
  closeSettings();
  toast('설정을 저장했어요');
}

function rand(n = 64) {
  let a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a]
    .map((x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[x % 62])
    .join('');
}

async function challenge(v) {
  let d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return btoa(String.fromCharCode(...new Uint8Array(d)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function connectSpotify() {
  let ci = SPOTIFY_CLIENT_ID ? '' : $('#clientId').value.trim();
  state.redirectUri = defaultRedirect();
  if (ci) {
    state.clientId = ci;
    localStorage.setItem('om_client', ci);
  }
  if (!state.clientId) {
    showSettings();
    toast('Client ID를 먼저 입력하세요');
    return;
  }
  let v = rand();
  localStorage.setItem('om_verifier', v);
  let c = await challenge(v),
    oauthState = rand(24);
  localStorage.setItem('om_state', oauthState);
  let u = new URL('https://accounts.spotify.com/authorize');
  u.search = new URLSearchParams({
    client_id: state.clientId,
    response_type: 'code',
    redirect_uri: state.redirectUri,
    code_challenge_method: 'S256',
    code_challenge: c,
    state: oauthState,
    scope: scopes,
  });
  location.href = u;
}

let refreshing = null;
let refreshFailedAt = 0;

/**
 * Get a new access token. Only one refresh runs at a time (many callers used to start their
 * own, which Spotify answered with "Too many requests"), and after a failure we wait 30s.
 */
export function refreshToken() {
  if (refreshing) return refreshing;
  if (Date.now() - refreshFailedAt < 30_000) return Promise.resolve(false);
  refreshing = doRefreshToken()
    .then((ok) => {
      if (!ok) refreshFailedAt = Date.now();
      return ok;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

async function doRefreshToken() {
  let rt = localStorage.getItem('om_refresh');
  if (!rt || !state.clientId) return false;
  try {
    let r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: state.clientId,
        grant_type: 'refresh_token',
        refresh_token: rt,
      }),
    });
    let j = await r.json();
    if (!r.ok) return false;
    state.token = j.access_token;
    state.expires = Date.now() + j.expires_in * 1000;
    localStorage.setItem('om_token', state.token);
    localStorage.setItem('om_exp', state.expires);
    if (j.refresh_token) localStorage.setItem('om_refresh', j.refresh_token);
    return true;
  } catch (e) {
    return false;
  }
}

/*
 * Development-mode Spotify apps get a small request budget. Many requests at once (home,
 * 새 앨범, 추천곡 all load together) can be answered with 429 "Too Many Requests", which used to
 * make whole sections come back empty. So: at most 4 requests run at a time, and a 429 is
 * retried after the wait Spotify asks for (Retry-After), up to 3 times.
 */
const MAX_PARALLEL = 6;
let running = 0;
const waiting = [];
async function slot() {
  if (running >= MAX_PARALLEL) await new Promise((r) => waiting.push(r));
  running++;
}
function release() {
  running--;
  waiting.shift()?.();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** After a 429 every request waits until this time (shared, so they do not all retry). */
let coolUntil = 0;
/** True while Spotify asked us to slow down (background polling skips then). */
export const isCoolingDown = () => Date.now() < coolUntil;

/** Spotify error → short Korean message. */
function friendlyError(status, j) {
  const msg = j?.error?.message || '';
  const reason = j?.error?.reason || '';
  if (status === 429) return 'Spotify 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (reason === 'NO_ACTIVE_DEVICE' || /no active device/i.test(msg))
    return '재생 중인 기기가 없어요. 곡을 눌러 재생을 시작하거나 기기를 골라 주세요.';
  if (reason === 'PREMIUM_REQUIRED' || /premium/i.test(msg))
    return '이 기능은 Spotify Premium이 필요해요.';
  if (/device not found/i.test(msg)) return '재생 기기를 찾지 못했어요. 다시 시도해 주세요.';
  if (status === 403 && /restrict|disallow/i.test(msg + reason))
    return '지금 재생 중인 기기에서는 할 수 없는 동작이에요.';
  if (status === 401) return 'Spotify 로그인이 만료됐어요. 다시 로그인해 주세요.';
  return msg || 'Spotify API 오류 ' + status;
}

/*
 * The same GET asked by several screens at start-up (최근 재생, 많이 듣는 아티스트, 좋아요 곡 …)
 * is sent once and shared for 90 seconds. Fewer requests: faster start, and far less
 * "Too many requests". Live player state and like checks are always asked fresh, and any
 * change (PUT/POST/DELETE) forgets the shared answers.
 */
const SHARE_MS = 90_000;
const shared = new Map();
const shareable = (path) =>
  path.startsWith('/me/player/recently-played') || !/^\/me\/player|\/contains/.test(path);

export function forgetSharedRequests() {
  shared.clear();
}

export function api(path, method = 'GET', body) {
  if (method !== 'GET') {
    shared.clear();
    return request(path, method, body);
  }
  if (!shareable(path)) return request(path, method, body);
  const hit = shared.get(path);
  if (hit && Date.now() - hit.at < SHARE_MS) return hit.p;
  const p = request(path, method, body);
  shared.set(path, { at: Date.now(), p });
  p.catch(() => shared.get(path)?.p === p && shared.delete(path));
  return p;
}

async function request(path, method, body) {
  if (state.token && Date.now() > state.expires - 30000) await refreshToken();
  if (!state.token || Date.now() > state.expires) throw Error('Spotify 로그인이 필요해요.');
  for (let attempt = 0; ; attempt++) {
    if (isCoolingDown()) await sleep(coolUntil - Date.now());
    await slot();
    let r;
    try {
      r = await fetch('https://api.spotify.com/v1' + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + state.token,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (netErr) {
      // The connection dropped for a moment: try again twice before giving up.
      if (attempt < 2) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      const err = Error('Spotify에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', {
        cause: netErr,
      });
      err.status = 0;
      throw err;
    } finally {
      release();
    }
    // The login ran out early (e.g. the computer slept): renew it once and ask again.
    if (r.status === 401 && attempt === 0 && localStorage.getItem('om_refresh')) {
      await refreshToken();
      if (state.token) continue;
    }
    // Spotify sometimes answers 500/502/503 for a moment. Ask again, but only for requests
    // that are safe to repeat (reading, or setting a value): never "next song" twice.
    if (r.status >= 500 && attempt < 2 && (method === 'GET' || method === 'PUT')) {
      await sleep(400 * (attempt + 1));
      continue;
    }
    if (r.status === 429) {
      const asked = Number(r.headers.get('Retry-After')) || 2 ** (attempt + 1);
      const wait = Math.min(asked, 30);
      coolUntil = Math.max(coolUntil, Date.now() + wait * 1000);
      // Still limited after retries, or Spotify wants a long break: use the backup key.
      const stuck = attempt >= 3 || asked >= 60;
      if (stuck) switchForRateLimit();
      if (!stuck) continue;
    }
    if (r.status === 204) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = Error(friendlyError(r.status, j));
      err.status = r.status;
      err.reason = j.error?.reason || '';
      err.raw = j.error?.message || '';
      throw err;
    }
    return j;
  }
}

/* ===== Main / backup Client ID (see client-keys.js) ===== */
let switching = false;

/**
 * Use the backup (`backup` true) or the main Client ID. A Spotify login belongs to one
 * Client ID, so when signed in we sign in again with the new one (Spotify login page).
 */
export function switchClient(backup, message = '') {
  if (switching) return;
  const wasConnected = isConnected();
  rememberChoice(backup);
  state.clientId = chosenClientId();
  if (!wasConnected) return;
  switching = true;
  ['om_token', 'om_exp', 'om_refresh', 'om_verifier', 'om_state'].forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  });
  state.token = '';
  state.expires = 0;
  shared.clear();
  if (message) toast(message);
  setTimeout(() => connectSpotify(), message ? 1800 : 0);
}

/** Called when Spotify keeps saying "Too many requests" to the main Client ID. */
function switchForRateLimit() {
  if (!mayAutoSwitch() || !isConnected()) return;
  markAutoSwitchTried();
  switchClient(true, 'Spotify 요청이 너무 많아서 예비 키로 바꿀게요. 잠깐 로그인 화면을 거쳐요');
}

/**
 * The backup's 12 hours are over: go back to the main Client ID. At start-up right away;
 * later only while nothing is playing, so a song is not cut off.
 */
export function checkBackupExpiry(onStart = false) {
  if (!backupExpired()) return;
  if (!onStart && state.isPlaying) return;
  switchClient(false, '예비 키 사용 시간(12시간)이 끝나서 기본 키로 돌아갈게요');
}

export async function callback() {
  let q = new URLSearchParams(location.search),
    code = q.get('code');
  if (q.get('error')) {
    toast('Spotify 로그인이 취소됐어요');
    history.replaceState({}, '', state.redirectUri);
    return;
  }
  if (!code) return;
  if (q.get('state') !== localStorage.getItem('om_state')) {
    toast('보안 확인에 실패했어요');
    return;
  }
  try {
    let r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: state.clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: state.redirectUri,
        code_verifier: localStorage.getItem('om_verifier'),
      }),
    });
    let j = await r.json();
    if (!r.ok) throw Error(j.error_description || '토큰 발급 실패');
    state.token = j.access_token;
    state.expires = Date.now() + j.expires_in * 1000;
    localStorage.setItem('om_token', state.token);
    localStorage.setItem('om_exp', state.expires);
    if (j.refresh_token) localStorage.setItem('om_refresh', j.refresh_token);
    history.replaceState({}, '', state.redirectUri);
    toast('Spotify에 연결됐어요');
    await init();
  } catch (e) {
    toast(e.message);
  }
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  state.redirectUri = defaultRedirect();
}
