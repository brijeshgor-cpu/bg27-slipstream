// Live race: the engine runs in a Web Worker; this module only renders its snapshots.
// Marker motion is interpolated from each car's *simulated* lap times, so the map always
// reflects the race state and can never influence it.

import { esc, tyre, circuitSvg, lapTime, teamDot } from './components.js';
import { COMPOUNDS } from '../sim/regulations.js';

const SPEEDS = [['Pause', 0], ['1×', 1], ['2×', 2], ['5×', 5], ['10×', 10]];
const DEFAULT_SPEED = 5;
const NEXT_EVENT_SPEED = 40;
let ctl = null;

export function mount(host, opts) {
  if (!ctl || ctl.key !== opts.key) {
    if (ctl?.worker) ctl.worker.terminate();
    ctl = createController(opts);
  }
  ctl.opts = opts;
  ctl.host = host;
  buildDom();
  ctl.lastFrame = performance.now();
  ctl.raf = requestAnimationFrame(frame);
}

/** Pause a running race (used by the game menu). Returns true if a race is on screen. */
export function pauseIfRunning() {
  const c = ctl;
  if (!c?.host || c.done || c.result && c.skip) return false;
  if (c.speed) c.prevSpeed = c.speed;
  c.speed = 0; c.nextEvent = false; c.skip = false;
  renderPanels(true);
  return true;
}

export function unmount() {
  if (ctl?.raf) cancelAnimationFrame(ctl.raf);
  if (ctl) { ctl.raf = null; ctl.host = null; }
}

function createController(opts) {
  const c = {
    key: opts.key, snaps: [], cum: {}, latest: -1, tau: 0, speed: DEFAULT_SPEED, prevSpeed: DEFAULT_SPEED, pending: false,
    events: [], shown: -1, flushed: 0, result: null, done: false, skip: false, nextEvent: false,
    pendingPit: {}, log: { positions: {}, laps: {}, events: [] }, players: [], dnfT: {},
    circuit: opts.circuit, rate: opts.circuit.baseLap / 20, teamOrder: null,
    commands: [], restoring: false, panel: 'map',
  };
  c.worker = new Worker(new URL('../sim/race-worker.js', import.meta.url), { type: 'module' });
  c.worker.onmessage = ({ data }) => onMessage(c, data);
  c.worker.onerror = (e) => console.error('Race worker error', e.message);
  const cfg = opts.makeConfig();
  c.totalLaps = cfg.laps ?? cfg.circuit.laps;
  c.drivers = Object.fromEntries(cfg.entries.map((e) => [e.driver.id, { name: e.driver.name, teamId: e.team.id, color: e.team.color, code: e.driver.id }]));
  c.players = cfg.entries.filter((e) => e.team.id === opts.playerTeamId).map((e) => e.driver.id);
  const resume = opts.resume;
  if (resume) {
    c.commands = resume.commands.slice();
    c.tau = resume.tau;
    c.speed = 0;
    c.restoring = true;
    c.worker.postMessage({ type: 'init', cfg, replay: { commands: resume.commands, upto: Math.max(resume.latest, ...resume.commands.map((x) => x.at)) } });
  } else {
    c.worker.postMessage({ type: 'init', cfg });
  }
  c.pending = true;
  return c;
}

function onMessage(c, data) {
  if (data.type === 'error') { console.error(data.message); return; }
  if (data.type === 'batch') {
    for (const it of data.items) ingest(c, it.snap, it.events, null);
    if (data.result) c.result = data.result;
    c.pending = false;
    return;
  }
  const snap = data.snap;
  if (data.type === 'snap') {
    ingest(c, snap, data.events, data.result);
    if (c.skip && !c.result) requestStep(c);
    reportProgress(c);
  } else if (data.type === 'ack') {
    if (data.applied) { c.commands.push(data.applied); reportProgress(c); }
    c.snaps[c.latest] = { ...c.snaps[c.latest], teamOrders: snap.teamOrders, cars: c.snaps[c.latest].cars.map((x) => ({ ...x, mode: snap.cars.find((y) => y.id === x.id)?.mode ?? x.mode })) };
    for (const e of data.events) { const ev = { ...e, lap: Math.max(0, c.shown) }; c.events.push(ev); c.log.events.push(ev); }
    renderPanels(true);
  }
}

function reportProgress(c) {
  if (c.result || !ctl?.opts?.onProgress || c !== ctl) return;
  ctl.opts.onProgress({ commands: c.commands, tau: c.tau, latest: c.latest });
}

function ingest(c, snap, events, result) {
  {
    c.pending = false;
    c.snaps[snap.lap] = snap;
    c.latest = snap.lap;
    for (const car of snap.cars) {
      if (!c.cum[car.id]) c.cum[car.id] = [];
      if (car.status === 'running') {
        c.cum[car.id][snap.lap] = car.t;
        if (snap.lap > 0) {
          (c.log.positions[car.id] ??= [])[snap.lap - 1] = car.pos;
          (c.log.laps[car.id] ??= [])[snap.lap - 1] = car.lastLap;
        }
      } else if (c.dnfT[car.id] == null) c.dnfT[car.id] = car.t;
      if (car.pitted && c.pendingPit[car.id]) delete c.pendingPit[car.id];
    }
    for (const e of events) { const ev = { ...e, lap: snap.lap }; c.events.push(ev); c.log.events.push(ev); }
    if (result) c.result = result;
  }
}

function requestStep(c) {
  if (c.pending || c.result) return;
  c.pending = true;
  c.worker.postMessage({ type: 'step' });
}

function leaderT(c, lap) {
  const s = c.snaps[lap];
  if (!s) return Infinity;
  const r = s.cars.find((x) => x.status === 'running');
  return r ? r.t : Infinity;
}

// ------------------------------------------------------------------ Frame loop
function frame(now) {
  const c = ctl;
  if (!c || !c.host) return;
  const dt = Math.min(0.1, (now - c.lastFrame) / 1000);
  c.lastFrame = now;
  const lastT = c.latest >= 0 ? leaderT(c, c.latest) : 0;

  if (c.skip) {
    c.tau = c.result ? finalT(c) : lastT;
  } else if (c.speed > 0 && c.latest >= 0) {
    const sp = c.nextEvent ? NEXT_EVENT_SPEED : c.speed;
    c.tau = Math.min(c.tau + dt * c.rate * sp, c.result ? finalT(c) : lastT);
  }
  if (!c.result && c.latest >= 0 && c.tau >= lastT - 0.05) requestStep(c);

  // Timing screen advances when the leader crosses the line.
  let shown = c.shown;
  while (c.snaps[shown + 1] && leaderT(c, shown + 1) <= c.tau + 1e-6) shown++;
  if (shown !== c.shown) { c.shown = shown; flushEvents(c); renderPanels(); }
  if (c.result && c.tau >= finalT(c) - 1e-6 && !c.done) { c.done = true; c.skip = false; renderPanels(true); }

  drawCars(c);
  c.raf = requestAnimationFrame(frame);
}

function finalT(c) {
  const s = c.snaps[c.totalLaps];
  if (!s) return Infinity;
  return Math.max(...s.cars.filter((x) => x.status === 'running').map((x) => x.t));
}

function flushEvents(c) {
  const fresh = c.events.slice(c.flushed).filter((e) => e.lap <= c.shown);
  c.flushed += fresh.length;
  if (fresh.some((e) => tickerWorthy(c, e))) renderTicker(c, true);
  const feed = c.host?.querySelector('[data-feed]');
  if (feed) {
    for (const e of fresh) {
      if (e.minor && !c.players.includes(e.car)) continue;
      feed.insertAdjacentHTML('afterbegin', eventHtml(c, e));
    }
  }
  if (c.skip || c.restoring) { c.restoring = false; return; }
  const pauseWorthy = fresh.some((e) => e.type !== 'chequered_flag' && (
    ['safety_car', 'vsc', 'red_flag'].includes(e.type)
    || (e.type === 'engineer' && e.significant)
    || (e.significant && (c.players.includes(e.car) || e.type === 'team_orders'))));
  if (pauseWorthy && (ctl.opts.settings.autoPause || c.nextEvent)) {
    c.nextEvent = false;
    if (ctl.opts.settings.autoPause) { c.prevSpeed = c.speed || c.prevSpeed; c.speed = 0; }
    renderPanels(true);
  }
}

function eventHtml(c, e, { compact = false } = {}) {
  const cls = e.type === 'engineer' ? 'eng' : ['race_control', 'penalty', 'safety_car', 'vsc', 'red_flag', 'safety_car_in', 'vsc_end'].includes(e.type) ? 'rc' : '';
  const mine = c.players.includes(e.car);
  const idx = c.events.indexOf(e);
  const accept = !compact && e.type === 'engineer' && e.compound && mine && !e.handled && !c.done
    ? `<div class="actions"><button class="btn small primary" data-live="accept" data-ev="${idx}" data-driver="${e.car}" data-arg="${e.compound}">Box for ${COMPOUNDS[e.compound].name}</button><button class="btn small ghost" data-live="dismiss" data-ev="${idx}">Stay out</button></div>` : '';
  const tag = EV_TAG[e.type] ?? (e.type === 'incident' && e.kind ? 'INCIDENT' : null);
  return `<div class="ev ${cls} t-${e.type} ${e.significant || mine ? 'sig' : ''} ${mine ? 'mine' : ''}" data-evi="${idx}"><span class="l">L${e.lap}</span><span>${tag ? `<span class="evtag">${tag}</span>` : ''}<span class="m">${esc(e.message)}</span>${e.quote ? `<span class="radio-q">${esc(e.quote)}</span>` : ''}${e.facts?.length && !compact ? `<span class="radio-f">${e.facts.map((f) => `<span>${esc(f)}</span>`).join('')}</span>` : ''}${accept}</span></div>`;
}

const EV_TAG = {
  overtake: 'PASS', incident: 'INCIDENT', retirement: 'OUT', pit: 'PIT', safety_car: 'SAFETY CAR', vsc: 'VSC',
  red_flag: 'RED FLAG', penalty: 'PENALTY', engineer: 'RADIO', weather: 'WEATHER', team_orders: 'ORDERS',
  race_control: 'RACE CONTROL', chequered_flag: 'FINISH', safety_car_in: 'GREEN', vsc_end: 'GREEN',
};
const BIG = ['safety_car', 'vsc', 'red_flag', 'safety_car_in', 'vsc_end', 'weather', 'retirement', 'chequered_flag', 'team_orders'];
const involvesMe = (c, e) => c.players.includes(e.car) || c.players.includes(e.on);
function tickerWorthy(c, e) {
  if (e.minor && !involvesMe(c, e)) return false;
  if (BIG.includes(e.type) || e.type === 'penalty' || e.type === 'overtake') return true;
  return involvesMe(c, e);
}

/** The news strip in the top bar: the latest message that matters (tap for all messages). */
/** Track tab: the latest race events in full, newest first, beside the map. */
function renderMapFeed(c) {
  const el = c.host?.querySelector('[data-mapfeed]');
  if (!el) return;
  const list = c.events.slice(0, c.flushed).filter((e) => tickerWorthy(c, e)).slice(-8).reverse();
  el.innerHTML = list.length ? list.map((e) => eventHtml(c, e, { compact: true })).join('') : '<p class="muted">What happens in the race appears here.</p>';
}

function renderTicker(c, fresh = false) {
  const el = c.host?.querySelector('[data-ticker]');
  if (!el) return;
  const list = c.events.slice(0, c.flushed).filter((e) => tickerWorthy(c, e)).slice(-1);
  if (!list.length) { el.innerHTML = '<div class="ev muted"><span class="l"></span><span class="m">News from the race appears here.</span></div>'; return; }
  renderMapFeed(c);
  el.innerHTML = list.map((e, i) => eventHtml(c, e).replace('class="ev ', `class="ev ${i ? 'old ' : ''}${!i && fresh && (involvesMe(c, e) || BIG.includes(e.type)) ? 'hot ' : ''}`)).join('');
  fitPanel(c);
}

// ------------------------------------------------------------------ Map
function drawCars(c) {
  const svg = c.host?.querySelector('#live-map');
  if (!svg) return;
  if (!c.pathLen) {
    c.path = svg.querySelector('.track');
    c.pathLen = c.path.getTotalLength();
    const p0 = c.path.getPointAtLength(0);
    const p1 = c.path.getPointAtLength(2);
    const nx = -(p1.y - p0.y), ny = p1.x - p0.x, n = Math.hypot(nx, ny) || 1;
    svg.querySelector('.sf-mark').innerHTML = `<line class="sf" x1="${p0.x + (nx / n) * 7}" y1="${p0.y + (ny / n) * 7}" x2="${p0.x - (nx / n) * 7}" y2="${p0.y - (ny / n) * 7}"/>`;
    const g = svg.querySelector('.cars');
    const ids = Object.keys(c.drivers).sort((a, b) => (c.players.includes(a) ? 1 : 0) - (c.players.includes(b) ? 1 : 0));
    g.innerHTML = ids.map((id) => {
      const me = c.players.includes(id);
      return `<g data-car="${id}"><g class="lead-mk"><circle class="lead-ring" r="8.5"/><text class="lead-lbl" x="-10" y="-8" text-anchor="end">P1 ${esc(id)}</text></g><circle class="car ${me ? 'me' : ''}" r="${me ? 5.2 : 4.2}" fill="${esc(c.drivers[id].color)}"/>${me ? `<text class="lbl" x="7" y="-6">${esc(id)}</text>` : ''}</g>`;
    }).join('');
    c.markers = Object.fromEntries(ids.map((id) => [id, g.querySelector(`[data-car="${id}"]`)]));
  }
  let lead = null, leadD = -Infinity;
  for (const id of Object.keys(c.drivers)) {
    const m = c.markers[id];
    const cum = c.cum[id];
    if (!cum || cum[0] == null) { m.style.display = 'none'; continue; }
    if (c.dnfT[id] != null && c.tau > c.dnfT[id]) { m.style.display = 'none'; continue; }
    let d;
    if (c.tau < cum[0]) d = (c.tau - cum[0]) / c.circuit.baseLap;
    else {
      let k = 1;
      while (cum[k] != null && cum[k] <= c.tau) k++;
      d = cum[k] == null ? k - 1 : (k - 1) + (c.tau - cum[k - 1]) / (cum[k] - cum[k - 1]);
    }
    if (d > leadD) { leadD = d; lead = id; }
    const frac = ((d % 1) + 1) % 1;
    const pt = c.path.getPointAtLength(frac * c.pathLen);
    m.style.display = '';
    m.setAttribute('transform', `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
  }
  // Race leader (furthest round the track): gold ring and label, drawn on top.
  if (lead !== c.leadOnMap) {
    if (c.leadOnMap) c.markers[c.leadOnMap]?.classList.remove('leader');
    const m = c.markers[lead];
    if (m) { m.classList.add('leader'); m.parentNode.appendChild(m); }
    c.leadOnMap = lead;
  }
}

// ------------------------------------------------------------------ Panels
function buildDom() {
  const c = ctl;
  c.pathLen = 0;
  const tab = (k, l) => `<button data-live="panel" data-arg="${k}" aria-pressed="${c.panel === k}">${l}</button>`;
  c.host.innerHTML = `
  <div class="stack race-screen">
    ${c.opts?.coachHtml ?? ''}
    <section class="section race-hud">
      <div class="hud-row">
        <div class="hud-lap"><span class="eyebrow">Lap</span><span class="lap" data-lap>—</span><span class="lap-prog"><i data-lapbar></i></span></div>
        <div class="speed" data-speed></div>
      </div>
      <div data-flag></div>
      <div class="hud-row hud-row2"><div class="ticker" data-ticker data-live="panel" data-arg="feed" aria-live="polite" title="Tap to see all race messages"></div><div data-weather class="hud-weather"></div></div>
    </section>
    <div class="race-main">
      <div class="stack driver-cards" data-drivers></div>
      <section class="section race-panel" data-panel="${c.panel}">
        <div class="seg panel-tabs" role="tablist">${tab('map', 'Track')}${tab('timing', 'Timing')}${tab('feed', 'Radio')}${tab('orders', 'Orders')}</div>
        <div class="rp-box">
        <div class="rp rp-map"><div class="map-side">${circuitSvg(c.circuit, { id: 'live-map' })}</div>
          <div class="map-news"><div class="map-lead" data-maplead></div><div class="map-feed" data-mapfeed aria-live="polite"></div></div></div>
        <div class="rp rp-timing"><table class="timing">
          <thead><tr><th></th><th>Driver</th><th class="r hide-s">Gap</th><th class="r" title="Gap to the car in front">Int</th><th class="r">Tyre</th><th class="r" title="Laps on these tyres">Age</th><th class="r" title="Tyre life left">Life</th></tr></thead><tbody data-timing></tbody></table>
          <p class="muted" style="font-size:12px;margin:8px 6px 4px">Int: gap to the car in front. <span class="hide-s-inline">Gap: behind the leader. </span>Age: laps on the current tyres. Life: tyre life left (amber below 25%, red when past their best).</p></div>
        <div class="rp rp-feed"><div class="feed" data-feed></div></div>
        <div class="rp rp-orders" data-orders></div>
        </div>
      </section>
    </div>
  </div>`;
  // Restore feed on re-mount.
  const feed = c.host.querySelector('[data-feed]');
  feed.innerHTML = c.events.slice(0, c.flushed).filter((e) => !e.minor || c.players.includes(e.car)).reverse().map((e) => eventHtml(c, e)).join('');
  c.host.addEventListener('click', onClick);
  if (!c.onResize) { c.onResize = () => fitPanel(c); window.addEventListener('resize', c.onResize); }
  renderTicker(c);
  renderPanels(true);
}

function renderPanels(force) {
  const c = ctl;
  if (!c?.host) return;
  const snap = c.snaps[Math.max(0, c.shown)] ?? c.snaps[0];
  const q = (sel) => c.host.querySelector(sel);
  if (!snap) return;
  const lapNow = Math.min(c.totalLaps, (c.shown < 0 ? 0 : c.shown) + 1);
  q('[data-lapbar]').style.width = `${Math.round(((c.done ? c.totalLaps : Math.max(0, c.shown)) / c.totalLaps) * 100)}%`;
  q('[data-lap]').innerHTML = c.done ? `${c.totalLaps}<span class="muted" style="font-size:16px">/${c.totalLaps}</span>` : `${lapNow}<span class="muted" style="font-size:16px">/${c.totalLaps}</span>`;

  const w = snap.wetness;
  const fc = snap.forecast ?? [];
  q('[data-weather]').innerHTML = `
    <span class="badge ${w > 0.05 ? 'wx-wet' : 'wx-dry'}">${w > 0.05 ? 'Wet' : 'Dry'}${w > 0.05 ? ` ${Math.round(w * 100)}%` : ''}</span>
    <span class="muted">${Math.round(snap.trackTemp)}°</span>
    ${fc.length ? `<div class="forecast" title="Chance of rain over the next 10 laps" style="width:44px;height:18px">${fc.map((p) => `<i style="height:${Math.max(8, p * 100)}%;opacity:${0.25 + p * 0.75}"></i>`).join('')}</div>` : ''}`;

  let flag = '';
  if (c.done) flag = '<div class="flag-banner CHEQ">CHEQUERED FLAG</div>';
  else if (snap.neutral === 'SC') flag = '<div class="flag-banner SC">SAFETY CAR</div>';
  else if (snap.neutral === 'VSC') flag = '<div class="flag-banner VSC">VIRTUAL SAFETY CAR</div>';
  if (c.events.slice(0, c.flushed).some((e) => e.type === 'red_flag' && e.lap === c.shown)) flag = '<div class="flag-banner RED">RED FLAG</div>';
  q('[data-flag]').innerHTML = flag;

  q('[data-speed]').innerHTML = c.done
    ? '<button class="btn primary" data-live="results">View results</button>'
    : `<div class="seg">${SPEEDS.map(([l, v]) => `<button data-live="speed" data-arg="${v}" aria-pressed="${!c.nextEvent && !c.skip && c.speed === v}" class="${v === 0 ? 'on-accent' : ''}" ${v === 0 ? 'aria-label="Pause" title="Pause"' : ''}>${v === 0 ? '❚❚' : l}</button>`).join('')}<button data-live="next" class="sp-next" aria-pressed="${c.nextEvent}" title="Fast-forward to the next thing that matters">Next</button><button data-live="skip" class="sp-end" aria-pressed="${c.skip}" title="Simulate to the end of the race">End</button></div>`;

  // Timing
  const running = snap.cars.filter((x) => x.status === 'running');
  const ld = running[0];
  if (ld) {
    const second = running[1];
    const mine = c.players.includes(ld.id);
    q('[data-maplead]').innerHTML = `<span class="ml-k">P1</span> ${teamDot({ color: c.drivers[ld.id].color })}<b class="${mine ? 'accent' : ''}" title="Race leader">${esc(sur(c, ld.id))}</b>${second && snap.lap > 0 ? ` <span class="muted" title="Gap to ${esc(c.drivers[second.id].name)} in P2">${second.lapsDown ? '+1 lap' : `+${second.gap.toFixed(1)}s`}</span>` : ''}`;
  }
  const out = snap.cars.filter((x) => x.status !== 'running' && (c.dnfT[x.id] ?? 0) <= c.tau);
  const fl = running.reduce((m, y) => (y.bestLap && (!m || y.bestLap < m.bestLap) ? y : m), null);
  q('[data-timing]').innerHTML = running.map((x, i) => {
    const me = c.players.includes(x.id);
    const pend = c.pendingPit[x.id];
    const gap = i === 0 ? (snap.lap === 0 ? 'Grid' : 'Leader') : x.lapsDown ? `+${x.lapsDown} lap${x.lapsDown > 1 ? 's' : ''}` : `+${x.gap.toFixed(1)}`;
    const int = i === 0 ? (snap.lap === 0 ? '' : 'Leader') : x.lapsDown ? `+${x.lapsDown}L` : `+${x.interval.toFixed(1)}`;
    const close = i > 0 && !x.lapsDown && x.interval < 1 && !snap.neutral && snap.lap > 0;
    return `<tr class="${me ? 'me' : ''}"><td style="width:24px"><b class="tp${x.pos <= 3 ? ` p${x.pos}` : ''}">${x.pos}</b></td>
      <td class="code">${teamDot({ color: c.drivers[x.id].color })}${esc(x.id)}${x.pitted ? ' <span class="badge">PIT</span>' : ''}${pend ? ' <span class="badge red">BOX</span>' : ''}${x.penalty ? ` <span class="badge bad">+${x.penalty}s</span>` : ''}${fl && fl.id === x.id && snap.lap > 1 ? ' <span class="badge fl" title="Fastest lap">FL</span>' : ''}</td>
      <td class="r hide-s">${gap}</td><td class="r ${close ? 'close' : ''}">${int}</td>
      <td class="r">${tyre(x.compound)}</td><td class="r muted" style="width:26px">${x.tyreAge}</td>${lifeCell(x.wear)}</tr>`;
  }).join('') + out.map((x) => `<tr class="out ${c.players.includes(x.id) ? 'me' : ''}"><td>—</td><td class="code">${esc(x.id)}</td><td class="r hide-s">OUT</td><td class="r">${esc(x.reason ?? '')}</td><td></td><td></td><td></td></tr>`).join('');

  // Driver cards
  const cards = q('[data-drivers]');
  if (force || !cards.dataset.lap || cards.dataset.lap !== String(c.shown)) {
    cards.dataset.lap = String(c.shown);
    cards.innerHTML = c.players.map((id) => driverCard(c, snap, id)).join('');
    q('[data-orders]').innerHTML = teamOrdersCard(c, snap);
    const o = snap.teamOrders?.[c.drivers[c.players[0]]?.teamId] ?? null;
    q('[data-live="panel"][data-arg="orders"]').textContent = o ? `Orders: ${o === 'hold' ? 'Hold' : 'Swap'}` : 'Orders';
    fitPanel(c);
  }
}

const MODE_HELP = {
  auto: 'Engineer manages the pace',
  push: 'Faster, but wears the tyres quicker',
  balanced: 'Normal race pace',
  conserve: 'Slower, makes the tyres last',
};
const sur = (c, id) => c.drivers[id]?.name.split(' ').slice(-1)[0] ?? id;

/** Gap to a rival now and how it changed over the last lap (+ = growing). */
function gapTrend(c, a, b) {
  const prev = c.snaps[c.shown - 1];
  const pa = prev?.cars.find((y) => y.id === a.id), pb = prev?.cars.find((y) => y.id === b.id);
  const now = Math.abs(a.t - b.t);
  const before = pa && pb && pa.status === 'running' && pb.status === 'running' ? Math.abs(pa.t - pb.t) : null;
  return { now, change: before == null ? 0 : now - before };
}

function driverCard(c, snap, id) {
  const x = snap.cars.find((y) => y.id === id);
  const d = c.drivers[id];
  if (!x || x.status !== 'running') {
    return `<section class="section dc dc-out" style="--team:${esc(d.color)}"><div class="dc-head"><span class="p">OUT</span><span class="nm"><b>${esc(sur(c, id))}</b><span class="muted">${esc(x?.reason ?? 'retired')}</span></span></div></section>`;
  }
  const running = snap.cars.filter((y) => y.status === 'running');
  const ahead = running[x.pos - 2];
  const behind = running[x.pos];
  const wear = Math.min(1.3, x.wear);
  const cmdMode = c.modes?.[id] ?? 'auto';
  const pend = c.pendingPit[id];
  const sel = c.pitChoice?.[id] ?? (snap.wetness > 0.25 ? 'I' : x.compound === 'H' ? 'M' : 'H');
  const nextLap = x.nextStop?.lap;
  const tyres = snap.wetness > 0.1 ? ['S', 'M', 'H', 'I', 'W'] : ['S', 'M', 'H', 'I'];
  const neutral = snap.neutral;
  const rel = (other, isAhead) => {
    if (!other) return isAhead ? '<b>Leading the race</b>' : '<span class="muted">Last on the road</span>';
    const g = gapTrend(c, x, other);
    if (other.lapsDown !== x.lapsDown && isAhead) return `<b>${esc(sur(c, other.id))}</b> <span class="muted">is a lap ahead</span>`;
    let trend = '';
    if (!neutral && Math.abs(g.change) >= 0.1) {
      const closing = g.change < 0;
      trend = isAhead
        ? (closing ? ` <span title="Change per lap" class="good-t">▼${Math.abs(g.change).toFixed(1)}</span>` : ` <span title="Change per lap" class="bad-t">▲${g.change.toFixed(1)}</span>`)
        : (closing ? ` <span title="Change per lap" class="bad-t">▼${Math.abs(g.change).toFixed(1)}</span>` : ` <span title="Change per lap" class="good-t">▲${g.change.toFixed(1)}</span>`);
    }
    const close = g.now < 1 && !neutral;
    const gap = close
      ? `<b class="num dc-gap ${isAhead ? 'atk' : 'def'}" title="${isAhead ? 'Within 1s: attack' : 'Within 1s: defend'}">${g.now.toFixed(1)}s</b>`
      : `<b class="num">${g.now.toFixed(1)}s</b>`;
    return `<b>${esc(sur(c, other.id))}</b> ${gap}${trend}`;
  };
  const toGo = nextLap ? Math.max(0, nextLap - snap.lap) : 0;
  // Safety car / VSC: a stop is cheaper. Where would the car rejoin if it boxed this lap?
  let scRow = '';
  if (neutral && !pend && !c.done && snap.lap < c.totalLaps - 2) {
    const full = c.circuit.pitLoss;
    const loss = full * (neutral === 'SC' ? 0.5 : 0.55);
    const lost = running.filter((y) => y.pos > x.pos && y.t - x.t < loss).length;
    const label = neutral === 'SC' ? 'Safety car' : 'VSC';
    scRow = `<div class="dc-sc ${lost ? 'cost' : 'free'}">
      <span title="Under the ${label} a stop costs ~${Math.round(loss)}s instead of ~${Math.round(full)}s"><b>${label}</b> stop ~${Math.round(loss)}s <span class="muted">(not ${Math.round(full)}s)</span> → <b>P${x.pos + lost}</b> ${lost ? `<span class="bad-t">−${lost}</span>` : '<span class="good-t">no loss</span>'}</span>
      <button class="btn small ${lost ? '' : 'primary'}" data-live="box" data-driver="${id}">Box ${tyre(sel)}</button></div>`;
  }
  const pitInfo = pend
    ? `<b class="accent">Boxing end of lap ${pend.lap}</b> for ${tyre(pend.compound)}`
    : nextLap ? `<span class="muted">Pit</span><button class="btn small nudge" data-live="plan" data-driver="${id}" data-arg="-1" aria-label="Pit a lap earlier">‹</button><b class="num" title="${toGo} laps to go">L${nextLap}</b><button class="btn small nudge" data-live="plan" data-driver="${id}" data-arg="1" aria-label="Pit a lap later">›</button>${x.nextStop.compound ? tyre(x.nextStop.compound) : ''}` : '<span class="muted">No stop planned</span>';
  return `<section class="section driver-card dc" style="--team:${esc(d.color)}">
    <div class="dc-head"><span class="p">P${x.pos}</span>
      <span class="nm"><b title="${esc(d.name)}">${esc(sur(c, id))}</b>${x.grid && x.grid !== x.pos ? `<span class="dc-gain ${x.grid > x.pos ? 'good-t' : 'bad-t'}" title="Started P${x.grid}">${x.grid > x.pos ? '▲' : '▼'}${Math.abs(x.grid - x.pos)}</span>` : ''}<span class="muted" title="Last lap">${lapTime(x.lastLap || null)}</span></span>
    </div>
    ${tyreRow(x, wear)}
    <div class="dc-rel">
      <div><span class="dc-k ahead" title="Car ahead">▲</span>${rel(ahead, true)}</div>
      <div><span class="dc-k behind" title="Car behind">▼</span>${rel(behind, false)}</div>
    </div>
    ${scRow ? '' : `<div class="seg dc-pace">${[['auto', 'Auto'], ['push', 'Push'], ['balanced', 'Normal'], ['conserve', 'Save']].map(([m, l]) => `<button class="mode-${m}" data-live="mode" data-driver="${id}" data-arg="${m}" aria-pressed="${cmdMode === m}" title="${MODE_HELP[m]}">${l}</button>`).join('')}</div>`}
    ${scRow}
    <div class="dc-pit">
      <span class="pl">${pitInfo}</span>
      ${pend ? '' : `<span class="dc-box"><span class="seg tyres">${tyres.map((t) => `<button class="tp-${t}" data-live="tyre" data-driver="${id}" data-arg="${t}" aria-pressed="${sel === t}" title="Pit now for ${COMPOUNDS[t].name}${t === 'S' && x.freshSoft != null ? ` (${x.freshSoft ? `${x.freshSoft} new set${x.freshSoft > 1 ? 's' : ''} left` : 'no new sets left: a used set'})` : ''}">${t}${t === 'S' && x.freshSoft != null ? `<sup class="${x.freshSoft ? '' : 'none'}">${x.freshSoft}</sup>` : ''}</button>`).join('')}</span>
      <button class="btn small primary" data-live="box" data-driver="${id}" ${c.done || snap.lap >= c.totalLaps - 1 ? 'disabled' : ''}>Box</button></span>`}
    </div>
  </section>`;
}

/** Timing table cell: tyre life left as a small bar and %. */
function lifeCell(wear = 0) {
  const left = Math.max(0, 1 - wear);
  const cls = wear > 1 ? 'bad' : wear > 0.75 ? 'warn' : 'good';
  return `<td class="r life ${cls}" title="${Math.round(left * 100)}% of tyre life left"><span class="tw-bar ${cls}"><i style="width:${Math.round(left * 100)}%"></i></span><b class="${cls}-t">${wear > 1 ? 'Worn' : `${Math.round(left * 100)}%`}</b></td>`;
}

/** Tyre health: compound, laps on the set, life left and roughly how many laps that is. */
function tyreRow(x, wear) {
  const left = Math.max(0, 1 - wear);
  const cls = wear > 1 ? 'bad' : wear > 0.75 ? 'warn' : 'good';
  const perLap = x.tyreAge > 0 ? wear / x.tyreAge : 0;
  const more = perLap > 0 ? Math.floor(left / perLap) : null;
  const tail = wear > 1 ? '<b class="dc-tw-alert">Past their best: pit soon</b>'
    : `<b class="${cls}-t">${Math.round(left * 100)}% left</b>${more != null && x.tyreAge >= 2 ? `<span class="muted"> · ~${more} lap${more === 1 ? '' : 's'} more</span>` : ''}`;
  return `<div class="dc-tyres" title="${COMPOUNDS[x.compound].name} tyres: ${x.tyreAge} laps old, ${Math.round(Math.min(wear, 1.3) * 100)}% of their life used">
    ${tyre(x.compound)}<span>${COMPOUNDS[x.compound].name} · ${x.tyreAge} lap${x.tyreAge === 1 ? '' : 's'}</span>
    <span class="tw-bar ${cls}"><i style="width:${Math.round(left * 100)}%"></i></span>${tail}</div>`;
}

function teamOrdersCard(c, snap) {
  const o = snap.teamOrders?.[c.drivers[c.players[0]]?.teamId] ?? null;
  return `<div class="team-orders"><div class="seg">${[[null, 'Free'], ['hold', 'Hold'], ['swap', 'Swap']].map(([v, l]) => `<button data-live="order" data-arg="${v ?? ''}" aria-pressed="${(o ?? null) === v}">${l}</button>`).join('')}</div>
    <p class="muted"><b>Free:</b> both drivers race each other. <b>Hold:</b> keep the current order. <b>Swap:</b> the car behind is let through when it is faster.</p></div>`;
}

/** Phone and tablet: size the Track/Timing/Radio panel to the space left, so the race fits one screen. */
function fitPanel(c) {
  const panel = c.host?.querySelector('.race-panel');
  if (!panel) return;
  const box = panel.querySelector('.rp-box');
  if (window.innerWidth >= 1000) { box.style.height = ''; return; }
  const nav = document.querySelector('.nav');
  const navH = nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().height : 0;
  const top = box.getBoundingClientRect().top + window.scrollY;
  const h = Math.floor(window.innerHeight - navH - top - 16);
  box.style.height = `${Math.max(110, h)}px`;
}

function handled(c, el) {
  const i = Number(el.dataset.ev);
  if (c.events[i]) c.events[i].handled = true;
  c.host.querySelectorAll(`[data-evi="${i}"] .actions`).forEach((x) => x.remove());
}

function send(c, driverId, cmd) {
  c.worker.postMessage({ type: 'command', driverId, cmd });
}

function onClick(ev) {
  const el = ev.target.closest('[data-live]');
  if (!el) return;
  const c = ctl;
  const act = el.dataset.live;
  const id = el.dataset.driver;
  if (act === 'panel') {
    c.panel = el.dataset.arg;
    const panel = c.host.querySelector('.race-panel');
    panel.dataset.panel = c.panel;
    panel.querySelectorAll('[data-live="panel"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === c.panel)));
    if (c.panel === 'timing') {
      const box = panel.querySelector('.rp-timing');
      const me = box.querySelector('tr.me');
      if (me) box.scrollTop = Math.max(0, me.offsetTop - 60);
    }
    if (el.closest('[data-ticker]')) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  if (act === 'speed') { c.speed = Number(el.dataset.arg); c.nextEvent = false; c.skip = false; }
  else if (act === 'next') { c.nextEvent = true; c.speed = c.speed || c.prevSpeed || DEFAULT_SPEED; }
  else if (act === 'skip') { c.skip = true; c.nextEvent = false; requestStep(c); }
  else if (act === 'results') { ctl.opts.onFinish(c.result, c.log); return; }
  else if (act === 'mode') {
    c.modes = c.modes ?? {};
    c.modes[id] = el.dataset.arg;
    send(c, id, { mode: el.dataset.arg === 'auto' ? undefined : el.dataset.arg });
  } else if (act === 'tyre') { c.pitChoice = c.pitChoice ?? {}; c.pitChoice[id] = el.dataset.arg; }
  else if (act === 'box' || act === 'accept') {
    const snap = c.snaps[c.latest];
    const x = snap.cars.find((y) => y.id === id);
    const compound = act === 'accept' ? el.dataset.arg : (c.pitChoice?.[id] ?? (snap.wetness > 0.25 ? 'I' : x.compound === 'H' ? 'M' : 'H'));
    c.pendingPit[id] = { compound, lap: c.latest + 1 };
    send(c, id, { pitThisLap: true, nextCompound: compound });
    if (act === 'accept') { handled(c, el); if (c.speed === 0) c.speed = c.prevSpeed || DEFAULT_SPEED; }
  } else if (act === 'dismiss') { handled(c, el); if (c.speed === 0) c.speed = c.prevSpeed || DEFAULT_SPEED; renderPanels(true); return; }
  else if (act === 'plan') {
    const snap = c.snaps[c.latest];
    const x = snap.cars.find((y) => y.id === id);
    if (x?.nextStop) {
      const lap = Math.max(c.latest + 1, Math.min(c.totalLaps - 1, x.nextStop.lap + Number(el.dataset.arg)));
      x.nextStop = { ...x.nextStop, lap };
      send(c, id, { planLap: lap });
    }
  } else if (act === 'order') {
    send(c, c.players[0], { teamOrder: el.dataset.arg || null });
  }
  renderPanels(true);
}
