import { curMs, loadLyrics, paintWords, syncLyrics } from './now-playing/lyrics.js';
import { artPop, closeNow, openNowPlaying, setMode } from './now-playing/transition.js';
import { go } from './screens.js';
import { api, isCoolingDown, refreshToken, toast } from './spotify/auth.js';
import { IC, setPlay, tint } from './ui/controls.js';
import { art, artistNames, esc } from './ui/render.js';
import { $ } from './utils/dom.js';
import { state } from './state.js';
import {
  ownDeviceId,
  reconnectWebPlayback,
  unlockAudio,
  webDeviceId,
  WEB_DEVICE_NAME,
} from './features/web-playback.js';
import { syncHistory } from './features/history.js';
import { checkLiked, isLikedCached, setLiked } from './features/library.js';

/** Add a song to 즐겨찾기 (Spotify 좋아요 표시한 곡). Used by the song ••• menu. */
export async function saveTrack(id) {
  try {
    await setLiked({ id, uri: 'spotify:track:' + id }, true);
    if (state.current?.id === id) paintHeart();
    toast('즐겨찾기에 추가했어요 · 보관함 > 노래');
  } catch (e) {
    toast(e.message);
  }
}

/** Heart button on the now-playing screen: add or remove the current song. */
export async function toggleSaveCurrent() {
  const t = state.current;
  if (!t?.id) return;
  const on = !(isLikedCached(t.id) ?? false);
  paintHeart(on, true);
  try {
    await setLiked(t, on);
    toast(on ? '즐겨찾기에 추가했어요 · 보관함 > 노래' : '즐겨찾기에서 뺐어요');
  } catch (e) {
    paintHeart(!on);
    toast(e.message);
  }
}

/** Draw the heart for the current song (filled = in 즐겨찾기). */
export function paintHeart(on = isLikedCached(state.current?.id) ?? false, pop = false) {
  const b = $('#nowStar');
  if (!b) return;
  b.innerHTML = IC[on ? 'heartFill' : 'heart'];
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? '즐겨찾기에서 빼기' : '즐겨찾기에 추가');
  if (pop && b.animate)
    b.animate(
      [{ transform: 'scale(.6)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
      {
        duration: 420,
        easing: 'cubic-bezier(.34,1.56,.64,1)',
      },
    );
}

export async function loadDevices() {
  try {
    let r = await api('/me/player/devices');
    state.devices = r.devices || [];
  } catch (e) {}
}

/**
 * Where to play.
 *  1. Music is playing right now on another device (e.g. the Spotify app on your phone):
 *     keep playing there — picking a song here should not pull playback away from it.
 *  2. Otherwise this browser, when "play in this browser" is on and works (Aria).
 *  3. Otherwise the active Spotify app, otherwise any available device.
 * Use the device button (기기 선택) to move playback on purpose.
 */
async function targetDevice() {
  unlockAudio();
  const last = state.lastP;
  if (last?.is_playing && last.device?.id && last.device.id !== ownDeviceId()) {
    if (!last.device.is_restricted) return last.device.id;
  }
  const own = await webDeviceId();
  if (own) return own;
  await loadDevices();
  const d =
    state.devices.find((x) => x.is_active && !x.is_restricted) ||
    state.devices.find((x) => !x.is_restricted) ||
    state.devices[0];
  if (!d) {
    toast('재생할 기기가 없어요. 휴대폰이나 컴퓨터에서 Spotify 앱을 한 번 열어 주세요');
    return null;
  }
  return d.id;
}

/** Spotify did not find the device (it went to sleep, or the browser player dropped). */
const lostDevice = (e) => e?.status === 404 || /device not found/i.test(e?.raw || '');

/**
 * Start playback with `body` on the best device. If that device is gone, reconnect this
 * browser's player (or look up the devices again) and try once more.
 */
async function startPlayback(body) {
  const id = await targetDevice();
  if (!id) return false;
  const play = (dev) => api('/me/player/play?device_id=' + encodeURIComponent(dev), 'PUT', body);
  try {
    await play(id);
  } catch (e) {
    if (!lostDevice(e)) throw e;
    let retry = null;
    if (id === ownDeviceId() || !ownDeviceId()) retry = await reconnectWebPlayback();
    if (!retry) {
      await loadDevices();
      retry = (state.devices.find((x) => x.is_active) || state.devices[0])?.id;
    }
    if (!retry) throw e;
    await play(retry);
  }
  state.isPlaying = true;
  setPlay();
  setTimeout(refreshPlayback, 700);
  return true;
}

export async function playTrack(uri) {
  try {
    await startPlayback({ uris: [uri] });
  } catch (e) {
    toast(e.message);
  }
}

/**
 * Play a song known only by title and artist (friends' songs from Crossfade).
 * Same search as Aria's ariaPlay: exact field search first, then a loose search.
 */
export async function playByName(track, artist) {
  if (!state.token) return toast('먼저 Spotify로 로그인해 주세요');
  const clean = (t) => String(t ?? '').replace(/["']/g, '');
  try {
    let r = await api(
      '/search?' +
        new URLSearchParams({
          q: `track:${clean(track)} artist:${clean(artist)}`,
          type: 'track',
          limit: 1,
        }),
    );
    let found = r.tracks?.items?.[0];
    if (!found) {
      r = await api(
        '/search?' + new URLSearchParams({ q: `${track} ${artist}`, type: 'track', limit: 1 }),
      );
      found = r.tracks?.items?.[0];
    }
    if (!found) return toast('Spotify에서 이 곡을 찾지 못했어요');
    await playTrack(found.uri);
  } catch (e) {
    toast(e.message);
  }
}

/** Play a list of songs (up to 100), starting at `index`. Used by stations and 추천곡. */
export async function playUris(uris, index = 0) {
  if (!uris.length) return toast('재생할 곡이 없어요');
  try {
    const start = Math.max(0, Math.min(index, uris.length - 1));
    const from = Math.max(0, Math.min(start, uris.length - 100));
    await startPlayback({
      uris: uris.slice(from, from + 100),
      offset: { position: start - from },
    });
  } catch (e) {
    toast(e.message);
  }
}

export async function playContext(uri, sh) {
  try {
    // Shuffle needs a device that exists; set it on the current one if there is one.
    if (state.lastP?.device) await api('/me/player/shuffle?state=' + !!sh, 'PUT').catch(() => {});
    await startPlayback({ context_uri: uri });
    if (!state.lastP?.device && sh)
      setTimeout(() => api('/me/player/shuffle?state=true', 'PUT').catch(() => {}), 900);
  } catch (e) {
    toast(e.message);
  }
}

export async function refreshPlayback() {
  try {
    const t0 = performance.now();
    let p = await api('/me/player');
    const t1 = performance.now(),
      prev = state.posRef,
      wasPl = state.isPlaying;
    if (!p?.item) {
      // Nothing is playing on any device (e.g. the Spotify app was closed): show "paused".
      state.lastP = p || null;
      if (state.isPlaying && Date.now() > state.playHold) {
        state.isPlaying = false;
        setPlay();
      }
      if (!state.current) {
        $('#miniTitle').textContent = '재생 중이 아님';
        $('.mini .minitext').classList.add('solo');
      }
      return;
    }
    state.current = p.item;
    if (Date.now() > state.playHold) state.isPlaying = p.is_playing;
    state.lastP = p;
    paintPills();
    if (state.nowMode === 'queue' && state.qKey !== state.current.id) {
      state.qKey = state.current.id;
      loadQueue();
    }
    {
      const mi = $('#miniArt'),
        u = art(state.current);
      if (u) mi.src = u;
      mi.classList.toggle('ph', !u);
    }
    $('.mini .minitext').classList.remove('solo');
    $('#miniTitle').textContent = state.current.name;
    $('#miniArtist').textContent = artistNames(state.current);
    setPlay();
    {
      const u = art(state.current),
        chg = state.lastArtId && state.lastArtId !== state.current.id;
      state.lastArtId = state.current.id;
      if (chg) {
        const im = new Image();
        let done = 0;
        const go = () => {
          if (done++) return;
          $('#nowArt').src = u;
          artPop();
        };
        im.onload = go;
        im.onerror = go;
        im.src = u;
        setTimeout(go, 900);
      } else if (u) $('#nowArt').src = u;
      if (!u) $('#nowArt').classList.add('ph');
    }
    tint(art(state.current));
    $('#nowPlaying').style.setProperty('--art', 'url("' + art(state.current) + '")');
    $('#devName').textContent = p.device?.name || '';
    state.lastDev = p.device || null;
    if (
      !state.volDrag &&
      Date.now() > state.volHold &&
      p.device &&
      p.device.volume_percent != null
    ) {
      let vs = $('#volSl'),
        vv = p.device.volume_percent;
      vs.querySelector('input').value = vv;
      vs.classList.add('snap');
      vs.style.setProperty('--p', vv + '%');
    }
    $('#nowTitle').textContent = state.current.name;
    $('#nowArtist').textContent = artistNames(state.current);
    paintProgress(p.progress_ms || 0);
    let k = state.current.id + '|' + state.current.name;
    if (k !== state.lastLyricKey) {
      // A new song started: the previous one is now in Spotify's "recently played".
      if (state.lastLyricKey) setTimeout(() => syncHistory().catch(() => {}), 5000);
      state.lastLyricKey = k;
      loadLyrics(state.current);
      paintHeart(false);
      const t = state.current;
      checkLiked(t)
        .then(() => state.current?.id === t.id && paintHeart())
        .catch(() => {});
    }
    {
      const at = t0 + (t1 - t0) / 2;
      let ms = p.progress_ms || 0;
      if (wasPl && p.is_playing) {
        const pr = prev.ms + (at - prev.at),
          dr = ms - pr;
        if (Math.abs(dr) < 250) ms = pr + dr * 0.35;
      }
      state.posRef = {
        ms,
        at,
      };
    }
    syncLyrics(curMs());
    paintWords(true);
  } catch (e) {}
}

/** Seek bar and times for position `ms` of the current song. */
function paintProgress(ms) {
  if (!state.current || state.seekDrag || Date.now() <= state.seekHold) return;
  const dur = state.current.duration_ms || 1;
  const sv = Math.round((Math.min(ms, dur) / dur) * 1000),
    sl = $('#seekSl'),
    old = parseFloat(sl.style.getPropertyValue('--p')) || 0;
  $('#seek').value = sv;
  sl.classList.toggle('snap', Math.abs(sv / 10 - old) > 3);
  sl.style.setProperty('--p', sv / 10 + '%');
  $('#elapsed').textContent = fmt(ms);
  $('#duration').textContent = fmtRem(ms, dur);
}

/*
 * Keeping in step with Spotify (this browser, the Spotify app, or any other device).
 * Asking Spotify every second used to hit its rate limit ("Too many requests"), so:
 *  - between polls the seek bar and lyrics move on by themselves (no network),
 *  - polls every 3s while playing, 8s while paused, none while this tab is hidden,
 *  - right away when you come back to this tab (e.g. from the Spotify app), when this
 *    browser's player reports a change, or after a button press,
 *  - none while Spotify asks us to slow down.
 */
const POLL_PLAYING_MS = 3000;
const POLL_IDLE_MS = 8000;
let pollTimer = 0;
let pollSoon = 0;
let endPinged = '';

function schedulePoll(ms) {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(pollOnce, ms);
}

async function pollOnce() {
  if (document.hidden) return; // visibilitychange starts it again
  if (state.token && !isCoolingDown()) {
    if (Date.now() > state.expires - 30000) await refreshToken();
    if (Date.now() < state.expires) await refreshPlayback();
  }
  schedulePoll(state.isPlaying ? POLL_PLAYING_MS : POLL_IDLE_MS);
}

/** Ask Spotify soon (debounced), e.g. after the user pressed a button. */
export function refreshSoon(ms = 400) {
  clearTimeout(pollSoon);
  pollSoon = setTimeout(() => {
    if (!document.hidden) schedulePoll(0);
  }, ms);
}

export function startPlaybackSync() {
  schedulePoll(0);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) schedulePoll(0);
  });
  window.addEventListener('focus', () => refreshSoon(150));
  window.addEventListener('om:playerchange', () => refreshSoon(300));
  setInterval(() => {
    if (document.hidden || !state.current || !state.isPlaying) return;
    const ms = state.posRef.ms + (performance.now() - state.posRef.at);
    paintProgress(ms);
    syncLyrics(curMs());
    // The song should have ended: check what plays next without waiting for the poll.
    // (once per song, so a slow answer does not turn into a burst of requests)
    if (ms > (state.current.duration_ms || Infinity) + 800 && endPinged !== state.current.id) {
      endPinged = state.current.id;
      refreshSoon(0);
    }
  }, 250);
}

function fmtRem(pos, dur) {
  let n = Math.max(0, Math.ceil(((dur || 0) - (pos || 0)) / 1000));
  return '-' + Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

function fmt(ms) {
  let n = Math.floor((ms || 0) / 1000);
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

/** Spotify has no active device: e.g. playback was stopped in the Spotify app a while ago. */
const noDevice = (e) => e?.reason === 'NO_ACTIVE_DEVICE' || e?.status === 404;

export async function togglePlayback() {
  unlockAudio();
  const wantPlay = !state.isPlaying;
  // Draw the new state at once; polling corrects it if Spotify disagrees.
  state.isPlaying = wantPlay;
  state.playHold = Date.now() + 2500;
  setPlay();
  try {
    await api(wantPlay ? '/me/player/play' : '/me/player/pause', 'PUT');
  } catch (firstErr) {
    let e = firstErr;
    if (wantPlay && noDevice(e)) {
      // Nothing active: wake a device (this browser first) and continue where we left off.
      try {
        const id = await targetDevice();
        if (id) {
          await api('/me/player', 'PUT', { device_ids: [id], play: true });
          setTimeout(refreshPlayback, 800);
          return;
        }
      } catch (e2) {
        e = e2;
      }
    }
    state.isPlaying = !wantPlay;
    state.playHold = 0;
    setPlay();
    // Pausing something that already stopped elsewhere is not an error for the user.
    if (wantPlay || !noDevice(e)) toast(e.message);
  }
}

async function skip(dir) {
  try {
    await api('/me/player/' + dir, 'POST');
    setTimeout(refreshPlayback, 700);
  } catch (e) {
    toast(e.message);
  }
}
export const nextTrack = () => skip('next');
export const previousTrack = () => skip('previous');

export function previewSeek(v) {
  let d = state.current?.duration_ms || 0,
    pos = (v / 1000) * d;
  $('#elapsed').textContent = fmt(pos);
  $('#duration').textContent = fmtRem(pos, d);
}

export async function seekPlayback(v) {
  if (!state.current) return;
  try {
    await api(
      '/me/player/seek?position_ms=' + Math.round((v / 1000) * state.current.duration_ms),
      'PUT',
    );
  } catch (e) {
    toast(e.message);
  }
}

export async function toggleShuffle() {
  try {
    const p = state.lastP?.device ? state.lastP : await api('/me/player');
    if (!p?.device) throw Error('재생 중인 기기가 없어요. 먼저 곡을 재생해 주세요.');
    const on = !p.shuffle_state;
    await api('/me/player/shuffle?state=' + on, 'PUT');
    toast(on ? '셔플 켜짐' : '셔플 꺼짐');
    if (state.lastP) state.lastP.shuffle_state = on;
    paintPills();
  } catch (e) {
    toast(e.message);
  }
}

const REPEAT_LABEL = { off: '반복 끔', context: '전체 반복', track: '한 곡 반복' };
export async function cycleRepeat() {
  try {
    const p = state.lastP?.device ? state.lastP : await api('/me/player');
    if (!p?.device) throw Error('재생 중인 기기가 없어요. 먼저 곡을 재생해 주세요.');
    const s = p.repeat_state === 'off' ? 'context' : p.repeat_state === 'context' ? 'track' : 'off';
    await api('/me/player/repeat?state=' + s, 'PUT');
    toast(REPEAT_LABEL[s]);
    if (state.lastP) state.lastP.repeat_state = s;
    paintPills();
  } catch (e) {
    toast(e.message);
  }
}

export function openQueue() {
  if (!$('#nowPlaying').classList.contains('show')) openNowPlaying();
  if (state.nowMode === 'queue') return setMode('');
  setMode('queue');
  paintPills();
  state.qKey = state.current?.id || '';
  loadQueue();
}

async function loadQueue() {
  try {
    const q = await api('/me/player/queue');
    state.qItems = (q.queue || []).filter((x) => x && x.uri);
    renderQueue();
  } catch (e) {
    $('#qList').innerHTML = '';
    $('#qAutoList').innerHTML = '<div class="lyricnone">' + esc(e.message) + '</div>';
  }
}

function qrow(t) {
  let a = '';
  try {
    a = artistNames(t);
  } catch (e) {}
  return `<div class="qrow" onclick="playTrack('${t.uri}')"><img decoding="async" src="${art(t)}" alt="" loading="lazy"><div><b>${esc(t.name)}${t.explicit ? '<em>E</em>' : ''}</b><small>${esc(a)}</small></div><i class="grip">${IC.grip}</i></div>`;
}

function renderQueue() {
  state.userQ = state.userQ.filter((u) => state.qItems.some((t) => t.uri === u));
  $('#qList').innerHTML = state.qItems
    .filter((t) => state.userQ.includes(t.uri))
    .map(qrow)
    .join('');
  $('#qAutoList').innerHTML = state.qItems
    .filter((t) => !state.userQ.includes(t.uri))
    .map(qrow)
    .join('');
}

function paintPills() {
  const p = state.lastP || {};
  $('#qShuf').classList.toggle('on', !!p.shuffle_state);
  $('#qRep').classList.toggle('on', !!p.repeat_state && p.repeat_state !== 'off');
  $('#qAuto').classList.toggle('on', state.autoOn);
  $('#qAutoSec').style.display = state.autoOn ? '' : 'none';
}

export function toggleAuto() {
  state.autoOn = !state.autoOn;
  paintPills();
  toast(state.autoOn ? '자동 재생 켜짐' : '자동 재생 꺼짐');
}

export function clearQueue() {
  toast('Spotify는 대기열 비우기를 지원하지 않아요');
}

export function addSongsToQueue() {
  closeNow();
  go('search');
  setTimeout(() => $('#searchInput').focus(), 350);
}

export async function addToQueue(uri) {
  try {
    await api('/me/player/queue?uri=' + encodeURIComponent(uri), 'POST');
    state.userQ.push(uri);
    toast('대기열에 추가했어요');
    if (state.nowMode === 'queue') setTimeout(loadQueue, 700);
  } catch (e) {
    toast(e.message);
  }
}
/* ===== 미니 재생창 <-> 재생창 전환 =====
   영상(60fps) 분석 결과를 바탕으로 한 단일 진행값 방식.
   p=0: 미니 재생창 모양 / p=1: 전체 재생창.
   p 하나로 위쪽 위치·좌우 여백·아래쪽 가장자리·모서리·앨범·글자 교차·배경 투명도를 한꺼번에 계산한다.
   - 위쪽 가장자리: 임계 감쇠 스프링 (영상 fit ω≈18, 약 0.4초)
   - 좌우 여백: 미니 여백(≈21pt)이 p≈0.1~0.95 구간에서 서서히 0으로
   - 아래쪽: p≈0.75에서 화면 하단에 닿음
   - 미니 글자는 p≈0.15~0.65에서 사라지고, 전체 컨트롤은 p≈0.45~0.85에서 나타남
   - 배경: 반투명 블러(35%) → 불투명(p≈0.75) */

const DEVICE_KIND = {
  Computer: '컴퓨터',
  Smartphone: '휴대폰',
  Speaker: '스피커',
  TV: 'TV',
  Tablet: '태블릿',
};

/** Device picker sheet (Aria): choose where Spotify plays. */
export async function openDevices() {
  const box = $('#deviceList');
  $('#deviceModal').classList.add('show');
  box.innerHTML = '<div class="empty">기기를 찾는 중…</div>';
  await webDeviceId(2500);
  await loadDevices();
  const list = state.devices;
  box.innerHTML = list.length
    ? list
        .map(
          (d, i) =>
            `<button class="devrow${d.is_active ? ' on' : ''}" ${d.is_restricted ? 'disabled' : ''} onclick="pickDevice(${i})"><i data-ic="airplay">${IC.airplay}</i><span><b>${esc(d.name)}</b><small>${d.is_active ? '지금 재생 중' : esc(d.name === WEB_DEVICE_NAME ? '이 브라우저' : DEVICE_KIND[d.type] || d.type)}</small></span></button>`,
        )
        .join('')
    : '<div class="empty">켜져 있는 Spotify 기기가 없어요.<br>휴대폰이나 컴퓨터에서 Spotify 앱을 한 번 열어 주세요.</div>';
}

export async function pickDevice(i) {
  const d = state.devices[i];
  if (!d) return;
  unlockAudio();
  try {
    await api('/me/player', 'PUT', { device_ids: [d.id], play: !!state.isPlaying });
    toast(d.name + '에서 재생할게요');
    $('#deviceModal').classList.remove('show');
    setTimeout(refreshPlayback, 800);
  } catch (e) {
    toast(e.message);
  }
}
