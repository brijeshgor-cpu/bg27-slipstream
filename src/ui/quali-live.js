// Live qualifying playback. The session is already simulated (sim/qualifying.js): this only
// replays its stored segment results as a timing screen, so watching can never change the grid.
// Each car shows a banker lap, then its final best (one run per segment in sprint qualifying),
// in a fixed per-weekend order. Banker laps are presentation only.
import { esc, lapTime, teamDot } from './components.js';
import { driverById, teamById } from './store.js';

const STEP_MS = 320;
const SEG_PAUSE_MS = 2200;

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };
const surname = (id) => driverById(id)?.name.split(' ').slice(-1)[0] ?? id;

/** Build the step list from a stored qualifying result. */
export function buildTimeline(q, { seedKey, waves = 2 }) {
  const steps = [];
  q.segments.forEach((seg, si) => {
    const advance = q.segments[si + 1]?.times.length ?? null;
    const ids = seg.times.map((t) => t.id);
    const finalOf = Object.fromEntries(seg.times.map((t) => [t.id, t.time]));
    const incidents = q.events.filter((e) => e.session === seg.name);
    steps.push({ si, start: true });
    if (waves > 1) {
      const order = [...ids].sort((a, b) => hash(`${seedKey}${si}a${a}`) - hash(`${seedKey}${si}a${b}`));
      for (const id of order) {
        if (finalOf[id] == null) continue;
        steps.push({ si, id, time: finalOf[id] + 0.15 + hash(`${seedKey}${si}p${id}`) * 0.8 });
      }
    }
    const order = [...ids].sort((a, b) => hash(`${seedKey}${si}b${a}`) - hash(`${seedKey}${si}b${b}`));
    for (const id of order) {
      const inc = incidents.filter((e) => e.car === id);
      for (const e of inc) steps.push({ si, id, msg: e.message, incident: e.type });
      steps.push({ si, id, time: finalOf[id], final: true });
    }
    steps.push({ si, end: true, advance, order: ids, finalOf });
  });
  return steps;
}

let run = null;

export function stop() {
  if (run?.timer) clearTimeout(run.timer);
  run = null;
}

/**
 * Play the timeline into `host`. opts: { q, players, label, seedKey, waves, onDone }
 */
export function play(host, opts) {
  stop();
  const steps = buildTimeline(opts.q, opts);
  run = { host, opts, steps, i: 0, board: new Map(), seg: 0, feed: [], out: new Set(), timer: null, paused: false };
  host.innerHTML = `
    <section class="section stack ql">
      <div class="row between"><div><div class="eyebrow" style="margin:0">${esc(opts.label)} · live</div><div class="ql-seg" data-ql-seg></div></div>
        <button class="btn small ghost" data-ql="skip">Skip to result</button></div>
      <div class="ql-status" data-ql-status></div>
      <div class="ql-feed" data-ql-feed aria-live="polite"></div>
    </section>
    <section class="section" style="padding:12px 10px"><table class="timing ql-board"><tbody data-ql-board></tbody></table>
      <p class="muted" style="font-size:12px;margin:8px 4px 0">Red zone: knocked out if the session ended now.</p></section>`;
  host.querySelector('[data-ql="skip"]').addEventListener('click', () => finish());
  draw();
  tick();
}

function finish() {
  const r = run;
  if (!r) return;
  stop();
  r.opts.onDone?.();
}

function tick() {
  const r = run;
  if (!r) return;
  if (r.i >= r.steps.length) { finish(); return; }
  const st = r.steps[r.i++];
  let wait = STEP_MS;
  const segs = r.opts.q.segments;
  const segName = segs[st.si].name;
  if (st.start) {
    r.seg = st.si;
    r.board = new Map(segs[st.si].times.map((t) => [t.id, null]));
    r.order = null;
    say(`<b>${segName} under way.</b> ${segs[st.si + 1] ? `${segs[st.si].times.length - segs[st.si + 1].times.length} slowest will be knocked out.` : 'Top ten fight for pole.'}`, 'rc');
    wait = 600;
  } else if (st.msg) {
    say(esc(st.msg), r.opts.players.includes(st.id) ? 'bad' : 'rc');
    wait = 700;
  } else if (st.end) {
    r.order = st.order;
    const out = st.advance != null ? st.order.slice(st.advance) : [];
    out.forEach((id) => r.out.add(id));
    const mine = r.opts.players.map((id) => (out.includes(id) ? `<b class="accent">${esc(surname(id))} is out</b>` : st.advance != null ? `${esc(surname(id))} goes through` : null)).filter(Boolean);
    if (st.advance != null) say(`<b>${segName} over.</b> Out: ${out.map((id) => esc(surname(id))).join(', ')}.${mine.length ? ` ${mine.join(' · ')}.` : ''}`, 'end');
    else {
      const pole = st.order[0];
      say(`<b>Pole position: ${esc(driverById(pole).name)}</b>, ${lapTime(st.finalOf[pole])}.`, 'end');
    }
    wait = SEG_PAUSE_MS;
  } else if (st.time == null) {
    if (st.final && r.board.get(st.id) == null) say(`${esc(surname(st.id))}: no time set.`, r.opts.players.includes(st.id) ? 'bad' : '');
  } else {
    const prev = r.board.get(st.id);
    if (prev == null || st.time < prev) {
      const leader = bestTime(r);
      r.board.set(st.id, st.time);
      const pos = ranked(r).indexOf(st.id) + 1;
      const me = r.opts.players.includes(st.id);
      if (leader == null || st.time < leader) say(`${esc(surname(st.id))} goes fastest: ${lapTime(st.time)}`, me ? 'me' : '');
      else if (me) say(`${esc(surname(st.id))}: ${lapTime(st.time)}, P${pos}`, 'me');
      if (me) wait = 800;
    }
  }
  draw(st);
  r.timer = setTimeout(tick, wait);
}

function say(html, cls) {
  run.feed.unshift({ html, cls });
  run.feed.length = Math.min(run.feed.length, 4);
}

const bestTime = (r) => { let b = null; for (const v of r.board.values()) if (v != null && (b == null || v < b)) b = v; return b; };

function ranked(r) {
  if (r.order) return r.order;
  return [...r.board.keys()].sort((a, b) => {
    const x = r.board.get(a), y = r.board.get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return x - y;
  });
}

function draw(st) {
  const r = run;
  if (!r?.host?.isConnected) { stop(); return; }
  const q = (s) => r.host.querySelector(s);
  const segs = r.opts.q.segments;
  const seg = segs[r.seg];
  const advance = segs[r.seg + 1]?.times.length ?? null;
  const segSteps = r.steps.filter((x) => x.si === r.seg);
  const done = segSteps.indexOf(st) + 1;
  const frac = st?.end && st.si === r.seg ? 1 : Math.max(0, done / segSteps.length);
  q('[data-ql-seg]').innerHTML = `<span class="ql-name">${esc(seg.name)}</span><span class="ql-prog"><i style="width:${(frac * 100).toFixed(0)}%"></i></span>`;
  const order = ranked(r);
  const lead = bestTime(r);
  const flash = st && !st.start && !st.end ? st.id : null;
  q('[data-ql-board]').innerHTML = order.map((id, i) => {
    const t = r.board.get(id);
    const me = r.opts.players.includes(id);
    const danger = advance != null && i >= advance;
    return `<tr class="${me ? 'me' : ''} ${danger ? 'drop' : ''} ${flash === id ? 'flash' : ''}"><td style="width:26px"><b>${i + 1}</b></td>
      <td class="name">${teamDot(teamById(driverById(id).teamId))}${esc(driverById(id).name)}</td>
      <td class="r mono">${t == null ? '<span class="muted">—</span>' : i === 0 ? lapTime(t) : `+${(t - lead).toFixed(3)}`}</td></tr>`;
  }).join('');
  // Your drivers' situation in plain words.
  const cut = advance != null ? r.board.get(order[advance - 1]) : null;
  q('[data-ql-status]').innerHTML = r.opts.players.map((id) => {
    const pos = order.indexOf(id) + 1;
    const t = r.board.get(id);
    let txt;
    if (pos === 0) txt = r.out.has(id) ? 'knocked out' : '';
    else if (t == null) txt = 'no lap time yet';
    else if (advance == null) txt = pos === 1 ? '<b class="good-t">on provisional pole</b>' : `P${pos}, ${(t - lead).toFixed(3)}s off pole`;
    else if (pos > advance) txt = `<b class="accent">P${pos}: in the drop zone</b>${cut != null ? `, needs ${(t - cut + 0.001).toFixed(3)}s` : ''}`;
    else txt = `P${pos}: ${pos === advance ? 'on the bubble' : 'safe for now'}`;
    return `<div class="ql-me">${teamDot(teamById(driverById(id).teamId))}<b>${esc(surname(id))}</b> <span>${txt}</span></div>`;
  }).join('');
  q('[data-ql-feed]').innerHTML = r.feed.map((f, i) => `<div class="ql-msg ${f.cls ?? ''} ${i ? 'old' : ''}">${f.html}</div>`).join('');
}
