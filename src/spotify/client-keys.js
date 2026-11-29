/**
 * Main / backup Spotify Client ID ("API key").
 *
 * When Spotify keeps answering "Too many requests" for the main Client ID, the app switches to
 * the backup one (config.js) for BACKUP_CLIENT_HOURS hours, then back to the main one.
 * A Spotify login only works with the Client ID that made it, so every switch signs in again
 * (Spotify usually goes straight back without asking, because you already agreed once).
 * 설정 → Spotify 연결 키 lets you switch by hand if the automatic switch did not happen.
 *
 * Saved on this device: om_client_switch = { id, until } while the backup is in use.
 */
import { BACKUP_CLIENT_HOURS, SPOTIFY_BACKUP_CLIENT_ID, SPOTIFY_CLIENT_ID } from '../config.js';

const KEY = 'om_client_switch';
const TRIED_KEY = 'om_client_switch_tried';
/** Do not switch automatically again within this time (avoids login loops). */
const RETRY_GAP_MS = 10 * 60_000;

function record() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null');
    return r && r.id && r.until ? r : null;
  } catch {
    return null;
  }
}

export const hasBackup = () => !!SPOTIFY_BACKUP_CLIENT_ID && !!SPOTIFY_CLIENT_ID;

/** Time (ms) when the backup ends; 0 when the main Client ID is in use. */
export function backupUntil() {
  const r = record();
  return r && r.id === SPOTIFY_BACKUP_CLIENT_ID ? r.until : 0;
}

/** The backup is chosen (its 12 hours may already be over: see backupExpired). */
export const usingBackup = () => backupUntil() > 0;

/** The backup's time is over, but this device is still signed in with it. */
export const backupExpired = () => usingBackup() && Date.now() >= backupUntil();

/** Client ID to sign in with right now (the backup stays until we switch back properly). */
export function chosenClientId() {
  return usingBackup() ? SPOTIFY_BACKUP_CLIENT_ID : SPOTIFY_CLIENT_ID;
}

/** Remember the choice. `backup` true = backup for BACKUP_CLIENT_HOURS, false = main. */
export function rememberChoice(backup) {
  try {
    if (backup)
      localStorage.setItem(
        KEY,
        JSON.stringify({
          id: SPOTIFY_BACKUP_CLIENT_ID,
          until: Date.now() + BACKUP_CLIENT_HOURS * 3600_000,
        }),
      );
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the switch still works until the page reloads.
  }
}

/** May we switch to the backup automatically now? (once per 10 minutes at most) */
export function mayAutoSwitch() {
  if (!hasBackup() || usingBackup()) return false;
  const last = Number(localStorage.getItem(TRIED_KEY) || 0);
  return Date.now() - last > RETRY_GAP_MS;
}

export function markAutoSwitchTried() {
  try {
    localStorage.setItem(TRIED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

/** "3시간 20분" style text for the time left on the backup. */
export function backupTimeLeft() {
  const ms = Math.max(0, backupUntil() - Date.now());
  const h = Math.floor(ms / 3600_000);
  const m = Math.ceil((ms % 3600_000) / 60_000);
  return h ? `${h}시간 ${m}분` : `${m}분`;
}

/** Short form for showing a Client ID (it is public, but long). */
export const shortId = (id) => (id ? id.slice(0, 4) + '…' + id.slice(-4) : '');
