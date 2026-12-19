// Coach tips for new players: a short explanation the first time each screen appears.
// Each tip shows until it is dismissed ("Got it"); "Hide all tips" turns them off.
// Career > Saves can turn them back on. Dismissal is handled by app.js (data-global).
import { state } from './store.js';

export function coach(id, title, html) {
  const s = state.settings;
  if (s.coachOff || s.coachSeen?.[id]) return '';
  return `<aside class="coach" data-coach="${id}" role="note">
    <div class="coach-h"><span class="coach-badge">Tip</span><b>${title}</b></div>
    <div class="coach-b">${html}</div>
    <div class="coach-a"><button class="btn small primary" data-global="coach" data-arg="${id}">Got it</button><button class="btn small ghost" data-global="coachOff">Hide all tips</button></div>
  </aside>`;
}

export function dismissCoach(id) {
  state.settings.coachSeen = { ...(state.settings.coachSeen ?? {}), [id]: true };
  document.querySelectorAll(`[data-coach="${id}"]`).forEach((el) => el.remove());
}

export function hideAllCoach() {
  state.settings.coachOff = true;
  document.querySelectorAll('[data-coach]').forEach((el) => el.remove());
}

export function resetCoach() {
  state.settings.coachOff = false;
  state.settings.coachSeen = {};
}
