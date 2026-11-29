/**
 * Listening statistics computed from the local history (Luma / Crossfade style).
 * Pure functions: give them plays, get numbers back.
 */

const DAY_MS = 86_400_000;
export const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];

const startOfDay = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Monday 00:00 of the week containing `t` (Korean weeks start on Monday). */
const startOfWeek = (t) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

const startOfMonth = (t) => {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
};

export const PERIODS = [
  { id: 'today', label: '오늘' },
  { id: 'week', label: '이번 주' },
  { id: 'month', label: '이번 달' },
  { id: '30d', label: '30일' },
];

/** [from, to) in ms for a period id. */
export function periodRange(id, now = Date.now()) {
  if (id === 'today') return [startOfDay(now), now + 1];
  if (id === 'week') return [startOfWeek(now), now + 1];
  if (id === 'month') return [startOfMonth(now), now + 1];
  return [startOfDay(now) - 29 * DAY_MS, now + 1];
}

/** Bars for the chart: hours for "today", days otherwise. */
function buckets(id, from, now) {
  if (id === 'today') {
    return Array.from({ length: 24 }, (_, h) => ({
      from: from + h * 3_600_000,
      to: from + (h + 1) * 3_600_000,
      label: h % 6 === 0 ? `${h}시` : '',
      minutes: 0,
    }));
  }
  const days = id === 'week' ? 7 : Math.round((startOfDay(now) - from) / DAY_MS) + 1;
  return Array.from({ length: days }, (_, i) => {
    const start = startOfDay(from + i * DAY_MS + 3_600_000);
    const d = new Date(start);
    const label =
      id === 'week' ? DAY_NAMES[i] : i === 0 || d.getDate() % 5 === 0 ? `${d.getDate()}` : '';
    return { from: start, to: start + DAY_MS, label, minutes: 0, future: start > now };
  });
}

function top(map, n) {
  return [...map.values()].sort((a, b) => b.ms - a.ms || b.plays - a.plays).slice(0, n);
}

/** Days in a row (ending today or yesterday) with at least one play. */
export function streak(all, now = Date.now()) {
  const days = new Set(all.map((p) => startOfDay(p.at)));
  let day = startOfDay(now);
  if (!days.has(day)) day -= DAY_MS;
  let n = 0;
  while (days.has(day)) {
    n++;
    day = startOfDay(day - DAY_MS + 3_600_000);
  }
  return n;
}

/** Everything the stats screen shows for one period. */
export function computeStats(all, id, now = Date.now()) {
  const [from, to] = periodRange(id, now);
  const list = all.filter((p) => p.at >= from && p.at < to);
  const bars = buckets(id, from, now);
  const byHour = Array(24).fill(0);
  const tracks = new Map();
  const artists = new Map();
  let ms = 0;
  for (const p of list) {
    ms += p.dur;
    const bar = bars.find((b) => p.at >= b.from && p.at < b.to);
    if (bar) bar.minutes += p.dur / 60000;
    byHour[new Date(p.at).getHours()] += p.dur / 60000;
    const t = tracks.get(p.id) || { ...p, plays: 0, ms: 0 };
    t.plays++;
    t.ms += p.dur;
    tracks.set(p.id, t);
    const key = p.artistId || p.artistName;
    const a = artists.get(key) || {
      id: p.artistId,
      name: p.artistName,
      image: p.image,
      plays: 0,
      ms: 0,
    };
    a.plays++;
    a.ms += p.dur;
    artists.set(key, a);
  }
  return {
    minutes: Math.round(ms / 60000),
    plays: list.length,
    uniqueTracks: tracks.size,
    uniqueArtists: artists.size,
    bars,
    byHour,
    topTracks: top(tracks, 10),
    topArtists: top(artists, 10),
    recent: list.slice(0, 30),
    streak: streak(all, now),
    since: all.length ? all[all.length - 1].at : null,
  };
}

/** "1시간 25분" / "25분". */
export function minutesLabel(min) {
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}시간 ${min % 60}분` : `${h}시간`;
}
