import { openNowPlaying } from '../now-playing/transition.js';
import { nextTrack, previousTrack, refreshPlayback, startPlaybackSync } from '../player.js';
import { go, pageBack } from '../screens.js';
import { callback, checkBackupExpiry, refreshToken, toast } from '../spotify/auth.js';
import { atBot, backLib, showBrowse } from './controls.js';
import { init } from './render.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';

let tabPill;
const scrollFade = CSS.supports?.('animation-timeline: scroll()');

function clrTch() {
  document.querySelectorAll('.tch').forEach((el) => el.classList.remove('tch'));
}

/** How long the tab bar takes to grow/shrink (CSS: 0.32–0.4 s), plus a little. */
const MORPH_MS = 480;

/**
 * When the tab bar shrinks or grows (scrolling), tell the helpers that follow it
 * ('om:barmorph') and mark it `.morph` meanwhile. While it moves, the glass uses a plain
 * blur instead of the liquid-glass filter (styles/main.css): that filter is rebuilt for
 * every new size and alone made the movement miss frames on 120 Hz screens.
 */
function watchBarMorph() {
  const bottom = $('#bottom');
  let wasMin = bottom.classList.contains('min'),
    timer = 0;
  new MutationObserver(() => {
    const min = bottom.classList.contains('min');
    if (min === wasMin) return;
    wasMin = min;
    bottom.classList.add('morph');
    clearTimeout(timer);
    timer = setTimeout(() => bottom.classList.remove('morph'), MORPH_MS);
    window.dispatchEvent(new Event('om:barmorph'));
  }).observe(bottom, { attributes: true, attributeFilter: ['class'] });
}

/** Runs once at startup, in the same order as the original script. */
export function setup() {
  watchBarMorph();
  addEventListener(
    'scroll',
    () => {
      let y = scrollY,
        d = y - state.lastY;
      let tf = Math.max(0, Math.min(1, 1 - y / 70));
      // The title fade runs in CSS (scroll-driven animation) where supported. Older browsers
      // get --tf, written only when it changes (it is inherited by the whole page).
      if (!scrollFade && tf !== state.lastTf) {
        state.lastTf = tf;
        document.documentElement.style.setProperty('--tf', tf);
      }
      if (tf < 0.05 !== state.tf0) {
        state.tf0 = tf < 0.05;
        document.documentElement.classList.toggle('tf0', state.tf0);
      }
      let atBottom = y > 80 && innerHeight + y >= document.documentElement.scrollHeight - 24;
      if (atBottom) {
        if (!state.bFlip) $('#bottom').classList.add('min');
        state.lastY = y;
        return;
      }
      state.bFlip = false;
      if (Math.abs(d) > 8) {
        $('#bottom').classList.toggle('min', d > 0 && y > 80);
        state.lastY = y;
      } else if (y <= 80) $('#bottom').classList.remove('min');
    },
    {
      passive: true,
    },
  );
  $('#tabs').addEventListener(
    'click',
    (e) => {
      if ($('#bottom').classList.contains('min')) {
        e.stopPropagation();
        $('#bottom').classList.remove('min');
        if (atBot()) state.bFlip = true;
      }
    },
    true,
  );
  // Playback state: adaptive polling (player.js), not every second.
  startPlaybackSync();
  (async () => {
    if (location.protocol === 'file:')
      toast('Spotify 로그인은 HTTPS 또는 localhost에서 실행해야 합니다.');
    await callback();
    // Backup Client ID: back to the main one after its 12 hours. Checked before anything
    // loads (so nothing runs with the old key), then every minute.
    checkBackupExpiry(true);
    setInterval(() => checkBackupExpiry(), 60_000);
    if (state.token && Date.now() > state.expires - 30000) await refreshToken();
    if (state.token && Date.now() < state.expires) await init();
    else if (state.token) {
      state.token = '';
      localStorage.removeItem('om_token');
    }
    if (!state.token) $('#miniTitle').textContent = '재생 중이 아님';
    document.body.classList.remove('boot');
  })();
  tabPill = (() => {
    const t = $('#tabs'),
      i = document.createElement('i');
    i.className = 'tabpill';
    i.setAttribute('aria-hidden', 'true');
    t.prepend(i);
    return i;
  })();
  (() => {
    const lum = new Map(),
      targets = [$('#tabs'), $('.searchbtn')].filter(Boolean).map((el) => {
        const o = document.createElement('div');
        o.className = 'tabdark';
        o.setAttribute('aria-hidden', 'true');
        [...el.children].forEach((c) => o.appendChild(c.cloneNode(true)));
        el.appendChild(o);
        return {
          el,
          o,
        };
      });
    {
      const mn = $('.mini');
      if (mn)
        targets.push({
          el: mn,
          o: null,
        });
    }
    let raf = 0;
    const sched = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    function probe(src) {
      if (lum.has(src)) return;
      lum.set(src, null);
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 8;
          const x = c.getContext('2d', {
            willReadFrequently: true,
          });
          x.drawImage(im, 0, 0, 8, 8);
          const d = x.getImageData(0, 0, 8, 8).data;
          let t = 0;
          for (let i = 0; i < d.length; i += 4)
            t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          lum.set(src, t / (d.length / 4) / 255);
          sched();
        } catch (e) {}
      };
      im.src = src;
    }
    /* 어두운 이미지와 겹친 면적(합집합)이 요소 전체 면적에서 차지하는 비율 0~1 */
    function ratio(rs, A) {
      if (!rs.length || !(A > 0)) return 0;
      const xs = [...new Set(rs.flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b),
        ys = [...new Set(rs.flatMap((r) => [r[1], r[3]]))].sort((a, b) => a - b);
      let s = 0;
      for (let j = 0; j < ys.length - 1; j++) {
        const cy = (ys[j] + ys[j + 1]) / 2;
        for (let i = 0; i < xs.length - 1; i++) {
          const cx = (xs[i] + xs[i + 1]) / 2;
          if (rs.some((r) => r[0] <= cx && cx <= r[2] && r[1] <= cy && cy <= r[3]))
            s += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
        }
      }
      return Math.min(1, s / A);
    }
    // Writes only when the value changed, so a scroll frame normally writes nothing.
    function paint(t, f) {
      const v = f > 0.004 ? Math.round(f * 100) / 100 : 0;
      if (t.f === v) return;
      t.f = v;
      if (t.o) {
        if (!t.ready) {
          t.ready = true;
          t.o.style.clipPath = 'none';
          t.o.style.webkitClipPath = 'none';
        }
        t.o.style.opacity = v;
        t.o.style.visibility = v ? 'visible' : 'hidden';
      } else {
        t.el.style.setProperty('--dk', v);
        t.el.classList.toggle('dk', v > 0);
      }
    }
    function update() {
      raf = 0;
      if (document.documentElement.classList.contains('dark')) {
        targets.forEach((t) => paint(t, 0));
        return;
      }
      // All measuring first, then all writing: mixing them makes the browser lay out
      // the page again for every element (that was the stutter while scrolling).
      const boxes = targets.map((t) => t.el.getBoundingClientRect());
      const top = Math.min(...boxes.map((b) => b.top));
      const rects = [];
      document.querySelectorAll('main .screen.active img').forEach((im) => {
        const src = im.currentSrc || im.src;
        if (!src) return;
        const r = im.getBoundingClientRect();
        if (r.bottom < top || r.top > innerHeight || r.width <= 2 || r.height <= 2) return;
        probe(src);
        const L = lum.get(src);
        if (L != null && L < 0.38) rects.push(r);
      });
      const fs = boxes.map((b) => {
        const rs = [];
        rects.forEach((r) => {
          const l = Math.max(r.left, b.left),
            rt = Math.min(r.right, b.right),
            tp = Math.max(r.top, b.top),
            bt = Math.min(r.bottom, b.bottom);
          if (rt - l > 0.5 && bt - tp > 0.5)
            rs.push([l - b.left, tp - b.top, rt - b.left, bt - b.top]);
        });
        return ratio(rs, b.width * b.height);
      });
      targets.forEach((t, i) => paint(t, fs[i]));
    }
    let until = 0,
      looping = false;
    const tick = () => {
      update();
      if (performance.now() < until) requestAnimationFrame(tick);
      else looping = false;
    };
    addEventListener('scroll', sched, {
      passive: true,
    });
    addEventListener('resize', sched);
    addEventListener('load', sched, true);
    setInterval(sched, 400);
    addEventListener('om:barmorph', () => {
      clrTch();
      until = performance.now() + MORPH_MS;
      if (!looping) {
        looping = true;
        requestAnimationFrame(tick);
      }
    });
    sched();
  })();
  (() => {
    const tabs = $('#tabs'),
      bottom = $('#bottom'),
      btns = () => [...tabs.querySelectorAll(':scope>button')];
    const hi = document.createElement('div'),
      row = document.createElement('div');
    hi.className = 'tabhi';
    hi.setAttribute('aria-hidden', 'true');
    row.className = 'tabhirow';
    btns().forEach((b) => row.appendChild(b.cloneNode(true)));
    hi.appendChild(row);
    tabs.appendChild(hi);
    let dragging = false,
      cl = null,
      cw = null,
      ctw = null,
      st = null,
      suppress = false;
    // Writes only what changed: the slide itself is a CSS transition on transform.
    function setPill(l, w, anim) {
      const tw = tabs.clientWidth;
      tabs.style.setProperty('--ppd', anim ? '.38s' : '0s');
      if (cl !== l) tabs.style.setProperty('--pl', l + 'px');
      if (cw !== w) tabs.style.setProperty('--pw', w + 'px');
      if (ctw !== tw) tabs.style.setProperty('--tw', tw + 'px');
      cl = l;
      cw = w;
      ctw = tw;
    }
    function place(anim) {
      if (dragging) return;
      const a = btns().find((b) => b.classList.contains('active')) || btns()[0];
      if (!a || !a.offsetWidth) return;
      const l = a.offsetLeft,
        w = a.offsetWidth;
      if (cl === l && cw === w && ctw === tabs.clientWidth) return;
      setPill(l, w, anim && cl !== null);
    }
    place(false);
    new MutationObserver(() => place(true)).observe(tabs, {
      attributes: true,
      attributeFilter: ['class'],
      subtree: true,
    });
    let until = 0,
      looping = false;
    const tick = () => {
      place(false);
      if (performance.now() < until) requestAnimationFrame(tick);
      else looping = false;
    };
    addEventListener('om:barmorph', () => {
      until = performance.now() + MORPH_MS;
      if (!looping) {
        looping = true;
        requestAnimationFrame(tick);
      }
    });
    addEventListener('resize', () => place(false));
    setInterval(() => place(false), 500);
    tabs.addEventListener(
      'pointerdown',
      (e) => {
        if (bottom.classList.contains('min') || (e.pointerType === 'mouse' && e.button !== 0))
          return;
        st = {
          id: e.pointerId,
          x: e.clientX,
          l: cl ?? 0,
          moved: false,
        };
        tabs.classList.add('press');
        const nb = btns().reduce((m, b) => {
          const r = b.getBoundingClientRect(),
            q = m.getBoundingClientRect();
          return Math.abs(e.clientX - (r.left + r.width / 2)) <
            Math.abs(e.clientX - (q.left + q.width / 2))
            ? b
            : m;
        });
        if (nb && nb.offsetWidth) {
          st.near = nb;
          st.l = nb.offsetLeft;
          setPill(nb.offsetLeft, nb.offsetWidth, true);
        }
      },
      {
        passive: true,
      },
    );
    tabs.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.x;
      if (!st.moved) {
        if (Math.abs(dx) < 6) return;
        st.moved = true;
        dragging = true;
        clrTch();
        try {
          tabs.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
      const bs = btns(),
        w = cw || tabPill.offsetWidth,
        lo = bs[0].offsetLeft,
        hi2 = bs[bs.length - 1].offsetLeft + bs[bs.length - 1].offsetWidth - w;
      const raw = st.l + dx,
        L = 12,
        rub = (x) => L * (1 - Math.exp(-x / (L * 1.6)));
      let pos = raw,
        edge = 0;
      if (raw < lo) {
        pos = lo - rub(lo - raw);
        edge = -1;
      } else if (raw > hi2) {
        pos = hi2 + rub(raw - hi2);
        edge = 1;
      }
      if (edge && st.edge !== edge) {
        try {
          navigator.vibrate && navigator.vibrate(6);
        } catch (_) {}
      }
      st.edge = edge;
      setPill(pos, w, false);
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      const moved = st.moved,
        near = st.near;
      st = null;
      tabs.classList.remove('press');
      if (!moved) {
        if (e.type === 'pointerup' && near) {
          suppress = true;
          setTimeout(() => (suppress = false), 120);
          if (near.dataset.screen) go(near.dataset.screen);
        } else place(true);
        return;
      }
      dragging = false;
      suppress = true;
      setTimeout(() => (suppress = false), 60);
      const c = (cl || 0) + (cw || 0) / 2,
        t = btns().reduce((m, b) =>
          Math.abs(b.offsetLeft + b.offsetWidth / 2 - c) <
          Math.abs(m.offsetLeft + m.offsetWidth / 2 - c)
            ? b
            : m,
        );
      setPill(t.offsetLeft, t.offsetWidth, true);
      if (!t.classList.contains('active') && t.dataset.screen) go(t.dataset.screen);
    };
    tabs.addEventListener('pointerup', end);
    tabs.addEventListener('pointercancel', end);
    tabs.addEventListener(
      'click',
      (e) => {
        if (suppress) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true,
    );
  })();
  (() => {
    const SW = 64;
    function makeSwipe(root, pick, getTargets, opt = {}) {
      const L = opt.limit || 30,
        SP = opt.spring || '.22,1,.36,1';
      let st = null,
        busy = false,
        sup = false;
      const T = () => getTargets().filter(Boolean);
      /* 손가락을 따라가되 L(pt)에 점점 수렴하는 고무줄 한계 */
      const rub = (x) => Math.sign(x) * L * (1 - Math.exp(-Math.abs(x) / (L * 1.4)));
      const set = (dx, anim, op, spring) => {
        T().forEach((el) => {
          el.style.transition = anim
            ? spring
              ? `translate .56s cubic-bezier(${SP}),opacity .2s ease`
              : 'translate .24s cubic-bezier(.22,1,.36,1),opacity .24s ease'
            : 'none';
          el.style.translate = dx + 'px 0';
          el.style.opacity = op == null ? 1 : op;
        });
      };
      const clear = () =>
        T().forEach((el) => {
          el.style.transition = '';
          el.style.translate = '';
          el.style.opacity = '';
        });
      root.addEventListener(
        'pointerdown',
        (e) => {
          if (busy || st || (e.pointerType === 'mouse' && e.button !== 0) || !pick(e)) return;
          st = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            t: performance.now(),
            dx: 0,
            lx: e.clientX,
            lt: performance.now(),
            v: 0,
            lock: false,
          };
        },
        {
          passive: true,
        },
      );
      root.addEventListener('pointermove', (e) => {
        if (!st || e.pointerId !== st.id) return;
        const dx = e.clientX - st.x,
          dy = e.clientY - st.y;
        if (!st.lock) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          if (Math.abs(dy) > Math.abs(dx) * 0.9) {
            st = null;
            return;
          }
          st.lock = true;
          window.__hs = 1;
          clrTch();
          try {
            root.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
        const now = performance.now();
        if (now > st.lt) {
          st.v = (e.clientX - st.lx) / (now - st.lt);
          st.lx = e.clientX;
          st.lt = now;
        }
        st.dx = dx;
        set(rub(state.current ? dx * 0.8 : dx * 0.3), false, 1);
      });
      const end = (e, cancel) => {
        if (!st || e.pointerId !== st.id) return;
        const s = st;
        st = null;
        setTimeout(() => {
          window.__hs = 0;
        }, 0);
        if (!s.lock) return;
        sup = true;
        setTimeout(() => (sup = false), 80);
        const dx = cancel ? 0 : s.dx,
          go =
            !cancel &&
            state.current &&
            (Math.abs(dx) > SW || (Math.abs(s.v) > 0.5 && Math.abs(dx) > 20)),
          prev = dx > 0;
        if (!go) {
          set(0, true, 1, true);
          setTimeout(clear, 600);
          return;
        }
        const restart = prev && (state.lastP?.progress_ms || 0) > 3000;
        if (restart) {
          set(0, true, 1, true);
          setTimeout(clear, 600);
          previousTrack();
          return;
        }
        busy = true;
        const id0 = state.current.id;
        window.__sd = prev ? -1 : 1;
        set(prev ? L * 2 : -L * 2, true, 0);
        prev ? previousTrack() : nextTrack();
        setTimeout(refreshPlayback, 300);
        setTimeout(() => {
          set(prev ? -L * 2 : L * 2, false, 0);
          let n = 0;
          const iv = setInterval(() => {
            if (state.current?.id !== id0 || ++n > 25) {
              clearInterval(iv);
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  set(0, true, 1, true);
                  setTimeout(() => {
                    clear();
                    busy = false;
                  }, 600);
                }),
              );
            }
          }, 80);
        }, 220);
      };
      root.addEventListener('pointerup', (e) => end(e, false));
      root.addEventListener('pointercancel', (e) => end(e, true));
      root.addEventListener(
        'click',
        (e) => {
          if (sup) {
            e.stopPropagation();
            e.preventDefault();
          }
        },
        true,
      );
    }
    const mini = $('.mini'),
      now = $('#nowPlaying');
    /* 영상 측정값: 미니 재생창 글자 이동 한계 ≈ 30pt, 재생창 ≈ 46pt (앨범은 고정, 글자만 이동) */
    if (mini)
      makeSwipe(
        mini,
        (e) => !!e.target.closest('.minitext'),
        () => [mini.querySelector('.minitext')],
        {
          limit: 30,
          spring: '.22,1,.36,1',
        },
      );
    /* 미니플레이어를 누른 채 영역 밖으로 벗어나 떼도 재생창이 열린다 (좌우로 넘기는 스와이프는 제외) */
    if (mini) {
      let md = null;
      mini.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.minicontrol') || (e.pointerType === 'mouse' && e.button !== 0))
          return;
        md = {
          id: e.pointerId,
        };
      });
      addEventListener(
        'pointermove',
        (e) => {
          if (!md || md.fired || e.pointerId !== md.id || window.__hs) return;
          const r = mini.getBoundingClientRect();
          if (e.clientY < r.top) {
            md.fired = true;
            clrTch();
            window.__mo = performance.now();
            openNowPlaying();
          }
        },
        {
          passive: true,
        },
      );
      addEventListener('pointerup', (e) => {
        if (!md || e.pointerId !== md.id) return;
        const f = md.fired;
        md = null;
        if (f) {
          window.__mo = performance.now();
          return;
        }
        if (window.__hs) return;
        window.__mo = performance.now();
        openNowPlaying();
      });
      addEventListener('pointercancel', (e) => {
        if (md && e.pointerId === md.id) md = null;
      });
      mini.addEventListener(
        'click',
        (e) => {
          if (performance.now() - (window.__mo || -1e4) < 500) {
            e.stopImmediatePropagation();
            e.preventDefault();
          }
        },
        true,
      );
    }
    /* 터치하는 동안 하단 탭·미니플레이어·검색 버튼의 불투명도를 살짝 높인다 */
    addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target.closest && e.target.closest('.mini,.tabs,.searchbtn');
        if (t && !(e.pointerType === 'mouse' && e.button !== 0)) t.classList.add('tch');
      },
      true,
    );
    const untch = () =>
      document.querySelectorAll('.tch').forEach((el) => el.classList.remove('tch'));
    addEventListener('pointerup', untch, true);
    addEventListener('pointercancel', untch, true);
    addEventListener('blur', untch);
    if (now)
      makeSwipe(
        now,
        (e) => {
          if (!e.target.closest('.nowscroll')) return false;
          if (e.target.closest('.sl,button,input,#queueView,.grab')) return false;
          const sk = $('#seekSl');
          return !sk || e.clientY < sk.getBoundingClientRect().top;
        },
        () => [now.querySelector('.nowtext')],
        {
          limit: 46,
          spring: '.22,1,.36,1',
        },
      );
  })();

  /* ===== 왼쪽 가장자리에서 오른쪽으로 밀어 이전 페이지로 (재생 화면 제외) ===== */
  /* ===== 왼쪽 가장자리에서 오른쪽으로 밀어 이전 페이지로 (재생 화면 제외) ===== */
  (() => {
    const EDGE = 24,
      DONE = 0.32,
      gate = () => {
        const n = $('#nowPlaying');
        if (n && n.classList.contains('show')) return false;
        if (document.querySelector('.modal.show')) return false;
        return true;
      };
    function canBack() {
      if (state.activeScreen === 'detail') return true;
      if (state.activeScreen === 'library' && !$('#libBack').hidden) return true;
      if (state.activeScreen === 'search' && ($('#searchInput').value || '').trim()) return true;
      return false;
    }
    function doBack() {
      if (state.activeScreen === 'detail') pageBack();
      else if (state.activeScreen === 'library') backLib();
      else if (state.activeScreen === 'search') {
        const i = $('#searchInput');
        i.value = '';
        i.blur();
        showBrowse();
      }
    }
    let st = null;
    addEventListener(
      'touchstart',
      (e) => {
        st = null;
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        if (t.clientX > EDGE || !gate() || !canBack()) return;
        if (e.target.closest && e.target.closest('.tabs,.mini,.searchbtn,input')) return;
        st = {
          x: t.clientX,
          y: t.clientY,
          t: performance.now(),
          on: false,
          el: document.querySelector('.screen.active'),
          dx: 0,
        };
      },
      {
        passive: true,
      },
    );
    addEventListener(
      'touchmove',
      (e) => {
        if (!st || !st.el) return;
        const t = e.touches[0],
          dx = t.clientX - st.x,
          dy = t.clientY - st.y;
        if (!st.on) {
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
            st = null;
            return;
          }
          if (dx > 8 && dx > Math.abs(dy)) {
            st.on = true;
            st.el.style.transition = 'none';
            st.el.style.willChange = 'transform';
          } else return;
        }
        e.preventDefault();
        st.dx = Math.max(0, dx);
        st.el.style.transform = 'translate3d(' + st.dx + 'px,0,0)';
        st.el.style.opacity = String(1 - Math.min(0.35, (st.dx / innerWidth) * 0.5));
      },
      {
        passive: false,
      },
    );
    function fin(e) {
      if (!st) return;
      const s = st;
      st = null;
      if (!s.on || !s.el) return;
      const v = s.dx / Math.max(1, performance.now() - s.t),
        ok = s.dx > innerWidth * DONE || (v > 0.5 && s.dx > 40),
        el = s.el;
      el.style.transition = 'transform .22s cubic-bezier(.22,1,.36,1),opacity .22s ease';
      if (ok) {
        el.style.transform = 'translate3d(' + innerWidth + 'px,0,0)';
        el.style.opacity = '0';
        setTimeout(() => {
          el.style.transition = 'none';
          el.style.transform = '';
          el.style.opacity = '';
          el.style.willChange = '';
          doBack();
          const a = document.querySelector('.screen.active');
          if (a && a !== el) {
            a.style.transition = 'none';
            a.style.opacity = '0';
            void a.offsetHeight;
            a.style.transition = 'opacity .18s ease';
            a.style.opacity = '';
            setTimeout(() => {
              a.style.transition = '';
            }, 200);
          } else {
            el.style.opacity = '0';
            void el.offsetHeight;
            el.style.transition = 'opacity .18s ease';
            el.style.opacity = '';
            setTimeout(() => {
              el.style.transition = '';
            }, 200);
          }
        }, 220);
      } else {
        el.style.transform = 'translate3d(0,0,0)';
        el.style.opacity = '';
        setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.willChange = '';
        }, 230);
      }
    }
    addEventListener('touchend', fin, {
      passive: true,
    });
    addEventListener('touchcancel', fin, {
      passive: true,
    });
  })();
  $('#nowArt').addEventListener('load', (e) => {
    if (!/^data:image\/gif/.test(e.target.currentSrc || e.target.src))
      e.target.classList.remove('ph');
  });
}
