// Small render helpers and SVG components (strings). No framework.
import { COMPOUNDS } from '../sim/regulations.js';
import { circuitLayout } from '../data/layouts.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function lapTime(t) {
  if (t == null || !Number.isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(3).padStart(6, '0')}`;
}
export function raceTime(t) {
  if (t == null || !Number.isFinite(t)) return '—';
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}
export const gapStr = (g) => (g == null ? '—' : `+${g.toFixed(3)}`);
export const ordinal = (n) => (n == null ? '—' : `P${n}`);

export const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/></svg>',
  weekend: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>',
  factory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.1-.5-.5-2.1z"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.7 4.5 4.3"/></svg>',
  career: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 20h7"/></svg>',
  rain: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.5 1.5A3.5 3.5 0 0 1 17 15z"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  moon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  help: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/></svg>',
};

export const tyre = (c) => `<span class="tyre ${c}" title="${esc(COMPOUNDS[c]?.name ?? c)}">${c}</span>`;

/** Horizontal stint timeline. stints: [{compound, from, to}] */
export function stintTimeline(stints, totalLaps, { height = 26, labels = true } = {}) {
  const W = 300;
  const parts = stints.map((s) => {
    const x = (s.from / totalLaps) * W;
    const w = Math.max(1, ((s.to - s.from) / totalLaps) * W - 2);
    return `<rect x="${x.toFixed(1)}" y="5" width="${w.toFixed(1)}" height="${height - 10}" rx="4" fill="var(--tyre-${s.compound})" opacity="0.9"/>`
      + (labels && w > 22 ? `<text class="stint-label" x="${(x + 6).toFixed(1)}" y="${height / 2 + 3.5}" fill="#111">${s.compound} ${s.to - s.from}</text>` : '');
  }).join('');
  return `<svg class="stints" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" role="img" aria-label="Tyre stints">${parts}</svg>`;
}

/** Plan -> stints for a strategy option. */
export function planStints(option, totalLaps) {
  const out = [];
  let from = 0;
  let comp = option.startCompound ?? option.seq[0];
  for (const st of option.stops) { out.push({ compound: comp, from, to: st.lap }); from = st.lap; comp = st.compound; }
  out.push({ compound: comp, from, to: totalLaps });
  return out;
}

export function circuitSvg(circuit, { cls = '', id = '' } = {}) {
  const L = circuitLayout(circuit);
  return `<svg class="circuit ${cls}" ${id ? `id="${id}"` : ''} viewBox="${L.viewBox}" role="img" aria-label="${esc(circuit.name)} layout">
    <path class="track" d="${L.d}"/><path class="track-inner" d="${L.d}"/>
    <g class="sf-mark"></g><g class="cars"></g></svg>`;
}

/** Simple multi-line chart. series: [{color, points:[[x,y]], width}] ; invertY for positions */
export function lineChart(series, { w = 600, h = 220, xMax, yMin, yMax, invertY = false, yTicks = [] } = {}) {
  const pad = { l: 34, r: 8, t: 8, b: 20 };
  const X = (x) => pad.l + (x / xMax) * (w - pad.l - pad.r);
  const Y = (y) => {
    const f = (y - yMin) / (yMax - yMin || 1);
    return pad.t + (invertY ? f : 1 - f) * (h - pad.t - pad.b);
  };
  const lines = series.map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="${s.width ?? 1.6}" stroke-linejoin="round" opacity="${s.opacity ?? 1}" points="${s.points.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}"/>`).join('');
  const ticks = yTicks.map((t) => `<line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(t.v)}" y2="${Y(t.v)}"/><text x="2" y="${Y(t.v) + 3}">${esc(t.label)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}">${ticks}${lines}<text x="${pad.l}" y="${h - 4}">Lap 1</text><text x="${w - pad.r - 30}" y="${h - 4}">Lap ${xMax}</text></svg>`;
}

export function attrBar(label, v, { max = 100, min = 60, note = '' } = {}) {
  const pct = Math.max(2, Math.min(100, ((v - min) / (max - min)) * 100));
  const cls = v >= 88 ? 'good' : v >= 80 ? '' : v >= 74 ? 'warn' : 'bad';
  return `<div class="attr"><span>${esc(label)}${note}</span><span class="r num" style="text-align:right">${Math.round(v)}</span><div class="bar ${cls}"><i style="width:${pct}%"></i></div></div>`;
}

export function teamDot(team) {
  return `<span class="teambar" style="background:${esc(team?.color ?? '#888')}"></span>`;
}

export const money = (x) => `${x < 0 ? '−' : ''}$${Math.abs(x).toFixed(Math.abs(x) >= 100 ? 0 : 1)}M`;

/** Horizontal meter: used / limit, with an optional committed segment. */
export function meter(used, limit, { committed = 0, label = '' } = {}) {
  const u = Math.max(0, Math.min(100, used / limit * 100));
  const c = Math.max(0, Math.min(100 - u, committed / limit * 100));
  return `<div class="meter" role="img" aria-label="${esc(label)}"><i class="used" style="width:${u}%"></i><i class="committed" style="width:${c}%"></i></div>`;
}

/** Signed attribute change, e.g. +1.4 / −0.3. */
export const delta = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
