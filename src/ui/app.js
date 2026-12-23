// SLIPSTREAM app shell: hash router, five sections, delegated actions.
import { APP_VERSION, updatedLabel } from '../version.js';
import { state, save, flush, init, playerTeam, touchWorld } from './store.js';
import { ICONS, esc } from './components.js';
import * as onboarding from './views/onboarding.js';
import * as home from './views/home.js';
import * as weekend from './views/weekend.js';
import * as factory from './views/factory.js';
import * as team from './views/team.js';
import * as career from './views/career.js';
import * as help from './views/help.js';
import { dismissCoach, hideAllCoach } from './coach.js';
import { openMenu } from './menu.js';
import { pauseIfRunning } from './live-race.js';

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
  const bar = document.querySelector('.top-actions');
  if (bar) bar.outerHTML = topActions(route());
}

function route() {
  const name = (location.hash.replace('#/', '') || 'home').split('/')[0];
  if (name === 'help') return 'help';
  return SECTIONS.find((s) => s[0] === name) ? name : 'home';
}

/** The theme actually showing: 'system' resolves to the phone's setting. */
const effectiveTheme = () => {
  const t = state.settings.theme ?? 'dark';
  if (t !== 'system') return t;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
};

function topActions(name) {
  const light = effectiveTheme() === 'light';
  const menu = state.career ? `<button class="icon-btn" data-global="menu" aria-label="Menu: save or exit" title="Menu: save or exit">${ICONS.menu}</button>` : '';
  return `<div class="top-actions">
    <button class="icon-btn" data-global="theme" aria-label="Switch to ${light ? 'dark' : 'light'} mode" title="Switch to ${light ? 'dark' : 'light'} mode">${light ? ICONS.moon : ICONS.sun}</button>
    <a class="icon-btn" href="#/${name === 'help' ? 'home' : 'help'}" aria-label="Help" title="Help" ${name === 'help' ? 'aria-current="page"' : ''}>${ICONS.help}</a>
    ${menu}
  </div>`;
}

// Global top-bar actions (work on every screen, before any view's own actions).
const GLOBAL = {
  menu: () => {
    const racing = pauseIfRunning();
    openMenu({
      racing,
      onExit: () => { location.hash = '#/home'; render(); },
      onSlots: () => { career.openTab('saves'); if (location.hash === '#/career') render(); else location.hash = '#/career'; },
    });
  },
  coach: (el) => { dismissCoach(el.dataset.arg); save(); },
  coachOff: () => { hideAllCoach(); save(); },
  theme: () => {
    state.settings.theme = effectiveTheme() === 'light' ? 'dark' : 'light';
    applyTheme();
    save();
    if (current === career) renderMain(); // keep the Appearance control in step
  },
};

export function navigate(name) {
  if (location.hash !== `#/${name}`) location.hash = `#/${name}`;
  else render();
}

export function render() {
  const root = document.getElementById('app');
  if (current?.unmount) current.unmount();
  const name = route();
  if (!state.career) {
    current = name === 'help' ? help : onboarding;
    root.innerHTML = `<div class="shell" style="padding-bottom:0"><header class="topbar"><div class="brand">SLIP<b>STREAM</b></div><div class="spacer"></div>${topActions(name)}</header><main id="main">${current.render()}</main><footer class="app-foot">Slipstream v${APP_VERSION} · Updated ${updatedLabel()} · © 2026 BG Studios. All rights reserved.</footer></div>`;
    current.mount?.(document.getElementById('main'));
    window.scrollTo(0, 0);
    return;
  }
  const view = name === 'help' ? help : SECTIONS.find((s) => s[0] === name)[2];
  current = view;
  const t = playerTeam();
  root.innerHTML = `<div class="shell" data-section="${name}">
    <header class="topbar">
      <div class="brand">SLIP<b>STREAM</b></div><div class="spacer"></div>
      <div class="team-chip"><span class="sw" style="background:${esc(t.color)}"></span><span>${esc(t.name)}</span></div>
      ${topActions(name)}
    </header>
    <nav class="nav" aria-label="Primary">${SECTIONS.map(([id, label]) => `<a href="#/${id}" ${id === name ? 'aria-current="page"' : ''}>${ICONS[id]}<span>${label}</span></a>`).join('')}</nav>
    <main id="main">${view.render()}</main>
    <footer class="app-foot">Slipstream v${APP_VERSION} · Updated ${updatedLabel()} · © 2026 BG Studios. All rights reserved.</footer>
  </div>`;
  view.mount?.(document.getElementById('main'));
  window.scrollTo(0, 0);
}

// Delegated actions: <button data-act="name" data-arg="...">
document.addEventListener('click', (ev) => {
  const g = ev.target.closest('[data-global]');
  if (g && GLOBAL[g.dataset.global]) { ev.preventDefault(); GLOBAL[g.dataset.global](g, ev); return; }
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
  if (!state.career || current === onboarding) {
    // Re-render the start screen in place (e.g. picking a team) without jumping to the top.
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
    return;
  }
  const main = document.getElementById('main');
  if (!main) { render(); return; }
  const y = window.scrollY;
  if (current?.unmount) current.unmount();
  main.innerHTML = current.render();
  window.scrollTo(0, y);
  current.mount?.(main); // a view may reset the scroll (e.g. a new weekend stage)
}

window.addEventListener('hashchange', render);
// 'Auto' theme: follow the phone when it switches between light and dark.
window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (state.settings.theme === 'system') applyTheme(); });
// Save immediately when the app is backgrounded (iOS may kill it without warning).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', () => { flush(); });

applyTheme();
init().then(() => { applyTheme(); render(); }, (e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="shell"><main id="main"><div class="notice bad">Could not open saved data: ${esc(e.message)}</div></main></div>`;
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
