/**
 * 계정 page: opened from the round account button on every tab (Apple Music style).
 * Entry point to 청취 통계, 친구(크로스페이드) and 설정.
 */
import { plays } from '../features/history.js';
import { computeStats, minutesLabel } from '../features/stats.js';
import { openPage } from '../screens.js';
import { api } from '../spotify/auth.js';
import { IC } from '../ui/controls.js';
import { esc } from '../ui/render.js';
import { state } from '../state.js';
import { group, navRow, pageTitle, statTiles } from './ui.js';

export function openAccount() {
  openPage(renderAccount);
}

async function renderAccount(box, alive) {
  if (!state.token) {
    box.innerHTML =
      pageTitle('계정') +
      `<div class="empty"><b>Spotify로 로그인</b>로그인하면 음악 재생, 청취 통계, 친구 기능을 쓸 수 있어요.<button class="primary loginbtn" onclick="connectSpotify()">Spotify로 로그인</button></div>` +
      group([navRow({ icon: IC.gear, label: '설정', onclick: 'openSettings()' })]);
    return;
  }
  let me = {};
  try {
    me = JSON.parse(localStorage.getItem('om_me') || '{}') || {};
  } catch {}
  draw();
  try {
    me = { ...me, ...(await api('/me')) };
    if (alive()) draw();
  } catch {}

  function draw() {
    const name = me.display_name || me.name || 'Spotify 사용자';
    const img = me.images?.[0]?.url || me.img || '';
    const week = computeStats(plays(), 'week');
    const premium = me.product === 'premium';
    box.innerHTML =
      pageTitle('계정') +
      `<div class="profile">${
        img
          ? `<img decoding="async" src="${esc(img)}" alt="">`
          : `<span class="ph">${esc(name.trim().charAt(0).toUpperCase())}</span>`
      }<div><b>${esc(name)}</b><small>${esc(me.email || '')}</small>${
        me.product
          ? `<em class="${premium ? 'prem' : ''}">${premium ? 'Spotify Premium' : 'Spotify Free'}</em>`
          : ''
      }</div></div>` +
      `<div class="tap" onclick="openStats()">${statTiles([
        { value: minutesLabel(week.minutes), label: '이번 주 들은 시간' },
        { value: `${week.plays}곡`, label: '이번 주 재생' },
        { value: week.streak ? `🔥 ${week.streak}일` : '–', label: '연속으로 들은 날' },
      ])}</div>` +
      group(
        [
          navRow({ icon: IC.chart, label: '청취 통계', onclick: 'openStats()' }),
          navRow({
            icon: IC.friends,
            label: '친구',
            value: '크로스페이드',
            onclick: 'openFriends()',
          }),
        ],
        { title: '음악' },
      ) +
      group(
        [
          navRow({ icon: IC.gear, label: '설정', onclick: 'openSettings()' }),
          navRow({ icon: IC.airplay, label: '재생 기기', onclick: 'openDevices()' }),
        ],
        { title: '앱' },
      ) +
      group(
        [
          me.external_urls?.spotify
            ? navRow({
                label: 'Spotify에서 내 프로필 열기',
                onclick: `window.open('${esc(me.external_urls.spotify)}','_blank','noopener')`,
              })
            : '',
          navRow({ label: '로그아웃', onclick: 'logout()', tone: 'danger' }),
        ].filter(Boolean),
      );
  }
}
