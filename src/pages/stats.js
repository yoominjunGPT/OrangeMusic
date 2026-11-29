/**
 * 청취 통계 page (Luma "내 재생 시간 통계" + Crossfade personal stats).
 * - Local history (this device + Spotify's last 50 plays): time, plays, charts, top songs/artists.
 * - Spotify's own long-term ranking (/me/top): 4 weeks, 6 months, all time.
 */
import { plays, syncHistory } from '../features/history.js';
import { computeStats, minutesLabel, PERIODS } from '../features/stats.js';
import { openPage, refreshPage } from '../screens.js';
import { api } from '../spotify/auth.js';
import { art, artistNames, esc } from '../ui/render.js';
import { state } from '../state.js';
import {
  barChart,
  hourStrip,
  number,
  pageTitle,
  rankRow,
  section,
  segmented,
  statTiles,
} from './ui.js';

const TOP_RANGES = [
  { id: 'short_term', label: '4주' },
  { id: 'medium_term', label: '6개월' },
  { id: 'long_term', label: '전체' },
];
const view = { period: 'week', range: 'short_term' };
const topCache = new Map();
let rows = []; // tracks shown on the page, played by index

export function openStats() {
  openPage(renderStats);
}

export function setStatsPeriod(id) {
  view.period = id;
  refreshPage();
}

export function setTopRange(id) {
  view.range = id;
  refreshPage();
}

export function playStatsRow(i) {
  const r = rows[i];
  if (r) window.playTrack(r.uri);
}

const CHART_TITLE = {
  today: '시간대별',
  week: '요일별',
  month: '일별',
  '30d': '일별',
};

async function renderStats(box, alive) {
  if (!state.token) {
    box.innerHTML =
      pageTitle('청취 통계') + '<div class="empty">Spotify에 로그인하면 볼 수 있어요.</div>';
    return;
  }
  rows = [];
  draw(null);
  await syncHistory().catch(() => {});
  if (!alive()) return;
  const top = await loadTop(view.range).catch((e) => ({ error: e.message }));
  if (alive()) draw(top);

  function draw(top) {
    rows = [];
    const s = computeStats(plays(), view.period);
    const addRow = (track) => rows.push(track) - 1;
    const since = s.since
      ? new Date(s.since).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) +
        '부터 기록'
      : '아직 기록이 없어요';
    let html =
      pageTitle('청취 통계', esc(since)) +
      segmented(PERIODS, view.period, "setStatsPeriod('$id')") +
      statTiles([
        { value: minutesLabel(s.minutes), label: '들은 시간' },
        { value: number(s.plays), label: '재생' },
        { value: number(s.uniqueTracks), label: '곡' },
        { value: number(s.uniqueArtists), label: '아티스트' },
      ]) +
      (s.streak ? `<p class="streakline">🔥 ${s.streak}일 연속으로 들었어요</p>` : '') +
      section(CHART_TITLE[view.period], barChart(s.bars));
    if (view.period !== 'today' && s.plays)
      html += section('자주 듣는 시간대', hourStrip(s.byHour));
    html += section(
      '많이 들은 곡',
      s.topTracks.length
        ? s.topTracks
            .map((t, i) =>
              rankRow({
                rank: i + 1,
                image: t.image,
                title: t.name,
                sub: `${esc(t.artist)} · ${t.plays}회 · ${minutesLabel(Math.round(t.ms / 60000))}`,
                onclick: `playStatsRow(${addRow(t)})`,
              }),
            )
            .join('')
        : '<div class="empty">이 기간에 들은 곡이 없어요.</div>',
    );
    if (s.topArtists.length)
      html += section(
        '많이 들은 아티스트',
        s.topArtists
          .map((a, i) =>
            rankRow({
              rank: i + 1,
              image: a.image,
              title: a.name,
              sub: `${a.plays}회 · ${minutesLabel(Math.round(a.ms / 60000))}`,
              onclick: a.id ? `openDetail('artist','${esc(a.id)}')` : '',
              round: true,
            }),
          )
          .join(''),
      );
    if (s.recent.length && view.period === 'today')
      html += section(
        '오늘 들은 곡',
        s.recent
          .map((p) =>
            rankRow({
              image: p.image,
              title: p.name,
              sub: `${esc(p.artist)} · ${new Date(p.at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}`,
              onclick: `playStatsRow(${addRow(p)})`,
            }),
          )
          .join(''),
      );
    html += section('Spotify 순위', segmented(TOP_RANGES, view.range, "setTopRange('$id')"));
    if (!top) html += '<div class="empty">불러오는 중…</div>';
    else if (top.error) html += `<div class="empty">${esc(top.error)}</div>`;
    else {
      html += `<div class="shelf toprow">${top.artists
        .map(
          (a) =>
            `<div class="album artist" onclick="openDetail('artist','${esc(a.id)}')"><img decoding="async" class="art artist" src="${esc(art(a))}" alt="" loading="lazy"><b>${esc(a.name)}</b><small>${esc((a.genres || [])[0] || '아티스트')}</small></div>`,
        )
        .join('')}</div>`;
      html += top.tracks
        .map((t, i) =>
          rankRow({
            rank: i + 1,
            image: art(t),
            title: t.name,
            sub: esc(artistNames(t)),
            onclick: `playStatsRow(${addRow({ uri: t.uri })})`,
          }),
        )
        .join('');
    }
    html +=
      '<p class="pagenote">통계는 이 기기에 쌓인 기록과 Spotify 최근 재생 50곡으로 계산해요. Orange Music을 자주 열수록 기록이 길어져요. 곡 길이 전체를 들은 시간으로 계산합니다.</p>';
    box.innerHTML = html;
  }
}

async function loadTop(range) {
  const hit = topCache.get(range);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit;
  const [tracks, artists] = await Promise.all([
    api(`/me/top/tracks?time_range=${range}&limit=10`),
    api(`/me/top/artists?time_range=${range}&limit=10`),
  ]);
  const data = { tracks: tracks.items || [], artists: artists.items || [], at: Date.now() };
  topCache.set(range, data);
  return data;
}
