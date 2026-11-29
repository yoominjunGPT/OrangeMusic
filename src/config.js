/**
 * App configuration.
 *
 * SPOTIFY_CLIENT_ID: the "Client ID" of your app at https://developer.spotify.com/dashboard
 * This app logs in with the PKCE flow, which only needs the Client ID.
 * The Client ID is public by design (it appears in the login URL), so it is fine to keep here.
 * NEVER put the "Client Secret" in this file or anywhere in front-end code.
 *
 * Set it to '' to let each user type their own Client ID in the settings dialog.
 */
export const SPOTIFY_CLIENT_ID = '87770f92c4c549138d7811f26d8b98a9';

/** Spotify permissions requested at login. */
export const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-read',
  'user-library-modify',
  'user-read-recently-played',
  'user-top-read',
  'user-follow-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  // Play inside the browser (Web Playback SDK, from Aria).
  'streaming',
].join(' ');
