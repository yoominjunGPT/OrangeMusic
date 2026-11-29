/**
 * Landscape / wide now-playing layout (from Aria).
 * When the window is wide (a computer, a tablet, or a phone turned sideways), the player shows
 * artwork + controls on the left and the synced lyrics on the right, all the time.
 * Keep this query in sync with the @media block "가로 재생 화면" in styles/main.css.
 */
export const WIDE_QUERY = '(min-width: 640px) and (min-aspect-ratio: 5/4)';
const mq = matchMedia(WIDE_QUERY);

export const isWide = () => mq.matches;

/** Run `fn(isWide)` whenever the layout switches (rotating a phone, resizing a window). */
export function onWideChange(fn) {
  mq.addEventListener('change', () => fn(mq.matches));
}
