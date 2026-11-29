/**
 * Light / dark mode (설정 → 화면).
 * settings.theme: 'auto' (follow the system), 'light' or 'dark'.
 * Adds `dark` or `light` to <html>; the colours live in styles/main.css (:root.dark).
 * index.html runs a tiny copy of this before the page paints, so there is no white flash.
 */
import { settings } from './settings.js';

const systemDark = matchMedia('(prefers-color-scheme: dark)');

export const isDark = () =>
  settings.theme === 'dark' || (settings.theme !== 'light' && systemDark.matches);

export function applyTheme() {
  const dark = isDark();
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = dark ? '#000000' : '#ffffff';
  });
  window.dispatchEvent(new Event('om:theme'));
}

/** Call once at start: applies the theme and follows system changes in 자동. */
export function setupTheme() {
  applyTheme();
  systemDark.addEventListener?.('change', () => settings.theme === 'auto' && applyTheme());
}
