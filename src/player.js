import { curMs, loadLyrics, paintWords, syncLyrics } from './now-playing/lyrics.js';
import { artPop, closeNow, openNowPlaying, setMode } from './now-playing/transition.js';
import { go } from './screens.js';
import { api, toast } from './spotify/auth.js';
import { IC, setPlay, tint } from './ui/controls.js';
import { art, artistNames, esc } from './ui/render.js';
import { $ } from './utils/dom.js';
import { state } from './state.js';

export async function saveTrack(id) {
  try {
    await api('/me/tracks?ids=' + id, 'PUT');
    toast('보관함에 추가했어요');
  } catch (e) {
    toast(e.message);
  }
}

export async function toggleSaveCurrent() {
  if (!state.current) return;
  await saveTrack(state.current.id);
}

export async function loadDevices() {
  try {
    let r = await api('/me/player/devices');
    state.devices = r.devices || [];
  } catch (e) {}
}

export async function playTrack(uri) {
  try {
    await loadDevices();
    let d = state.devices.find((x) => x.is_active) || state.devices[0];
    if (!d) {
      window.open('https://open.spotify.com', '_blank');
      toast('Spotify 앱에서 재생 기기를 활성화해 주세요');
      return;
    }
    await api('/me/player/play?device_id=' + encodeURIComponent(d.id), 'PUT', {
      uris: [uri],
    });
    state.isPlaying = true;
    setTimeout(refreshPlayback, 700);
  } catch (e) {
    toast(e.message);
  }
}

export async function playContext(uri, sh) {
  try {
    await loadDevices();
    let d = state.devices.find((x) => x.is_active) || state.devices[0];
    if (!d) {
      toast('Spotify 앱에서 재생 기기를 활성화해 주세요');
      return;
    }
    if (sh) await api('/me/player/shuffle?state=true', 'PUT');
    await api('/me/player/play?device_id=' + encodeURIComponent(d.id), 'PUT', {
      context_uri: uri,
    });
    state.isPlaying = true;
    setTimeout(refreshPlayback, 700);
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
      if (!state.current) {
        $('#miniTitle').textContent = '재생 중이 아님';
        $('.mini .minitext').classList.add('solo');
      }
      return;
    }
    state.current = p.item;
    state.isPlaying = p.is_playing;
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
    if (!state.seekDrag && Date.now() > state.seekHold) {
      let sv = Math.round(((p.progress_ms || 0) / state.current.duration_ms) * 1000),
        sl = $('#seekSl'),
        old = parseFloat(sl.style.getPropertyValue('--p')) || 0;
      $('#seek').value = sv;
      sl.classList.toggle('snap', Math.abs(sv / 10 - old) > 3);
      sl.style.setProperty('--p', sv / 10 + '%');
      $('#elapsed').textContent = fmt(p.progress_ms);
      $('#duration').textContent = fmtRem(p.progress_ms, state.current.duration_ms);
    }
    let k = state.current.id + '|' + state.current.name;
    if (k !== state.lastLyricKey) {
      state.lastLyricKey = k;
      loadLyrics(state.current);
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

function fmtRem(pos, dur) {
  let n = Math.max(0, Math.ceil(((dur || 0) - (pos || 0)) / 1000));
  return '-' + Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

function fmt(ms) {
  let n = Math.floor((ms || 0) / 1000);
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

export async function togglePlayback() {
  try {
    await api(state.isPlaying ? '/me/player/pause' : '/me/player/play', 'PUT');
    state.isPlaying = !state.isPlaying;
    setPlay();
  } catch (e) {
    toast(e.message);
  }
}

export async function nextTrack() {
  try {
    await api('/me/player/next', 'POST');
    setTimeout(refreshPlayback, 700);
  } catch (e) {
    toast(e.message);
  }
}

export async function previousTrack() {
  try {
    await api('/me/player/previous', 'POST');
    setTimeout(refreshPlayback, 700);
  } catch (e) {
    toast(e.message);
  }
}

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
    let p = await api('/me/player');
    await api('/me/player/shuffle?state=' + !p.shuffle_state, 'PUT');
    toast(!p.shuffle_state ? '셔플 켜짐' : '셔플 꺼짐');
    if (state.lastP) state.lastP.shuffle_state = !p.shuffle_state;
    paintPills();
  } catch (e) {
    toast(e.message);
  }
}

export async function cycleRepeat() {
  try {
    let p = await api('/me/player');
    let s = p.repeat_state === 'off' ? 'context' : p.repeat_state === 'context' ? 'track' : 'off';
    await api('/me/player/repeat?state=' + s, 'PUT');
    toast('반복: ' + s);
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
  return `<div class="qrow" onclick="playTrack('${t.uri}')"><img src="${art(t)}" alt="" loading="lazy"><div><b>${esc(t.name)}${t.explicit ? '<em>E</em>' : ''}</b><small>${esc(a)}</small></div><i class="grip">${IC.grip}</i></div>`;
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
