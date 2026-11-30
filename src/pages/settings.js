/**
 * 설정 page (opened from 계정). Options gathered from Luma and Aria:
 * 재생 위치(이 브라우저 / Spotify 앱), 수면 타이머, 가사 번역·글자 크기, 크로스페이드 그룹, 기록 지우기.
 */
import { cachedCrossfade, CROSSFADE_URL, loadCrossfade } from '../features/crossfade.js';
import { clearHistory, plays } from '../features/history.js';
import { refreshLyricsTranslation } from '../now-playing/lyrics.js';
import { startWebPlayback, stopWebPlayback, webPlaybackStatus } from '../features/web-playback.js';
import { isPhone, playbackMode, setSetting, settings } from '../settings.js';
import { openPage, refreshPage, renderNewMusic } from '../screens.js';
import { api, switchClient, toast } from '../spotify/auth.js';
import {
  backupExpired,
  backupTimeLeft,
  hasBackup,
  shortId,
  usingBackup,
} from '../spotify/client-keys.js';
import { BACKUP_CLIENT_HOURS, SPOTIFY_BACKUP_CLIENT_ID, SPOTIFY_CLIENT_ID } from '../config.js';
import { esc } from '../ui/render.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';
import { refreshFriendsHome } from './friends.js';
import { renderRecList } from './home-picks.js';
import { applyTheme } from '../theme.js';
import { customRow, group, navRow, number, pageTitle, segmented, toggleRow } from './ui.js';

const PLAYBACK = [
  { id: 'auto', label: '자동' },
  { id: 'web', label: '이 브라우저' },
  { id: 'remote', label: 'Spotify 앱' },
];
const LYRIC_SIZES = [
  { id: 's', label: '작게' },
  { id: 'm', label: '보통' },
  { id: 'l', label: '크게' },
];
const THEMES = [
  { id: 'auto', label: '자동' },
  { id: 'light', label: '라이트' },
  { id: 'dark', label: '다크' },
];
const NEW_VIEWS = [
  { id: 'tile', label: '타일' },
  { id: 'list', label: '리스트' },
];
const SLEEP = [
  { id: '0', label: '끔' },
  { id: '15', label: '15분' },
  { id: '30', label: '30분' },
  { id: '60', label: '1시간' },
];

export function openSettings() {
  openPage(renderSettings);
}

function renderSettings(box) {
  const sleepLeft = sleep.until ? Math.max(1, Math.round((sleep.until - Date.now()) / 60000)) : 0;
  const cf = cachedCrossfade();
  box.innerHTML =
    pageTitle('설정') +
    group(
      [
        customRow(
          `<span>재생 위치</span>${segmented(PLAYBACK, settings.playback, "setPlaybackSetting('$id')")}<small>${
            playbackMode() === 'web'
              ? esc(webPlaybackStatus())
              : isPhone()
                ? '휴대폰에서는 Spotify 앱을 리모컨처럼 조작해요'
                : 'Spotify 앱이 켜진 기기에서 재생해요'
          }</small>`,
        ),
        toggleRow({
          label: '자동 재생',
          sub: '곡이 끝나고 다음 곡이 없으면 추천곡을 이어서 재생해요',
          on: settings.autoplay,
          onclick: "toggleSetting('autoplay')",
        }),
        customRow(
          `<span>수면 타이머</span>${segmented(SLEEP, String(sleep.minutes), 'setSleepTimer($id)')}${
            sleepLeft ? `<small>${sleepLeft}분 뒤에 재생을 멈춰요</small>` : ''
          }`,
        ),
      ],
      {
        title: '재생',
        foot: '이 브라우저에서 재생하려면 Spotify Premium이 필요해요. 안 되면 자동으로 Spotify 앱으로 재생해요.',
      },
    ) +
    group(
      [
        toggleRow({
          label: '가사 번역',
          sub: '외국어 가사 아래에 한국어 번역을 보여 줘요',
          on: settings.translate,
          onclick: "toggleSetting('translate')",
        }),
        toggleRow({
          label: '가사 싱크 조절 버튼',
          sub: '가사 아래 "늦게 / 빠르게" 버튼을 보여 줘요',
          on: settings.lyricSync,
          onclick: "toggleSetting('lyricSync')",
        }),
        customRow(
          `<span>가사 글자 크기</span>${segmented(LYRIC_SIZES, settings.lyricSize, "setLyricSize('$id')")}`,
        ),
      ],
      { title: '가사', foot: '번역할 때는 가사 글자만 번역 서비스로 보내요.' },
    ) +
    group(
      [
        customRow(
          `<span>화면 모드</span>${segmented(THEMES, settings.theme, "setTheme('$id')")}${
            settings.theme === 'auto'
              ? '<small>기기 설정에 맞춰 라이트·다크가 바뀌어요</small>'
              : ''
          }`,
        ),
      ],
      { title: '화면' },
    ) +
    group(
      [
        customRow(
          `<span>새로운 음악</span>${segmented(NEW_VIEWS, settings.newView, "setViewStyle('newView','$id')")}`,
        ),
        customRow(
          `<span>추천곡</span>${segmented(NEW_VIEWS, settings.recsView, "setViewStyle('recsView','$id')")}`,
        ),
      ],
      { title: '보기 방식', foot: '타일은 앨범 커버를 크게, 리스트는 한 줄씩 보여 줘요.' },
    ) +
    group(
      [
        toggleRow({
          label: '홈에 친구 표시',
          sub: '친구가 지금 듣고 있을 때만 홈에 보여 줘요',
          on: settings.friendsOnHome,
          onclick: "toggleSetting('friendsOnHome')",
        }),
        customRow(
          `<span>크로스페이드 초대 코드</span><div class="codebox"><input id="cfCode" placeholder="비우면 공개 그룹" value="${esc(settings.crossfadeCode)}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="primary" onclick="saveCrossfadeCode()">저장</button></div><small id="cfStatus">${
            cf
              ? `${cf.isPublic ? '공개 그룹' : '내 그룹'} · 친구 ${cf.snapshot.overview[0].members.length}명`
              : '연결 확인 전'
          }</small>`,
        ),
        navRow({ label: '친구 보기', onclick: 'openFriends()' }),
      ],
      {
        title: '친구 · 크로스페이드',
        foot: `친구 기록은 <a href="${CROSSFADE_URL}" target="_blank" rel="noopener">크로스페이드</a>에서 가져와요. 초대 링크의 # 뒤 코드를 넣으면 그 그룹이 보여요.`,
      },
    ) +
    group(
      [
        navRow({
          label: '청취 기록 지우기',
          value: `${number(plays().length)}곡`,
          onclick: 'clearListeningHistory()',
          tone: 'danger',
        }),
      ],
      { title: '데이터', foot: '청취 기록은 이 기기에만 저장돼요.' },
    ) +
    (hasBackup()
      ? group(
          [
            customRow(
              `<span>사용 중인 키</span><small>${
                usingBackup()
                  ? `예비 키 (${esc(shortId(SPOTIFY_BACKUP_CLIENT_ID))}) · ${
                      backupExpired()
                        ? '곧 기본 키로 돌아가요'
                        : `${backupTimeLeft()} 뒤 기본 키로 돌아가요`
                    }`
                  : `기본 키 (${esc(shortId(SPOTIFY_CLIENT_ID))})`
              }</small>`,
            ),
            usingBackup()
              ? navRow({ label: '기본 키로 돌아가기', onclick: "setClientKey('main')" })
              : navRow({ label: '예비 키로 바꾸기', onclick: "setClientKey('backup')" }),
          ],
          {
            title: 'Spotify 연결 키',
            foot: `"Too many requests"가 계속 나오면 자동으로 예비 키로 바뀌어요. 안 바뀌면 여기서 직접 바꿀 수 있어요. 예비 키는 ${BACKUP_CLIENT_HOURS}시간 뒤 기본 키로 돌아가고, 바꿀 때마다 Spotify 로그인 화면을 잠깐 거쳐요.`,
          },
        )
      : '') +
    group(
      state.token
        ? [navRow({ label: '로그아웃', onclick: 'logout()', tone: 'danger' })]
        : [navRow({ label: 'Spotify로 로그인', onclick: 'connectSpotify()' })],
      { title: '계정' },
    ) +
    '<p class="pagenote">Orange Music은 Aria(브라우저 재생·가사 번역·가로 재생 화면), Luma(청취 통계·수면 타이머), 크로스페이드(친구 통계)의 기능을 함께 씁니다.</p>';
}

export function setPlaybackSetting(id) {
  setSetting('playback', id);
  if (playbackMode() === 'web') startWebPlayback();
  else stopWebPlayback();
  refreshPage();
  // The browser player takes a moment to connect; update the status line.
  setTimeout(refreshPage, 3000);
}

export function toggleSetting(name) {
  setSetting(name, !settings[name]);
  if (name === 'translate') refreshLyricsTranslation();
  if (name === 'friendsOnHome') refreshFriendsHome();
  if (name === 'lyricSync')
    document.querySelector('.lyoff')?.toggleAttribute('hidden', !settings.lyricSync);
  if (name === 'autoplay')
    document.querySelector('#qAuto')?.classList.toggle('on', settings.autoplay);
  refreshPage();
}

/** 설정 → Spotify 연결 키: 'backup' or 'main'. Signs in again with that Client ID. */
export function setClientKey(which) {
  const backup = which === 'backup';
  if (backup === usingBackup()) return;
  switchClient(
    backup,
    backup ? '예비 키로 바꿀게요. Spotify 로그인 화면을 잠깐 거쳐요' : '기본 키로 돌아갈게요',
  );
  refreshPage();
}

/** 설정 → 화면 모드: 'auto' | 'light' | 'dark'. */
export function setTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  setSetting('theme', id);
  applyTheme();
  refreshPage();
}

/** 설정 → 보기 방식: 'newView' (새로운 음악) or 'recsView' (추천곡) → 'tile' | 'list'. */
export function setViewStyle(name, id) {
  if (!['newView', 'recsView'].includes(name) || !['tile', 'list'].includes(id)) return;
  setSetting(name, id);
  if (name === 'newView') renderNewMusic();
  else renderRecList();
  paintViewToggles();
  refreshPage();
}

/** Highlight the chosen button of the tile/list toggles on 새로운 음악 and 추천곡. */
export function paintViewToggles() {
  document.querySelectorAll('.viewtog button[data-view]').forEach((b) => {
    const [name, id] = b.dataset.view.split(':');
    const on = settings[name] === id;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

export function setLyricSize(id) {
  setSetting('lyricSize', id);
  applyLyricSize();
  refreshPage();
}

export function applyLyricSize() {
  document.documentElement.style.setProperty(
    '--lys',
    { s: '0.82', m: '1', l: '1.2' }[settings.lyricSize] || '1',
  );
}

export async function saveCrossfadeCode() {
  const code = ($('#cfCode')?.value || '').trim();
  const before = settings.crossfadeCode;
  setSetting('crossfadeCode', code);
  $('#cfStatus').textContent = '확인 중…';
  try {
    const cf = await loadCrossfade(true);
    toast(`${cf.isPublic ? '공개 그룹' : '내 그룹'}에 연결했어요`);
    refreshFriendsHome();
    refreshPage();
  } catch (e) {
    setSetting('crossfadeCode', before);
    $('#cfStatus').textContent = e.message;
  }
}

export function clearListeningHistory() {
  if (!confirm('이 기기에 저장된 청취 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
  clearHistory();
  toast('청취 기록을 지웠어요');
  refreshPage();
}

/* ===== 수면 타이머 (Luma) ===== */
const sleep = { minutes: 0, until: 0, timer: 0 };

export function setSleepTimer(minutes) {
  clearTimeout(sleep.timer);
  sleep.minutes = minutes;
  sleep.until = minutes ? Date.now() + minutes * 60000 : 0;
  if (minutes) {
    sleep.timer = setTimeout(async () => {
      sleep.minutes = 0;
      sleep.until = 0;
      try {
        await api('/me/player/pause', 'PUT');
        state.isPlaying = false;
        toast('수면 타이머: 재생을 멈췄어요');
      } catch {}
    }, minutes * 60000);
    toast(`${minutes}분 뒤에 재생을 멈출게요`);
  } else toast('수면 타이머를 껐어요');
  refreshPage();
}
