// Game menu (top-bar button): save now, save slots, exit to the main menu.
// Opening it pauses a live race. The career also autosaves after every action.
import { state, flush, closeCareer, refreshSlots, playerTeam } from './store.js';
import { esc } from './components.js';

let host = null;
let onExit = null;
let onSlots = null;
let lastOpts = {};

const slotName = (id) => (id ?? '').replace('slot', 'Slot ');
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString();
};

/** opts: { onExit(), onSlots(), racing: bool } */
export function openMenu(opts) {
  onExit = opts.onExit;
  onSlots = opts.onSlots;
  lastOpts = opts;
  closeMenu();
  host = document.createElement('div');
  host.className = 'menu-overlay';
  host.innerHTML = body(opts, null);
  host.addEventListener('click', onClick);
  document.body.appendChild(host);
  document.addEventListener('keydown', onKey);
  host.querySelector('[data-menu="save"]')?.focus();
}

export function closeMenu() {
  if (!host) return;
  host.remove();
  host = null;
  document.removeEventListener('keydown', onKey);
}

const onKey = (e) => { if (e.key === 'Escape') closeMenu(); };

function body(opts, message) {
  const c = state.career;
  const t = playerTeam();
  const slot = state.slots.find((s) => s.id === state.settings.slot);
  return `<div class="menu-sheet" role="dialog" aria-modal="true" aria-label="Game menu">
    <div class="row between"><h2 style="margin:0">Menu</h2><button class="icon-btn" data-menu="close" aria-label="Close menu">✕</button></div>
    <div class="menu-career">
      <span class="sw" style="background:${esc(t?.color ?? '#888')}"></span>
      <div><b>${esc(t?.name ?? '')}</b><div class="muted" style="font-size:13px">Season ${c.season} · Round ${c.round} · ${slotName(state.settings.slot)}</div>
      <div class="muted" style="font-size:12px">${slot?.updated ? `Last saved ${when(slot.updated)}` : 'Not saved yet'} · saves automatically after every action</div></div>
    </div>
    ${opts.racing ? '<div class="notice" style="font-size:13px">Race paused. If you exit, it resumes from this lap next time.</div>' : ''}
    ${message ? `<div class="notice good-n" role="status">${message}</div>` : ''}
    <button class="btn primary block" data-menu="save">Save now</button>
    <button class="btn block" data-menu="slots">Save slots, export and import</button>
    <button class="btn block" data-menu="exit">Save and exit to main menu</button>
    <button class="btn ghost block" data-menu="close">Back to the game</button>
  </div>`;
}

async function onClick(ev) {
  if (ev.target === host) { closeMenu(); return; }
  const el = ev.target.closest('[data-menu]');
  if (!el) return;
  const act = el.dataset.menu;
  if (act === 'close') closeMenu();
  else if (act === 'save') {
    el.disabled = true;
    await flush();
    await refreshSlots();
    if (host) host.innerHTML = body(lastOpts, `Saved to ${slotName(state.settings.slot)}.`);
  } else if (act === 'slots') { closeMenu(); onSlots?.(); }
  else if (act === 'exit') {
    el.disabled = true;
    await closeCareer();
    await refreshSlots();
    closeMenu();
    onExit?.();
  }
}
