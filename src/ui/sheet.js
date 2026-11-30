/**
 * A small action sheet that slides up from the bottom (same look as 재생 기기).
 * items: [{ label, sub?, icon?, onclick }]. Tapping outside or 닫기 closes it.
 */
import { esc } from './render.js';

export function actionSheet(title, items) {
  const m = document.createElement('div');
  m.className = 'modal sheet actsheet';
  m.innerHTML = `<div class="modalbox"><div class="sheethead"><h2>${esc(title)}</h2><button class="subtle" data-close>닫기</button></div><div class="actlist">${items
    .map(
      (it, i) =>
        `<button class="devrow" data-i="${i}"><i>${it.icon || ''}</i><span><b>${esc(it.label)}</b>${
          it.sub ? `<small>${esc(it.sub)}</small>` : ''
        }</span></button>`,
    )
    .join('')}</div></div>`;
  document.body.append(m);
  // Next frame, so the slide-up transition runs.
  requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add('show')));
  const close = () => {
    m.classList.remove('show');
    setTimeout(() => m.remove(), 450);
  };
  m.addEventListener('click', (e) => {
    if (e.target === m || e.target.closest('[data-close]')) return close();
    const b = e.target.closest('[data-i]');
    if (!b) return;
    close();
    items[+b.dataset.i]?.onclick?.();
  });
  return close;
}
