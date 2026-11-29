/**
 * 친구 page: the Crossfade group (friends' weekly listening), shown Apple Music style.
 * Sections follow Crossfade/Luma: 지금 듣는 중, 이번 주 순위, 최근 활동, 우리가 많이 들은 곡·아티스트,
 * 취향 궁합. Tapping a friend's song plays it here (search on Spotify, like Aria).
 * Also fills the "친구가 듣는 중" shelf on the home screen.
 */
import {
  CROSSFADE_URL,
  friendsListening,
  loadCrossfade,
  memberName,
  timeAgo,
  weekLabel,
  weekOverview,
} from '../features/crossfade.js';
import { DAY_NAMES, minutesLabel } from '../features/stats.js';
import { playByName } from '../player.js';
import { settings } from '../settings.js';
import { openPage } from '../screens.js';
import { esc } from '../ui/render.js';
import { $ } from '../utils/dom.js';
import { state } from '../state.js';
import {
  barChart,
  hourStrip,
  NO_ART,
  number,
  pageTitle,
  rankRow,
  section,
  statTiles,
} from './ui.js';

/** Songs listed on screen, by scope ('page' | 'home'), so onclick can pass a plain index. */
const items = { page: [], home: [] };
const add = (scope, item) => items[scope].push({ track: item.track, artist: item.artist }) - 1;

export function playFriendSong(scope, i) {
  const it = items[scope]?.[i];
  if (it) playByName(it.track, it.artist);
}

const songRow = (scope, it, sub, rank) =>
  rankRow({
    rank,
    image: it.image,
    title: it.track,
    sub,
    onclick: `playFriendSong('${scope}',${add(scope, it)})`,
  });

export function openFriends() {
  openPage(renderFriends);
}

export function openFriend(id) {
  openPage((box, alive) => renderFriend(box, alive, id));
}

function failure(box, e) {
  box.innerHTML =
    pageTitle('친구') +
    `<div class="empty"><b>친구 기록을 불러오지 못했어요</b>${esc(e.message)}<button class="primary loginbtn" onclick="openSettings()">크로스페이드 설정</button></div>`;
}

async function renderFriends(box, alive) {
  let cf;
  try {
    cf = await loadCrossfade();
  } catch (e) {
    if (alive()) failure(box, e);
    return;
  }
  if (!alive()) return;
  items.page = [];
  const snap = cf.snapshot;
  const week = weekOverview(snap);
  const social = snap.social || {};
  const members = week.members;
  const live = members.filter((m) => m.nowPlaying);
  let html =
    pageTitle(
      '친구',
      `크로스페이드 · ${cf.isPublic ? '공개 그룹' : '내 그룹'} · ${esc(weekLabel(week.week))}`,
    ) +
    (snap.announcement ? `<div class="notice">📢 ${esc(snap.announcement)}</div>` : '') +
    statTiles([
      { value: minutesLabel(week.group.minutes), label: '이번 주 우리 모두' },
      { value: number(week.group.plays), label: '재생' },
      { value: `${members.length}명`, label: '친구' },
    ]);

  if (live.length)
    html += section(
      '지금 듣는 중',
      live
        .map((m) =>
          songRow(
            'page',
            m.nowPlaying,
            `<span class="liveDot"></span>${esc(m.name)} · ${esc(m.nowPlaying.artist)}`,
          ),
        )
        .join(''),
    );

  html += section(
    '이번 주 순위',
    members
      .map((m, i) => {
        const diff = m.minutes - (m.previousMinutes || 0);
        const delta = m.previousMinutes
          ? `<em class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${minutesLabel(Math.abs(diff))}</em>`
          : '';
        const streak = social.members?.[m.id]?.streak;
        return rankRow({
          rank: i + 1,
          image: m.topTrack?.image || m.lastPlayed?.image || '',
          title: m.name + (streak >= 2 ? ` 🔥${streak}` : ''),
          sub: `${minutesLabel(m.minutes)} · ${number(m.plays)}곡${m.topTrack ? ' · ' + esc(m.topTrack.track) : ''}`,
          onclick: `openFriend(${Number(m.id)})`,
          right: delta,
        });
      })
      .join(''),
    { action: '<small class="headnote">지난주 같은 때와 비교</small>' },
  );

  const activity = (social.activity || []).slice(0, 15);
  if (activity.length)
    html += section(
      '최근 활동',
      activity
        .map((a) =>
          songRow(
            'page',
            a,
            `${esc(memberName(snap, a.memberId))} · ${esc(a.artist)} · ${timeAgo(a.playedAt)}`,
          ),
        )
        .join(''),
    );

  const gt = social.groupTop;
  if (gt?.tracks?.length)
    html += section(
      '우리가 많이 들은 곡',
      gt.tracks
        .slice(0, 10)
        .map((t, i) =>
          songRow(
            'page',
            t,
            `${esc(t.artist)} · ${t.plays}회 · ${(t.listeners || []).map((id) => esc(memberName(snap, id))).join(', ')}`,
            i + 1,
          ),
        )
        .join(''),
    );
  if (gt?.artists?.length)
    html += section(
      '우리가 많이 들은 아티스트',
      `<div class="shelf toprow">${gt.artists
        .slice(0, 10)
        .map(
          (a) =>
            `<div class="album artist" onclick="quickSearch('${encodeURIComponent(a.artist).replace(/'/g, '%27')}')"><img decoding="async" class="art artist" src="${esc(a.image || NO_ART)}" alt="" loading="lazy"><b>${esc(a.artist)}</b><small>${a.plays}회 · ${(a.listeners || []).length}명</small></div>`,
        )
        .join('')}</div>`,
    );

  const pairs = (social.pairs || week.pairs || []).slice(0, 6);
  if (pairs.length)
    html += section(
      '취향 궁합',
      pairs
        .map(
          (p) =>
            `<div class="pair"><b>${esc(memberName(snap, p.a))} & ${esc(memberName(snap, p.b))}</b><span class="meter"><i style="--w:${Math.round(p.score)}%"></i></span><em>${Math.round(p.score)}%</em>${
              p.sharedArtists?.length
                ? `<small>같이 듣는 아티스트 · ${p.sharedArtists.slice(0, 4).map(esc).join(', ')}</small>`
                : ''
            }</div>`,
        )
        .join(''),
    );

  html += `<p class="pagenote">크로스페이드가 15분쯤마다 모은 기록이에요. 곡을 누르면 내 Spotify로 재생해요. <a href="${CROSSFADE_URL}" target="_blank" rel="noopener">크로스페이드에서 열기</a></p>`;
  box.innerHTML = html;
}

async function renderFriend(box, alive, id) {
  let cf;
  try {
    cf = await loadCrossfade();
  } catch (e) {
    if (alive()) failure(box, e);
    return;
  }
  if (!alive()) return;
  items.page = [];
  const d = cf.snapshot.members?.[id]?.[0];
  if (!d) {
    box.innerHTML = pageTitle('친구') + '<div class="empty">친구를 찾을 수 없어요.</div>';
    return;
  }
  const soc = cf.snapshot.social?.members?.[id];
  let html =
    pageTitle(d.name, `이번 주 · ${esc(weekLabel(d.week))}`) +
    statTiles([
      { value: minutesLabel(d.minutes), label: '들은 시간' },
      { value: number(d.plays), label: '재생' },
      { value: number(d.uniqueArtists), label: '아티스트' },
      ...(soc ? [{ value: soc.streak ? `🔥 ${soc.streak}일` : '–', label: '연속' }] : []),
    ]) +
    section('요일별', barChart(d.byDay.map((m, i) => ({ minutes: m, label: DAY_NAMES[i] })))) +
    section('자주 듣는 시간대', hourStrip(d.byHour));
  if (d.topTracks?.length)
    html += section(
      '많이 들은 곡',
      d.topTracks
        .map((t, i) => songRow('page', t, `${esc(t.artist)} · ${t.plays}회`, i + 1))
        .join(''),
    );
  if (d.topArtists?.length)
    html += section(
      '많이 들은 아티스트',
      `<div class="shelf toprow">${d.topArtists
        .map(
          (a) =>
            `<div class="album artist" onclick="quickSearch('${encodeURIComponent(a.artist).replace(/'/g, '%27')}')"><img decoding="async" class="art artist" src="${esc(a.image || NO_ART)}" alt="" loading="lazy"><b>${esc(a.artist)}</b><small>${a.plays}회</small></div>`,
        )
        .join('')}</div>`,
    );
  if (d.recent?.length)
    html += section(
      '최근 들은 곡',
      d.recent
        .slice(0, 20)
        .map((r) => songRow('page', r, `${esc(r.artist)} · ${timeAgo(r.playedAt)}`))
        .join(''),
    );
  box.innerHTML = html;
}

/* ===== Home shelf: "친구가 듣는 중" ===== */

export async function refreshFriendsHome() {
  const sec = $('#secFriends');
  if (!sec) return;
  if (!settings.friendsOnHome || !state.token) {
    sec.hidden = true;
    return;
  }
  try {
    const cf = await loadCrossfade();
    // Only friends who are listening right now; nobody listening → hide the section.
    const list = friendsListening(cf.snapshot).filter((it) => it.live);
    if (!list.length) {
      sec.hidden = true;
      return;
    }
    items.home = [];
    $('#secFriendsTitle').textContent = '친구가 듣는 중';
    $('#friendShelf').innerHTML = list
      .map(
        (it) =>
          `<div class="album friend" onclick="playFriendSong('home',${add('home', it)})"><div class="fart"><img decoding="async" class="art" src="${esc(it.image || NO_ART)}" alt="" loading="lazy">${it.live ? '<span class="eqb"><i></i><i></i><i></i></span>' : ''}</div><b>${esc(it.track)}</b><small>${esc(it.who)} · ${it.live ? '지금' : timeAgo(it.playedAt)}</small></div>`,
      )
      .join('');
    sec.hidden = false;
  } catch {
    sec.hidden = true;
  }
}
