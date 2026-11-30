import { setMode } from './transition.js';
import { api, toast } from '../spotify/auth.js';
import { esc } from '../ui/render.js';
import { $, $$ } from '../utils/dom.js';
import { state } from '../state.js';
import { settings } from '../settings.js';
import { translateLyrics } from '../features/translate.js';
import { isWide } from './layout.js';

export function toggleLyrics() {
  state.nowMode === 'lyrics' ? setMode('') : showLyrics();
}

function showLyrics() {
  setMode('lyrics');
  if (state.current && !state.lyrics.length) loadLyrics(state.current);
  else scrollLyric(state.activeLyric, false);
}

function paintLyrics() {
  const A = state.activeLyric,
    E = Math.max(state.activeEnd, A);
  $$('.lyricline').forEach((el, n) => {
    const d = n < A ? n - A : n > E ? n - E : 0,
      a = Math.abs(d);
    el.style.setProperty(
      '--o',
      a === 0
        ? 1
        : d === 1
          ? 0.5
          : d > 1
            ? Math.max(0.28, 0.42 - (d - 2) * 0.05)
            : a === 1
              ? 0.3
              : 0.2,
    );
    el.style.setProperty(
      '--b',
      (a === 0 ? 0 : d > 0 ? Math.min(7, 0.8 + 1.1 * (d - 1)) : Math.min(8, 2.4 + 1.2 * (a - 1))) +
        'px',
    );
    el.style.setProperty('--s', d === 0 ? 1 : 0.94);
  });
}

function scrollLyric(i, smooth) {
  const sc = $('#lyScroll'),
    el = i >= 0 ? sc.querySelector('.lyricline[data-i="' + i + '"]') : null,
    top = el ? Math.max(0, el.offsetTop - parseFloat(getComputedStyle(sc).paddingTop)) : 0;
  const vis =
      (state.nowMode === 'lyrics' || (isWide() && state.nowMode !== 'queue')) &&
      $('#nowPlaying').classList.contains('show'),
    d = top - sc.scrollTop;
  if (
    !smooth ||
    !vis ||
    Math.abs(d) < 2 ||
    Math.abs(d) > sc.clientHeight * 1.2 ||
    matchMedia('(prefers-reduced-motion:reduce)').matches
  ) {
    sc.scrollTo({
      top,
      behavior: 'auto',
    });
    return;
  }
  const all = sc.querySelectorAll('.lyricline'),
    lo = Math.max(0, i - 4),
    hi = Math.min(all.length - 1, i + 9),
    cur = [];
  for (let n = lo; n <= hi; n++) {
    let y = 0;
    try {
      y = new DOMMatrix(getComputedStyle(all[n]).transform).m42;
    } catch (e) {}
    cur[n] = y;
  }
  sc.scrollTop = top;
  for (let n = lo; n <= hi; n++) {
    const e = all[n];
    e.style.transition = 'none';
    e.style.transform = 'translate3d(0,' + (cur[n] + d) + 'px,0)';
  }
  void sc.offsetHeight;
  for (let n = lo; n <= hi; n++) {
    const e = all[n],
      dl = Math.min(Math.max(0, n - i), 7) * 55;
    e.style.transition =
      'transform .75s cubic-bezier(.22,.9,.25,1) ' +
      dl +
      'ms,opacity .6s ease,filter .6s ease,scale .7s cubic-bezier(.22,.9,.25,1)';
    e.style.transform = '';
  }
}

function parseLRC(text) {
  const om = text.match(/\[offset:\s*([+-]?\d+)\s*\]/i),
    OF = om ? +om[1] : 0;
  let out = [],
    T = (m, s, f) =>
      Math.max(
        0,
        (+m * 60 + +s) * 1000 +
          +String(f || '0')
            .padEnd(3, '0')
            .slice(0, 3) -
          OF,
      );
  for (let line of text.split(/\r?\n/)) {
    let lm = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!lm.length) continue;
    let rest = line.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, '');
    let tags = [...rest.matchAll(/<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>/g)],
      words = null;
    if (tags.length) {
      words = [];
      let lead = rest.slice(0, tags[0].index);
      if (lead.trim())
        words.push({
          t: T(lm[0][1], lm[0][2], lm[0][3]),
          text: lead,
        });
      tags.forEach((g, k) => {
        let end = k + 1 < tags.length ? tags[k + 1].index : rest.length,
          tx = rest.slice(g.index + g[0].length, end);
        if (tx.length)
          words.push({
            t: T(g[1], g[2], g[3]),
            text: tx,
          });
      });
      if (!words.length) words = null;
    }
    let lyric = (words ? words.map((w) => w.text).join('') : rest).replace(/\s+/g, ' ').trim();
    if (!lyric) continue;
    for (let m of lm) {
      let t = T(m[1], m[2], m[3]);
      out.push({
        time: t,
        text: lyric,
        words: words
          ? words.map((w) => ({
              ...w,
            }))
          : null,
        off: words ? t - words[0].t : 0,
      });
    }
  }
  out.sort((a, b) => a.time - b.time);
  out.forEach((l, i) => {
    if (!l.words) return;
    let nx = out[i + 1] ? out[i + 1].time : l.time + 5000,
      cap = Math.min(nx, l.words[l.words.length - 1].t + 4000);
    l.words.forEach((w, k) => {
      w.e = k + 1 < l.words.length ? l.words[k + 1].t : Math.max(cap, w.t + 300);
    });
  });
  return out;
}

function lyricHTML(l) {
  return l.words
    ? l.words.map((w) => `<span class="w">${esc(w.text)}</span>`).join('')
    : esc(l.text);
}

function applyLyrics(parsed, src) {
  state.lyrics = parsed;
  state.activeLyric = -1;
  state.activeEnd = -1;
  state.wordMode = parsed.some((l) => l.words);
  $('#lyricsLines').innerHTML =
    state.lyrics
      .map(
        (l, i) =>
          `<div class="lyricline${l.words ? ' wl' : ''}" data-i="${i}" onclick="jumpLyric(${i})">${lyricHTML(l)}</div>`,
      )
      .join('') +
    (src
      ? `<div class="lyricsrc">가사 출처 · ${esc(src)}${parsed.some((l) => l.words) ? ' · 단어별' : ''}</div><div class="lyoff"${settings.lyricSync ? '' : ' hidden'}><button onclick="nudgeLyric(-100)">늦게 −0.1s</button><b id="lyOffV"></b><button onclick="nudgeLyric(100)">빠르게 +0.1s</button></div>`
      : '');
  paintLyrics();
  paintWords(true);
  $('#lyScroll').scrollTop = 0;
  startWordLoop();
  updOff();
  addTranslation();
}

/* ===== 가사 번역 (Aria) ===== */
const lineText = (l) => (l.words ? l.words.map((w) => w.text).join('') : l.text || '');

/** Put a Korean translation under each foreign line of the current lyrics. */
let translateTok = 0;

async function addTranslation() {
  // Only the newest call may write: two calls for the same song (lyrics shown again,
  // setting toggled) used to both add their translation, so lines showed it twice.
  const tok = ++translateTok;
  const lyrics = state.lyrics;
  const box = $('#lyricsLines');
  box.querySelectorAll('.tr').forEach((n) => n.remove());
  if (!settings.translate || !lyrics.length || !state.current) return;
  const lines = lyrics.map(lineText);
  let result = null;
  try {
    result = await translateLyrics(state.current.id + ':' + lines.length, lines);
  } catch {
    return;
  }
  // The song may have changed while translating.
  if (!result || tok !== translateTok || state.lyrics !== lyrics || !settings.translate) return;
  box.querySelectorAll('.tr').forEach((n) => n.remove());
  box.querySelectorAll('.lyricline').forEach((el) => {
    // One line of translation per lyric line (a translation can contain a line break).
    const t = String(result[+el.dataset.i] || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) return;
    const span = document.createElement('span');
    span.className = 'tr';
    span.textContent = t;
    el.append(span);
  });
  scrollLyric(state.activeLyric, false);
}

/** Called when the 가사 번역 setting changes. */
export function refreshLyricsTranslation() {
  addTranslation();
}

const LEAD = 150;

function lyShift() {
  return LEAD + (state.trkOff[state.current?.id] || 0);
}

export function curMs() {
  return state.posRef.ms + (state.isPlaying ? performance.now() - state.posRef.at : 0) + lyShift();
}

function updOff() {
  const v = $('#lyOffV');
  if (v) {
    const o = state.trkOff[state.current?.id] || 0;
    v.textContent = o ? (o > 0 ? '+' : '') + (o / 1000).toFixed(1) + '초' : '기본';
  }
}

export function nudgeLyric(d) {
  if (!state.current) return;
  state.trkOff[state.current.id] = (state.trkOff[state.current.id] || 0) + d;
  try {
    localStorage.setItem('lyTrkOff', JSON.stringify(state.trkOff));
  } catch (e) {}
  state.activeLyric = -2;
  syncLyrics(curMs());
  paintWords(true);
  updOff();
}

export function paintWords(all) {
  if (!state.wordMode) return;
  const ms = curMs();
  $$('.lyricline.wl').forEach((el) => {
    const i = +el.dataset.i,
      l = state.lyrics[i];
    if (!all && Math.abs(i - state.activeLyric) > 1) return;
    [...el.children].forEach((sp, k) => {
      const w = l.words[k];
      let f = ms <= w.t ? 0 : ms >= w.e ? 1 : (ms - w.t) / (w.e - w.t);
      // Only the word being sung changes; rewriting the others every frame made the
      // browser recheck the styles of the whole line each time.
      const kv = (f * 110).toFixed(1);
      if (sp._k !== kv) {
        sp._k = kv;
        sp.style.setProperty('--k', kv);
      }
    });
  });
}

function wordTick() {
  state.wordRaf = 0;
  clearTimeout(state.wordT);
  if (!state.lyrics.length) return;
  syncLyrics(curMs());
  const n = $('#nowPlaying');
  const seen = n.classList.contains('show') && (n.classList.contains('m-lyrics') || isWide());
  if (seen) paintWords(false);
  // Every frame only while the lyrics are on screen; otherwise 4 times a second is enough
  // to keep the current line right, and leaves the page's own animations the whole frame.
  if (seen && !document.hidden) state.wordRaf = requestAnimationFrame(wordTick);
  else state.wordT = setTimeout(startWordLoop, 250);
}

function startWordLoop() {
  clearTimeout(state.wordT);
  if (state.lyrics.length && !state.wordRaf) state.wordRaf = requestAnimationFrame(wordTick);
}

const lyricCache = {};

const lnorm = (x) =>
  (x || '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]|feat\.?.*$/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const LRC_PROXIES = [
  (u) => u,
  (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
  (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
];

async function webText(u, ms = 7000) {
  for (const mk of LRC_PROXIES) {
    const ctl = new AbortController(),
      tm = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(mk(u), {
        signal: ctl.signal,
      });
      if (r.ok) {
        const t = await r.text();
        if (t && t.length > 200) return t;
      }
    } catch (e) {
    } finally {
      clearTimeout(tm);
    }
  }
  return '';
}

function extractLRC(doc) {
  doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  const re = /^\s*\[\d{1,2}:\d{2}[.:]\d{1,3}\]/;
  let best = '',
    n = 0;
  for (const el of doc.querySelectorAll('div,pre,textarea,section,article,p,td')) {
    const tx = el.textContent;
    if (!tx) continue;
    const c = tx.split(/\r?\n/).filter((l) => re.test(l)).length;
    if (c > n || (c === n && c > 0 && tx.length < best.length)) {
      n = c;
      best = tx;
    }
  }
  return n >= 3 ? best.trim() : '';
}

async function scrapeSite(base, searchPaths, t) {
  const artist = t.artists?.[0]?.name || '',
    a = lnorm(artist),
    ti = lnorm(t.name),
    q = encodeURIComponent((artist + ' ' + t.name).trim());
  for (const sp of searchPaths) {
    const html = await webText(base + sp.replace('{q}', q));
    if (!html) continue;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const host = new URL(base).host;
    let best = null,
      bs = 0;
    for (const el of doc.querySelectorAll('a[href]')) {
      let h;
      try {
        h = new URL(el.getAttribute('href'), base);
      } catch (e) {
        continue;
      }
      if (h.host !== host || /\/search|[?&]s=/.test(h.href)) continue;
      const x = lnorm(el.textContent + ' ' + decodeURIComponent(h.pathname));
      let sc = 0;
      if (ti && x.includes(ti)) sc += 3;
      if (a && x.includes(a)) sc += 2;
      if (sc > bs) {
        bs = sc;
        best = h.href;
      }
    }
    if (!best || bs < 3) continue;
    const ph = await webText(best);
    if (!ph) continue;
    const lrc = extractLRC(new DOMParser().parseFromString(ph, 'text/html'));
    if (lrc)
      return [
        {
          src: new URL(base).host,
          raw: lrc,
        },
      ];
  }
  return [];
}

async function srcLrclib(t) {
  const clean = (s) =>
      String(s || '')
        .replace(
          /\s*[\(\[][^\)\]]*(feat|ft\.|with|remaster|live|ver|version|inst|edit|mix)[^\)\]]*[\)\]]/gi,
          '',
        )
        .replace(/\s+-\s+(remaster|live|\d{4}|single|radio|mono|stereo).*$/i, '')
        .trim(),
    dur = Math.round((t.duration_ms || 0) / 1000),
    H = {
      'Lrclib-Client': 'OrangeMusic/1.0',
    },
    out = [],
    seen = new Set(),
    names = (t.artists || []).map((a) => a.name),
    artist = names[0] || '',
    album = t.album?.name || '',
    fit = (x, tol) =>
      x?.syncedLyrics &&
      x.syncedLyrics.includes('[') &&
      (!dur || !x.duration || Math.abs(x.duration - dur) <= tol),
    byDur = (x, y) => Math.abs((x.duration || 0) - dur) - Math.abs((y.duration || 0) - dur),
    add = (x) => {
      if (x && !seen.has(x.id)) {
        seen.add(x.id);
        out.push({
          src: 'lrclib.net',
          raw: x.syncedLyrics,
          gap: Math.abs((x.duration || dur) - dur),
        });
      }
    },
    J = async (u) => {
      try {
        const r = await fetch(u, {
          headers: H,
        });
        return r.ok ? await r.json() : null;
      } catch (e) {
        return null;
      }
    },
    titles = [...new Set([t.name, clean(t.name)])].filter(Boolean);
  for (const ti of titles) {
    const d = await J(
      'https://lrclib.net/api/get?' +
        new URLSearchParams({
          artist_name: artist,
          track_name: ti,
          album_name: album,
          duration: String(dur),
        }),
    );
    if (fit(d, 3)) {
      add(d);
      break;
    }
  }
  if (!out.length)
    for (const ti of titles) {
      const c = (
        (await J(
          'https://lrclib.net/api/search?' +
            new URLSearchParams({
              track_name: ti,
              artist_name: artist,
            }),
        )) || []
      )
        .filter((x) => fit(x, 3))
        .sort(byDur);
      if (c[0]) {
        add(c[0]);
        break;
      }
    }
  if (!out.length)
    for (const ti of titles) {
      const c = (
        (await J(
          'https://lrclib.net/api/search?' +
            new URLSearchParams({
              track_name: ti,
            }),
        )) || []
      )
        .filter((x) => dur && x.duration && fit(x, 2))
        .sort(byDur);
      if (c[0]) {
        add(c[0]);
        break;
      }
    }
  return out;
}

const LRC_SOURCES = [
  srcLrclib,
  (t) => scrapeSite('https://www.lrcsong.com', ['/search?q={q}', '/?s={q}'], t),
  (t) => scrapeSite('https://www.lyricsify.com', ['/search?q={q}'], t),
];

function scoreLyric(p, dur, gap) {
  if (p.length < 5) return -1;
  let sc = Math.min(p.length, 80) / 8;
  if (p.some((l) => l.words)) sc += 100;
  const last = p[p.length - 1].time / 1000,
    first = p[0].time / 1000;
  if (dur) {
    if (last > dur + 3) sc -= 40;
    else if (last > dur * 0.6) sc += 10;
    if (first > dur * 0.5) sc -= 30;
    if (last < dur * 0.35) sc -= 20;
  }
  if (gap != null) sc -= Math.min(gap, 10) * 4;
  return sc;
}

export async function loadLyrics(track) {
  const tok = ++state.lyricTok;
  state.lyrics = [];
  state.activeLyric = -1;
  state.wordMode = false;
  const hit = lyricCache[track.id];
  if (hit) {
    applyLyrics(hit.parsed, hit.src);
    syncLyrics(curMs());
    return;
  }
  $('#lyricsLines').innerHTML = '<div class="lyricnone">싱크 가사(LRC)를 찾는 중…</div>';
  const dur = Math.round((track.duration_ms || 0) / 1000);
  let bestSc = -1,
    pending = LRC_SOURCES.length;
  const done = () => {
    if (tok === state.lyricTok && --pending === 0 && bestSc < 0) {
      state.lyrics = [];
      $('#lyricsLines').innerHTML =
        '<div class="lyricnone">이 곡의 싱크 LRC 가사를 찾을 수 없습니다.<br><small>일반 텍스트 가사로 대체하지 않습니다.</small></div>';
    }
  };
  LRC_SOURCES.forEach((f) =>
    f(track)
      .then((cs) => {
        if (tok !== state.lyricTok) return;
        for (const c of cs) {
          const p = parseLRC(c.raw),
            sc = scoreLyric(p, dur, c.gap);
          if (sc > bestSc + (bestSc >= 0 ? 5 : 0)) {
            bestSc = sc;
            lyricCache[track.id] = {
              parsed: p,
              src: c.src,
            };
            applyLyrics(p, c.src);
            syncLyrics(curMs());
          }
        }
      })
      .catch(() => {})
      .finally(done),
  );
}

export function syncLyrics(ms) {
  if (!state.lyrics.length) return;
  let lo = 0,
    hi = state.lyrics.length - 1,
    j = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (state.lyrics[m].time <= ms) {
      j = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  let i = j;
  while (i > 0 && state.lyrics[i - 1].time === state.lyrics[i].time) i--;
  if (i === state.activeLyric && j === state.activeEnd) return;
  state.activeLyric = i;
  state.activeEnd = j;
  paintLyrics();
  if (Date.now() > state.userScroll) scrollLyric(i, true);
}

export async function jumpLyric(i) {
  if (!state.lyrics[i]) return;
  try {
    state.posRef = {
      ms: state.lyrics[i].time,
      at: performance.now(),
    };
    await api('/me/player/seek?position_ms=' + state.lyrics[i].time, 'PUT');
  } catch (e) {
    toast(e.message);
  }
}
