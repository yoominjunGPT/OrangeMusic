import * as auth from './spotify/auth.js';
import * as render from './ui/render.js';
import * as screens from './screens.js';
import * as player from './player.js';
import * as nowTransition from './now-playing/transition.js';
import * as lyrics from './now-playing/lyrics.js';
import * as ui from './ui/controls.js';
import * as gestures from './ui/gestures.js';
import { state } from './state.js';
import * as account from './pages/account.js';
import * as stats from './pages/stats.js';
import * as friends from './pages/friends.js';
import * as settingsPage from './pages/settings.js';
import * as homePicks from './pages/home-picks.js';
import * as search from './pages/search.js';
import * as artist from './pages/artist.js';
import { startWebPlayback } from './features/web-playback.js';
import { setupTheme } from './theme.js';

setupTheme();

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
  searchFor: search.searchFor,
  toggleFollowArtist: artist.toggleFollowArtist,
  artistInfo: artist.artistInfo,
  shareArtist: artist.shareArtist,
  searchFilter: search.searchFilter,
  searchScope: search.searchScope,
  clearSearch: search.clearSearch,
  cancelSearch: search.cancelSearch,
  clearRecentSearches: search.clearRecentSearches,
  openArtist: screens.openArtist,
  showNowArtists: () => screens.showArtistsOf(state.current),
  openNowAlbum: () => {
    const id = state.current?.album?.id;
    if (!id) return;
    nowTransition.closeNow();
    screens.openDetail('album', id);
  },
  playInContext: player.playInContext,
  playListAt: player.playListAt,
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
  // 계정 · 청취 통계 · 친구(크로스페이드) · 설정 pages
  openAccount: account.openAccount,
  openStats: stats.openStats,
  setStatsPeriod: stats.setStatsPeriod,
  setTopRange: stats.setTopRange,
  playStatsRow: stats.playStatsRow,
  openFriends: friends.openFriends,
  openFriend: friends.openFriend,
  playFriendSong: friends.playFriendSong,
  openSettings: settingsPage.openSettings,
  setPlaybackSetting: settingsPage.setPlaybackSetting,
  toggleSetting: settingsPage.toggleSetting,
  setLyricSize: settingsPage.setLyricSize,
  setViewStyle: settingsPage.setViewStyle,
  setTheme: settingsPage.setTheme,
  setClientKey: settingsPage.setClientKey,
  setSleepTimer: settingsPage.setSleepTimer,
  saveCrossfadeCode: settingsPage.saveCrossfadeCode,
  clearListeningHistory: settingsPage.clearListeningHistory,
  pageBack: screens.pageBack,
  openDevices: player.openDevices,
  pickDevice: player.pickDevice,
  // 홈: 스테이션·추천 카드, 추천곡
  openPick: homePicks.openPick,
  playRec: homePicks.playRec,
  playAllRecs: homePicks.playAllRecs,
  shuffleRecs: homePicks.shuffleRecs,
  refreshRecs: homePicks.refreshRecs,
});

settingsPage.applyLyricSize();
settingsPage.paintViewToggles();

// Startup: run each module's setup in the original order.
auth.setup();
render.setup();
screens.setup();
nowTransition.setup();
ui.setup();
gestures.setup();
search.setupSearch();

// Friends on the home screen (Crossfade) and the in-browser player (Aria) start after login.
setInterval(() => {
  if (!document.hidden) friends.refreshFriendsHome();
}, 60_000);
window.addEventListener('om:login', () => homePicks.renderHomePicks());
window.addEventListener('om:ready', () => {
  friends.refreshFriendsHome();
  startWebPlayback();
});

// Album/playlist/artist pages start loading when the finger goes down, not when it lifts.
document.addEventListener(
  'pointerdown',
  (e) => {
    const el = e.target.closest?.('[onclick*="openDetail("]');
    const m = el?.getAttribute('onclick').match(/openDetail\('(\w+)','([^']+)'\)/);
    if (m) screens.prefetchDetail(m[1], m[2]);
  },
  { passive: true },
);

// Always check for fresh site files after a deploy (see sw.js). Not on the local dev server.
if ('serviceWorker' in navigator && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
// Startup finished without a stale-file reload loop; allow a future one-time reload again.
window.addEventListener('om:ready', () => sessionStorage.removeItem('om_reloaded'));
// All scripts loaded and started (index.html reloads once when they do not).
sessionStorage.removeItem('om_modreload');
