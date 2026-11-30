import { loadLyrics } from './lyrics.js';
import { layoutVars, setTheme } from '../ui/controls.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';
import { isWide } from './layout.js';

const REDUCE = matchMedia('(prefers-reduced-motion:reduce)');

export const NS = {
  opening: false,
  p: 1,
  v: 0,
  s: 1,
  sv: 0,
  target: 1,
  w: 22,
  raf: 0,
  t: 0,
  on: false,
  g: null,
  row: null,
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  lerp = (a, b, t) => a + (b - a) * t;

function nsGeo() {
  const n = $('#nowPlaying'),
    m = $('.mini'),
    ma = $('#miniArt'),
    art = $('#nowArt'),
    vh = n.offsetHeight,
    vw = n.offsetWidth;
  let r = m ? m.getBoundingClientRect() : null,
    a = ma ? ma.getBoundingClientRect() : null,
    real = !!(r && r.width >= 80 && r.height >= 30 && getComputedStyle(m).display !== 'none');
  if (!real) {
    r = {
      left: 21,
      right: vw - 21,
      top: vh - 130,
      bottom: vh - 82,
      width: vw - 42,
      height: 48,
    };
    a = {
      left: r.left + 14,
      top: r.top + 6,
      width: 36,
      height: 36,
    };
  }
  n.style.transform = '';
  art.style.transform = '';
  art.style.borderRadius = '';
  const ar = art.getBoundingClientRect(),
    tr = getComputedStyle(art).transform,
    pt = getComputedStyle(art.parentElement).transform,
    base = tr && tr !== 'none' ? new DOMMatrixReadOnly(tr).a : 1,
    ps = pt && pt !== 'none' ? new DOMMatrixReadOnly(pt).a || 1 : 1,
    mr = real ? parseFloat(getComputedStyle(m).borderTopLeftRadius) || 24 : 24;
  const tb = $('#tabs'),
    ex = tb ? tb.getBoundingClientRect().bottom - r.bottom : 0;
  return {
    vh,
    vw,
    r,
    ext: ex > 6 ? ex : 12,
    m: real ? m : null,
    art,
    base,
    ps,
    rad: Math.min(r.height / 2, mr),
    nr: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nr')) || 62,
    ac: {
      x: a.left + a.width / 2,
      y: a.top + a.height / 2,
    },
    aw0: a.width,
    arc: {
      x: ar.left + ar.width / 2,
      y: ar.top + ar.height / 2,
    },
    aw: ar.width,
    fade: [...n.querySelectorAll('.grab,.nowinfo,.ctls')],
  };
}

function nsRow(g) {
  const m = g.m,
    n = $('#nowPlaying'),
    row = document.createElement('div');
  row.className = 'nowmini';
  row.style.cssText = `left:${g.r.left}px;width:${g.r.width}px;height:${g.r.height}px`;
  if (m) {
    row.innerHTML =
      '<i class="sp"></i>' +
      m.querySelector('.minitext').outerHTML +
      m.querySelector('.minicontrol').outerHTML;
    row.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    row.querySelectorAll('[onclick]').forEach((e) => e.removeAttribute('onclick'));
    if (m.parentElement && m.parentElement.classList.contains('min')) {
      const nx = row.querySelector('[data-ic=next]');
      if (nx) nx.style.display = 'none';
    }
  }
  n.appendChild(row);
  return row;
}

export function nsApply(p, s = p) {
  p = clamp01(p);
  s = clamp01(s);
  const n = $('#nowPlaying'),
    g = NS.g;
  if (!g) return;
  /* p: 시트 위치(끌기), s: 모양 변형(좌우 여백·모서리·앨범·글자). 끌 때는 s=1로 고정되어 창이 그대로 내려간다 */
  const ty = g.r.top * (1 - p),
    qx = clamp01((s - 0.1) / 0.85),
    qb = clamp01(s / 0.75),
    qr = clamp01(s / 0.8),
    kl = lerp(g.r.left, 0, qx),
    kr = lerp(g.vw - g.r.right, 0, qx),
    B =
      lerp(g.r.bottom, g.vh, qb) + (NS.opening ? g.ext * Math.sin(Math.PI * clamp01(s / 0.42)) : 0),
    kb = Math.max(0, ty + g.vh - B),
    ka = NS.opening ? 1 : POP.sharp,
    /* 닫을 때 시트는 미니보다 각진 모서리로 안착 */ rt = lerp(g.rad * ka, g.nr, qr),
    rb = lerp(g.rad * ka, 0, qb),
    vn = ((t) => t * t * (3 - 2 * t))(clamp01((0.24 - p) / 0.22)),
    /* 시트가 미니 크기까지 줄어든 뒤 안쪽으로 오므라들며 사라지는 정도 */
    ct = g.r.height * 0.3 * vn,
    cx2 = g.r.width * 0.06 * vn,
    cb = g.r.height * 0.12 * vn;
  n.style.transform = `translate3d(0,${ty}px,0)`;
  n.style.webkitClipPath =
    n.style.clipPath = `inset(${ct}px ${kr + cx2}px ${kb + cb}px ${kl + cx2}px round ${rt}px ${rt}px ${rb}px ${rb}px)`;
  n.style.setProperty('--bgo', lerp(NS.opening ? 0.7 : 1, 1, clamp01(s / 0.6)));
  const sc = $('#nowScrim');
  if (sc) sc.style.opacity = 0.16 * Math.min(p, s);
  n.style.opacity = Math.min(NS.opening ? clamp01(p / 0.05) : 1, 1 - vn);
  if (g.m && !NS.popped) g.m.style.opacity = NS.opening ? 1 - clamp01(p / 0.06) : 0;
  const fo = clamp01((s - 0.45) / 0.4);
  g.fade.forEach((e) => (e.style.opacity = fo));
  if (NS.row) {
    NS.row.style.transform = NS.opening
      ? 'none'
      : `translate3d(0,${-ty}px,0)`; /* 열 때: 글자가 시트 윗변에 붙어 함께 올라감 / 닫을 때: 미니 위치 고정 */
    NS.row.style.opacity = NS.opening ? 1 - clamp01((s - 0.06) / 0.5) : 0;
  }
  const ea = NS.opening ? s : ((t) => t * t * (2 - t))(clamp01((s - 0.26) / 0.74)),
    /* 닫을 때: 손가락 뗀 순간 바로 줄어들기 시작하고(기울기 1), s≈.26에서 미니 앨범의 크기·위치에 부드럽게 안착(기울기 0). 시트가 오므라들며 사라지기(p<.24) 전에 도착해서 미니 플레이어의 실제 앨범과 겹쳐진다 */ /* 열 때는 재생창과 똑같이(앞서가며 튕겨 보이지 않게), 닫을 때만 부드러운 곡선 */ /* 앨범은 smoothstep으로: 줄어들기 시작/끝이 완만해 자연스럽다 */ k =
      lerp(g.aw0 / g.aw, 1, ea),
    cx = lerp(g.ac.x, g.arc.x, ea),
    cy =
      lerp(g.ac.y, g.arc.y, ea) + (ty - g.r.top * (1 - s)); /* 끌어내린 만큼은 시트와 함께 이동 */
  g.art.style.transform = `translate(${(cx - g.arc.x) / g.ps}px,${(cy + (POP.on ? POP.dy : 0) - (g.arc.y + ty)) / g.ps}px) scale(${g.base * k})`;
  g.art.style.borderRadius = lerp(17, 5.2, ea) + '%';
}

export function nsBegin(opening) {
  const n = $('#nowPlaying');
  if (NS.on) return;
  popEnd();
  NS.popped = false;
  NS.opening = !!opening;
  n.classList.add('moving');
  if (opening) {
    clearTimeout(NS.nb);
    n.classList.add('nobounce');
  }
  if (opening) {
    n.classList.toggle('playing', !!state.isPlaying);
    setMode('');
  }
  NS.g = nsGeo();
  NS.row = nsRow(NS.g);
  NS.on = true;
  NS.p = NS.s = opening ? 0 : 1;
  NS.v = NS.sv = 0;
  nsApply(NS.p);
}

function nsEnd() {
  const n = $('#nowPlaying'),
    g = NS.g;
  cancelAnimationFrame(NS.raf);
  NS.raf = 0;
  NS.on = false;
  NS.g = null;
  n.classList.add('notr');
  {
    const sc = $('#nowScrim');
    if (sc) sc.style.opacity = '';
  }
  ['transform', 'clipPath', 'webkitClipPath', 'opacity', 'borderRadius'].forEach(
    (k) => (n.style[k] = ''),
  );
  n.style.removeProperty('--bgo');
  if (g) {
    g.fade.forEach((e) => (e.style.opacity = ''));
    g.art.style.transform = '';
    g.art.style.borderRadius = '';
    if (g.m && !NS.popped) g.m.style.opacity = '';
  }
  if (NS.row) {
    NS.row.remove();
    NS.row = null;
  }
  n.classList.remove('moving');
  void n.offsetWidth;
  requestAnimationFrame(() => n.classList.remove('notr'));
  clearTimeout(NS.nb);
  NS.nb = setTimeout(() => n.classList.remove('nobounce'), 1000);
}
/* 재생창이 사라질 때: 미니플레이어가 하단 탭 바닥까지 세로로 부드럽게 늘어났다가 원래 크기로 돌아온다 */

const POP = {
  sharp: 0.4,
  rad: 30,
  on: false,
  dy: 0,
  t0: 0,
  raf: 0,
  el: null,
  h: 48,
  b: 0,
  ext: 0,
  up: 0.12,
  hold: 0,
  down: 0.5,
};

const easeIO = (x) => x * x * x * (x * (x * 6 - 15) + 10);

/* smootherstep: 시작·끝 속도와 가속도가 모두 0이라 훨씬 부드럽다 */
function popApply(m, s) {
  const e = POP.el;
  if (!e) return;
  const x = POP.ext * 0.78 * m,
    d = POP.ext * 0.22 * m; /* x+d=ext: 가장 늘어났을 때 아래쪽이 하단 탭 바닥에 닿음 */
  POP.dy = d; /* x: 늘어남, d: 전체가 아래로 끌려 내려가는 정도 */
  e.style.opacity = 1;
  e.style.borderRadius =
    lerp(POP.rad * POP.sharp, POP.rad, easeIO(clamp01((s - 0.15) / 0.26))) + 'px';
  e.style.height = Math.max(POP.h * 0.88, POP.h + x) + 'px';
  e.style.bottom = POP.b - x - d + 'px';
  e.style.paddingBottom = x + 'px'; /* 내용은 위쪽에 고정, 바탕만 늘어남 */
}

function popStep(t) {
  POP.raf = 0;
  const s = (t - POP.t0) / 1000,
    U = POP.up,
    H = POP.hold,
    D = POP.down;
  if (s >= U + H + D) {
    popEnd();
    return;
  }
  let m;
  if (s < U) m = Math.sin(((s / U) * Math.PI) / 2) * 0.35 + easeIO(s / U) * 0.65;
  else if (s < U + H) m = 1;
  else {
    /* 고무처럼: 늘어난 상태에서 놓으면 부족감쇠 스프링으로 되돌아오며 납작해졌다(m<0) 다시 늘어나기를 몇 번 출렁인다 */ const t =
        s - U - H,
      w = 26,
      z = 0.8,
      wd = w * Math.sqrt(1 - z * z);
    m = Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
  }
  popApply(m, s);
  POP.raf = requestAnimationFrame(popStep);
}

function popStart(el) {
  popEnd();
  const tabs = $('#tabs'),
    cs = getComputedStyle(el);
  POP.on = true;
  POP.el = el;
  POP.h = parseFloat(cs.height) || 48;
  POP.rad = parseFloat(cs.borderTopLeftRadius) || 30;
  POP.b = parseFloat(cs.bottom) || 0;
  const ext = tabs
    ? tabs.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom
    : 0; /* 미니 아래쪽 ~ 탭 바닥까지의 거리 */
  POP.ext =
    el.parentElement && el.parentElement.classList.contains('min')
      ? 70 /* 탭이 접혀 미니가 가운데로 들어간 상태: 평소(미니~탭 바닥 70px)와 같은 만큼 늘어남 */
      : ext > 6
        ? ext
        : 12;
  POP.par = el.parentElement; /* 늘어난 부분이 화면 아래로 넘쳐도 화면 크기는 그대로, 그냥 잘림 */
  el.style.transition = 'none';
  el.style.zIndex = '10';
  // Plain glass while it stretches (the liquid-glass filter is rebuilt for every size).
  $('#bottom').classList.add('morph');
  POP.t0 = performance.now();
  popApply(0, 0);
  POP.raf = requestAnimationFrame(popStep);
}

function popEnd() {
  cancelAnimationFrame(POP.raf);
  POP.raf = 0;
  const e = POP.el;
  if (e) {
    e.style.height = '';
    e.style.bottom = '';
    e.style.paddingBottom = '';
    e.style.scale = '';
    e.style.borderRadius = '';
    e.style.opacity = '';
    e.style.zIndex = '';
    void e.offsetHeight;
    e.style.transition = '';
  }
  if (POP.par) {
    POP.par.style.clipPath = '';
    POP.par = null;
  }
  POP.on = false;
  POP.dy = 0;
  POP.el = null;
  $('#bottom')?.classList.remove('morph');
}

const nsSpring = (x, v, T, w, dt) => {
  const d = x - T,
    b = v + w * d,
    e = Math.exp(-w * dt);
  return [(d + b * dt) * e + T, (v - b * w * dt) * e];
};

function nsStep(t) {
  NS.raf = 0;
  const dt = Math.min(0.05, Math.max(0.001, (t - NS.t) / 1000));
  NS.t = t;
  [NS.p, NS.v] = nsSpring(NS.p, NS.v, NS.target, NS.w, dt);
  [NS.s, NS.sv] = nsSpring(NS.s, NS.sv, NS.target, NS.w, dt);
  const done =
    Math.abs(NS.p - NS.target) < 0.002 &&
    Math.abs(NS.v) < 0.03 &&
    Math.abs(NS.s - NS.target) < 0.002 &&
    Math.abs(NS.sv) < 0.03;
  if (done) {
    NS.p = NS.s = NS.target;
    nsApply(NS.p, NS.s);
    nsEnd();
    return;
  }
  if (!NS.opening && NS.target === 0 && !NS.popped && NS.g && NS.g.m) {
    NS.popped = true;
    popStart(NS.g.m);
  }
  nsApply(NS.p, NS.s);
  NS.raf = requestAnimationFrame(nsStep);
}
/* keepS=true: 끌다 놓은 경우 — 모양(s)은 1(전체 재생창)에서 출발해 놓은 순간부터 변형된다 */

export /* keepS=true: 끌다 놓은 경우 — 모양(s)은 1(전체 재생창)에서 출발해 놓은 순간부터 변형된다 */
function nsGo(target, v0 = 0, w = 18, keepS = false) {
  NS.target = target;
  NS.v = v0;
  NS.w = w;
  if (!keepS) {
    NS.s = NS.p;
    NS.sv = v0;
  } else NS.sv = 0;
  NS.t = performance.now();
  cancelAnimationFrame(NS.raf);
  NS.raf = requestAnimationFrame(nsStep);
}

export function openNowPlaying() {
  layoutVars();
  const n = $('#nowPlaying'),
    was = n.classList.contains('show');
  state.artHold = 0;
  clearTimeout(state.idleT);
  n.classList.add('show');
  setTheme(true);
  if (NS.on) {
    popEnd();
    NS.popped = false;
    NS.opening = true;
    nsGo(1, NS.v, 18, true);
  } else if (!was) {
    if (REDUCE.matches) {
      n.classList.toggle('playing', !!state.isPlaying);
      setMode('');
    } else {
      nsBegin(true);
      nsGo(1);
    }
  } else setMode('');
  if (state.current) loadLyrics(state.current);
}

export function closeNow() {
  const n = $('#nowPlaying'),
    was = n.classList.contains('show');
  clearTimeout(state.idleT);
  setTheme(false);
  if (!was) return;
  n.classList.remove('show');
  if (REDUCE.matches && !NS.on) return;
  if (!NS.on) nsBegin(false);
  else NS.opening = false;
  nsGo(0, NS.v, 13, true);
}

/* ===== 곡이 바뀔 때 앨범 아트가 살짝 튕겨 나오는 효과 ===== */

export function artPop() {
  const dir = window.__sd || 0;
  window.__sd = 0;
  if (REDUCE.matches) return;
  const a = $('#nowArt'),
    mi = $('#miniArt');
  if (a && a.animate && $('#nowPlaying').classList.contains('show')) {
    a.animate(
      [
        {
          transform: `translateX(${dir * 38}px) scale(.8)`,
        },
        {
          transform: `translateX(${-dir * 6}px) scale(1.06)`,
          offset: 0.55,
        },
        {
          transform: 'translateX(0px) scale(1)',
        },
      ],
      {
        duration: 640,
        easing: 'cubic-bezier(.22,1,.36,1)',
        composite: 'add',
      },
    );
    a.animate(
      [
        {
          opacity: 0,
        },
        {
          opacity: 1,
        },
      ],
      {
        duration: 170,
        easing: 'ease-out',
      },
    );
  }
  if (mi && mi.animate)
    mi.animate(
      [
        {
          transform: 'scale(.7)',
          opacity: 0,
        },
        {
          transform: 'scale(1.12)',
          opacity: 1,
          offset: 0.55,
        },
        {
          transform: 'scale(1)',
          opacity: 1,
        },
      ],
      {
        duration: 480,
        easing: 'cubic-bezier(.22,1,.36,1)',
      },
    );
}

export function armIdle() {
  const n = $('#nowPlaying');
  clearTimeout(state.idleT);
  n.classList.remove('idle');
  // Wide layout keeps the controls visible next to the lyrics, so it never goes idle.
  if (
    n.classList.contains('lyr') &&
    n.classList.contains('show') &&
    state.nowMode === 'lyrics' &&
    !isWide()
  )
    state.idleT = setTimeout(() => {
      if ($('#nowPlaying .sl.press')) return armIdle();
      n.classList.add('idle');
    }, 3000);
}

export function setMode(m) {
  const n = $('#nowPlaying');
  state.nowMode = m;
  n.classList.toggle('lyr', !!m);
  n.classList.toggle('m-lyrics', m === 'lyrics');
  n.classList.toggle('m-queue', m === 'queue');
  if (m) armIdle();
  else {
    clearTimeout(state.idleT);
    n.classList.remove('idle');
  }
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  /* ===== 곡이 바뀔 때 앨범 아트가 살짝 튕겨 나오는 효과 ===== */
}
