/**
 * Play directly in this browser with the Spotify Web Playback SDK (ported from Aria).
 * The browser shows up as a Spotify device called "Orange Music (웹)".
 * Needs Spotify Premium and the "streaming" scope; phones use the Spotify app instead.
 */
import { refreshToken, toast } from '../spotify/auth.js';
import { isPhone, playbackMode } from '../settings.js';
import { state } from '../state.js';

export const WEB_DEVICE_NAME = 'Orange Music (웹)';
const sdk = { player: null, deviceId: null, failed: false, started: false, waiters: [] };

function settle(id) {
  sdk.waiters.splice(0).forEach((resolve) => resolve(id));
}

/** Load the SDK once (only when "play in this browser" is chosen and supported). */
export function startWebPlayback() {
  if (sdk.started || isPhone() || playbackMode() !== 'web' || !state.token) return;
  sdk.started = true;
  window.onSpotifyWebPlaybackSDKReady = () => {
    const player = new window.Spotify.Player({
      name: WEB_DEVICE_NAME,
      // The SDK asks again whenever it reconnects: hand it a fresh token, not an expired one.
      getOAuthToken: async (cb) => {
        if (Date.now() > state.expires - 60_000) await refreshToken();
        cb(state.token);
      },
      volume: 0.7,
    });
    player.addListener('ready', ({ device_id: id }) => {
      sdk.deviceId = id;
      settle(id);
    });
    player.addListener('not_ready', () => (sdk.deviceId = null));
    // Something changed in this browser's player (another app took over, song ended, …):
    // tell the app so it can refresh right away instead of waiting for the next poll.
    // The state comes along, so the screen can show the new song at once.
    player.addListener('player_state_changed', (s) =>
      window.dispatchEvent(new CustomEvent('om:playerchange', { detail: s })),
    );
    player.addListener('account_error', () => {
      sdk.failed = true;
      settle(null);
      toast('브라우저에서 바로 재생하려면 Spotify Premium이 필요해요. Spotify 앱으로 재생할게요');
    });
    player.addListener('authentication_error', () => {
      sdk.failed = true;
      settle(null);
      toast('브라우저 재생 권한이 없어요. 계정에서 로그아웃 후 다시 로그인해 주세요');
    });
    player.addListener('initialization_error', () => {
      sdk.failed = true;
      settle(null);
    });
    player.addListener('autoplay_failed', () =>
      toast('브라우저가 자동 재생을 막았어요. 재생 버튼을 한 번 눌러 주세요'),
    );
    player.connect();
    sdk.player = player;
  };
  const script = document.createElement('script');
  script.src = 'https://sdk.scdn.co/spotify-player.js';
  script.async = true;
  script.onerror = () => {
    sdk.failed = true;
    settle(null);
  };
  document.head.append(script);
}

/** Device id of this browser, waiting up to `ms` for the SDK; null when unavailable. */
export function webDeviceId(ms = 6000) {
  if (playbackMode() !== 'web' || isPhone()) return Promise.resolve(null);
  startWebPlayback();
  if (sdk.deviceId || sdk.failed) return Promise.resolve(sdk.deviceId);
  return new Promise((resolve) => {
    sdk.waiters.push(resolve);
    setTimeout(() => resolve(sdk.deviceId), ms);
  });
}

/** This browser's device id right now (no waiting); null when not connected. */
export const ownDeviceId = () => sdk.deviceId;

/** Spotify forgot this browser's device (e.g. after sleep): connect again and wait. */
export async function reconnectWebPlayback() {
  if (!sdk.player) return webDeviceId(6000);
  sdk.deviceId = null;
  await sdk.player.connect();
  return webDeviceId(6000);
}

/** Volume of this browser's player, 0–100. False when this browser is not playing. */
export async function setWebVolume(v) {
  if (!sdk.player || !sdk.deviceId) return false;
  await sdk.player.setVolume(Math.max(0, Math.min(1, v / 100)));
  return true;
}

/** Must run inside a click so browsers allow sound to start. */
export function unlockAudio() {
  sdk.player?.activateElement?.();
}

export const webPlaybackStatus = () =>
  isPhone()
    ? '휴대폰에서는 Spotify 앱으로 재생해요'
    : sdk.deviceId
      ? '이 브라우저에서 재생할 수 있어요'
      : sdk.failed
        ? '이 브라우저에서 재생할 수 없어요 (Premium 필요)'
        : '연결 중…';

/** Turn the browser player off (setting changed to Spotify app). */
export function stopWebPlayback() {
  sdk.player?.disconnect?.();
  Object.assign(sdk, { player: null, deviceId: null, failed: false, started: false });
}
