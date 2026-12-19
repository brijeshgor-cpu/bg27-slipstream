// Procedurally generated, original circuit outlines (SVG), deterministic per circuit id.
// Shape character follows the circuit profile: twisty circuits get many tight radius
// changes; power circuits get fewer, longer sweeps. Star-shaped construction (monotone
// angles) guarantees a simple closed loop.

import { createStream, hashString } from '../sim/rng.js';

const W = 320;
const H = 200;
const PAD = 16;

export function circuitLayout(circuit) {
  const rng = createStream(hashString(`layout:${circuit.id}`));
  const p = circuit.profile;
  const n = Math.round(9 + p.ls * 12 + p.br * 4);
  const amp = 0.22 + p.ls * 0.35;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rng.next() - 0.5) * (Math.PI / n) * 0.9;
    let r = 1 + (rng.next() - 0.5) * 2 * amp;
    // Long straights: occasionally pin two neighbours to the same radius.
    if (p.st > 0.3 && i > 0 && rng.next() < p.st) r = pts[i - 1].r * (0.97 + rng.next() * 0.06);
    pts.push({ a, r });
  }
  const stretchX = 1.35 + rng.next() * 0.35;
  let xy = pts.map(({ a, r }) => [Math.cos(a) * r * stretchX, Math.sin(a) * r]);
  // Rotate randomly for variety, then fit into the viewBox.
  const rot = rng.next() * Math.PI;
  xy = xy.map(([x, y]) => [x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)]);
  const xs = xy.map((q) => q[0]);
  const ys = xy.map((q) => q[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const s = Math.min((W - 2 * PAD) / (maxX - minX), (H - 2 * PAD) / (maxY - minY));
  const ox = (W - (maxX - minX) * s) / 2;
  const oy = (H - (maxY - minY) * s) / 2;
  const P = xy.map(([x, y]) => [ox + (x - minX) * s, oy + (y - minY) * s]);
  return { viewBox: `0 0 ${W} ${H}`, d: catmullRomClosed(P, 0.5) };
}

function catmullRomClosed(P, tension) {
  const n = P.length;
  const f = (v) => v.toFixed(1);
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) * tension / 3, p1[1] + (p2[1] - p0[1]) * tension / 3];
    const c2 = [p2[0] - (p3[0] - p1[0]) * tension / 3, p2[1] - (p3[1] - p1[1]) * tension / 3];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d} Z`;
}
