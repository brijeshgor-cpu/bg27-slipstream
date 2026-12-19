// SLIPSTREAM app shell: hash router, five sections, delegated actions.
import { state, save, flush, init, playerTeam, touchWorld } from './store.js';
import { ICONS, esc } from './components.js';
import * as onboarding from './views/onboarding.js';
import * as home from './views/home.js';
import * as weekend from './views/weekend.js';
import * as factory from './views/factory.js';
import * as team from './views/team.js';
import * as career from './views/career.js';

const SECTIONS = [
  ['home', 'Home', home],
  ['weekend', 'Weekend', weekend],
  ['factory', 'Factory', factory],
  ['team', 'Team', team],
  ['career', 'Career', career],
];

let current = null;

export function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme ?? 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#111214';
}

function route() {
  const name = (location.hash.replace('#/', '') || 'home').split('/')[0];
  return SECTIONS.find((s) => s[0] === name) ? name : 'home';
}

export function navigate(name) {
  if (location.hash !== `#/${name}`) location.hash = `#/${name}`;
  else render();
}

export function render() {
  const root = document.getElementById('app');
  if (current?.unmount) current.unmount();
  if (!state.career) {
    current = onboarding;
    root.innerHTML = `<div class="shell" style="padding-bottom:0"><header class="topbar"><div class="brand">SLIP<b>STREAM</b></div></header><main id="main">${onboarding.render()}</main></div>`;
    onboarding.mount?.(document.getElementById('main'));
    return;
  }
  const name = route();
  const view = SECTIONS.find((s) => s[0] === name)[2];
  current = view;
  const t = playerTeam();
  root.innerHTML = `<div class="shell">
    <header class="topbar">
      <div class="brand">SLIP<b>STREAM</b></div><div class="spacer"></div>
      <div class="team-chip"><span class="sw" style="background:${esc(t.color)}"></span><span>${esc(t.name)}</span></div>
    </header>
    <nav class="nav" aria-label="Primary">${SECTIONS.map(([id, label]) => `<a href="#/${id}" ${id === name ? 'aria-current="page"' : ''}>${ICONS[id]}<span>${label}</span></a>`).join('')}</nav>
    <main id="main">${view.render()}</main>
  </div>`;
  view.mount?.(document.getElementById('main'));
  window.scrollTo(0, 0);
}

// Delegated actions: <button data-act="name" data-arg="...">
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || !current?.actions) return;
  const fn = current.actions[el.dataset.act];
  if (!fn) return;
  ev.preventDefault();
  const rerender = fn(el, ev);
  if (rerender !== false) { touchWorld(); save(); renderMain(); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (!el || !current?.actions) return;
  const fn = current.actions[el.dataset.change];
  if (fn && fn(el, ev) !== false) { touchWorld(); save(); renderMain(); }
});

/** Re-render only the main content (keeps shell + scroll position). */
export function renderMain() {
  if (!state.career || current === onboarding) { render(); return; }
  const main = document.getElementById('main');
  if (!main) { render(); return; }
  const y = window.scrollY;
  if (current?.unmount) current.unmount();
  main.innerHTML = current.render();
  current.mount?.(main);
  window.scrollTo(0, y);
}

window.addEventListener('hashchange', render);
// Save immediately when the app is backgrounded (iOS may kill it without warning).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', () => { flush(); });

applyTheme();
init().then(render, (e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="shell"><main id="main"><div class="notice bad">Could not open saved data: ${esc(e.message)}</div></main></div>`;
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
