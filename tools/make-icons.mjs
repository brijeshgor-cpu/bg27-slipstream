import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
// App icon generator: node tools/make-icons.mjs (needs Playwright). Writes icons/*.
// scale: content scale for maskable safe zone; bg: full-bleed background
export const svg = ({ scale = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="30%" cy="22%" r="95%">
      <stop offset="0" stop-color="#2A2E34"/><stop offset=".55" stop-color="#16181B"/><stop offset="1" stop-color="#0B0C0E"/>
    </radialGradient>
    <linearGradient id="red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FF4560"/><stop offset="1" stop-color="#E0102E"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="14" result="b"/><feColorMatrix in="b" values="1 0 0 0 0  0 0.1 0 0 0  0 0 0.2 0 0  0 0 0 .55 0"/>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <!-- slipstream: speed lines trailing the S -->
    <g stroke="#F3F4F5" stroke-linecap="round" fill="none">
      <path d="M70 214 H150" stroke-width="14" opacity=".55"/>
      <path d="M96 252 H158" stroke-width="10" opacity=".35"/>
      <path d="M58 290 H138" stroke-width="14" opacity=".55"/>
      <path d="M100 328 H150" stroke-width="10" opacity=".3"/>
    </g>
    <g fill="none" stroke-width="94" stroke-linecap="butt">
      <g clip-path="url(#k1)"><path d="M372 128 C318 100, 196 104, 194 178 C192 250, 354 238, 354 322 C354 400, 232 418, 162 384" stroke="#F3F4F5"/><path d="M372 128 C318 100, 196 104, 194 178 C192 250, 354 238, 354 322 C354 400, 232 418, 162 384" stroke="#E0102E" stroke-dasharray="14 14"/></g>
      <g clip-path="url(#k2)"><path d="M372 128 C318 100, 196 104, 194 178 C192 250, 354 238, 354 322 C354 400, 232 418, 162 384" stroke="#F3F4F5"/><path d="M372 128 C318 100, 196 104, 194 178 C192 250, 354 238, 354 322 C354 400, 232 418, 162 384" stroke="#E0102E" stroke-dasharray="14 14"/></g>
    </g>
    <!-- the racing line: an S through a chicane -->
    <path filter="url(#glow)" d="M372 128 C318 100, 196 104, 194 178 C192 250, 354 238, 354 322 C354 400, 232 418, 162 384"
      fill="none" stroke="url(#red)" stroke-width="66" stroke-linecap="round"/>
    <!-- apex kerbs: red/white stripes on the outside of both corners -->
    <clipPath id="k1"><path d="M60 118 L172 118 L172 222 L60 222 Z"/></clipPath>
    <clipPath id="k2"><path d="M386 268 L470 268 L470 372 L386 372 Z"/></clipPath>
  </g>
</svg>`;
const b = await chromium.launch();
const p = await b.newPage();
const render = async (s, size, out) => {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<html><body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(s).toString('base64')}" width="${size}" height="${size}"></body></html>`);
  await p.waitForTimeout(100);
  await p.screenshot({ path: out, omitBackground: false });
};
const out = process.argv[2] ?? new URL('../icons', import.meta.url).pathname;
writeFileSync(`${out}/icon.svg`, svg());
await render(svg(), 512, `${out}/icon-512.png`);
await render(svg(), 192, `${out}/icon-192.png`);
await render(svg(), 180, `${out}/apple-touch-icon.png`);
await render(svg({ scale: 0.78 }), 512, `${out}/icon-maskable-512.png`);
await b.close();
