/**
 * Small HTML builders shared by the account, stats, friends and settings pages.
 * Every value from outside (song names, friend names, URLs) goes through esc().
 */
import { esc } from '../ui/render.js';

/** Gray square shown when a song has no artwork. */
export const NO_ART =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3Crect width='1' height='1' fill='%23888' fill-opacity='.25'/%3E%3C/svg%3E";

export const pageTitle = (title, sub = '') =>
  `<h1 class="pagetitle">${esc(title)}</h1>${sub ? `<p class="pagesub">${sub}</p>` : ''}`;

export const section = (title, body, { action = '' } = {}) =>
  `<div class="heading sep"><h2>${esc(title)}</h2>${action}</div>${body}`;

/** iOS-style segmented control. `onPick` is a JS expression with `$id` replaced by the id. */
export function segmented(options, current, onPick) {
  return `<div class="seg" role="tablist">${options
    .map(
      (o) =>
        `<button role="tab" class="${o.id === current ? 'on' : ''}" aria-selected="${o.id === current}" onclick="${onPick.replace('$id', o.id)}">${esc(o.label)}</button>`,
    )
    .join('')}</div>`;
}

/** Row of big numbers. items: [{ value, label }] */
export const statTiles = (items) =>
  `<div class="stattiles">${items
    .map((i) => `<div class="stattile"><b>${i.value}</b><small>${esc(i.label)}</small></div>`)
    .join('')}</div>`;

/** Vertical bar chart. bars: [{ minutes, label, future? }] */
export function barChart(bars, { unit = '분' } = {}) {
  const max = Math.max(1, ...bars.map((b) => b.minutes));
  return `<div class="bars" style="--n:${bars.length}">${bars
    .map(
      (b) =>
        `<div class="bar${b.future ? ' future' : ''}" title="${Math.round(b.minutes)}${unit}"><i style="--h:${((b.minutes / max) * 100).toFixed(1)}%"></i><span>${esc(b.label)}</span></div>`,
    )
    .join('')}</div>`;
}

/** 24 cells, darker = more listening. */
export function hourStrip(values) {
  const max = Math.max(1, ...values);
  return `<div class="hours">${values
    .map(
      (v, h) =>
        `<i style="--a:${(0.08 + (v / max) * 0.92).toFixed(2)}" title="${h}시 · ${Math.round(v)}분"></i>`,
    )
    .join(
      '',
    )}</div><div class="hourlabels"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>`;
}

/** Numbered list row with artwork. */
export function rankRow({ rank, image, title, sub, onclick = '', round = false, right = '' }) {
  return `<div class="rankrow${onclick ? ' tap' : ''}" ${onclick ? `onclick="${onclick}"` : ''}>${
    rank != null ? `<span class="rk">${rank}</span>` : ''
  }<img decoding="async" class="${round ? 'round' : ''}" src="${esc(image || NO_ART)}" alt="" loading="lazy"><span class="rt"><b>${esc(title)}</b><small>${sub}</small></span>${right}</div>`;
}

/** Inset grouped list (iOS Settings). rows are pre-built HTML. */
export const group = (rows, { title = '', foot = '' } = {}) =>
  `${title ? `<div class="grouptitle">${esc(title)}</div>` : ''}<div class="group">${rows.join('')}</div>${
    foot ? `<div class="groupfoot">${foot}</div>` : ''
  }`;

export const navRow = ({ icon = '', label, value = '', onclick, tone = '' }) =>
  `<button class="grow ${tone}" onclick="${onclick}">${icon ? `<i class="gicon">${icon}</i>` : ''}<span>${esc(label)}</span>${
    value ? `<em>${value}</em>` : ''
  }${tone ? '' : '<i class="chev"></i>'}</button>`;

export const toggleRow = ({ label, on, onclick, sub = '' }) =>
  `<div class="grow"><span>${esc(label)}${sub ? `<small>${sub}</small>` : ''}</span><button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" onclick="${onclick}"><i></i></button></div>`;

export const customRow = (inner) => `<div class="grow col">${inner}</div>`;

export const number = (n) => Number(n || 0).toLocaleString('ko-KR');
