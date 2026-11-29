import { SPOTIFY_CLIENT_ID, SPOTIFY_SCOPES } from '../config.js';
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

export async function refreshToken() {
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
const MAX_PARALLEL = 4;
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

export async function api(path, method = 'GET', body) {
  if (state.token && Date.now() > state.expires - 30000) await refreshToken();
  if (!state.token || Date.now() > state.expires) throw Error('Spotify 로그인이 필요해요.');
  for (let attempt = 0; ; attempt++) {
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
    } finally {
      release();
    }
    if (r.status === 429 && attempt < 3) {
      const wait = Math.min(Number(r.headers.get('Retry-After')) || 2 ** attempt, 8);
      await sleep(wait * 1000 + Math.random() * 300);
      continue;
    }
    if (r.status === 204) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = Error(
        r.status === 429
          ? 'Spotify 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'
          : j.error?.message || 'Spotify API 오류 ' + r.status,
      );
      err.status = r.status;
      throw err;
    }
    return j;
  }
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
