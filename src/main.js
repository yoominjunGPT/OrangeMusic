import * as auth from './spotify/auth.js';
import * as render from './ui/render.js';
import * as screens from './screens.js';
import * as player from './player.js';
import * as nowTransition from './now-playing/transition.js';
import * as lyrics from './now-playing/lyrics.js';
import * as ui from './ui/controls.js';
import * as gestures from './ui/gestures.js';
import { state } from './state.js';

// Functions called from inline HTML handlers (onclick="...") must be global.
Object.assign(window, {
  addSongsToQueue: player.addSongsToQueue,
  backLib: ui.backLib,
  clearQueue: player.clearQueue,
  closeModal: auth.closeModal,
  closeNow: nowTransition.closeNow,
  closeSettings: auth.closeSettings,
  connectSpotify: auth.connectSpotify,
  cycleRepeat: player.cycleRepeat,
  go: screens.go,
  jumpLyric: lyrics.jumpLyric,
  loadLibrary: screens.loadLibrary,
  logout: auth.logout,
  nextTrack: player.nextTrack,
  nowMenu: ui.nowMenu,
  nudgeLyric: lyrics.nudgeLyric,
  openDetail: screens.openDetail,
  openCategory: screens.openCategory,
  openNowPlaying: nowTransition.openNowPlaying,
  openQueue: player.openQueue,
  playContext: player.playContext,
  playTrack: player.playTrack,
  previousTrack: player.previousTrack,
  quickSearch: ui.quickSearch,
  saveSettings: auth.saveSettings,
  searchMusic: screens.searchMusic,
  showBrowse: ui.showBrowse,
  showDevice: ui.showDevice,
  showSettings: auth.showSettings,
  songMenu: screens.songMenu,
  toast: auth.toast,
  toggleAuto: player.toggleAuto,
  toggleLyrics: lyrics.toggleLyrics,
  togglePlayback: player.togglePlayback,
  toggleSaveCurrent: player.toggleSaveCurrent,
  toggleShuffle: player.toggleShuffle,
  state,
});

// Startup: run each module's setup in the original order.
auth.setup();
render.setup();
screens.setup();
nowTransition.setup();
ui.setup();
gestures.setup();
