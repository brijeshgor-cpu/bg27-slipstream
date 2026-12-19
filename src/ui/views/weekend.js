import { state, save, getWorld, currentCircuit, teamById, driverById, completeRound } from '../store.js';
import {
  esc, lapTime, raceTime, gapStr, tyre, stintTimeline, planStints, lineChart, teamDot, ICONS,
} from '../components.js';
import {
  PROGRAMMES, SESSIONS, FORMATS, KINDS, practiceCount, kindLaps, runPractice, skipPractice, runQualifying,
  raceBriefing, raceConfig, finishRace, continueFrom, autoComplete, insights,
} from '../../sim/weekend-session.js';
import { COMPOUNDS } from '../../sim/regulations.js';
import { strategyReplay } from '../../sim/counterfactual.js';
import * as live from '../live-race.js';
import { navigate, renderMain } from '../app.js';

const ui = { programme: 'balanced' };
const STEP_LABEL = { FP1: 'FP1', FP2: 'FP2', FP3: 'FP3', SQ: 'SQ', SBRIEF: 'Brief', SPRINT: 'Sprint', SPOST: 'Res', Q: 'Quali', BRIEFING: 'Brief', RACE: 'Race', POST: 'Result' };
const STAGE_KIND = { SQ: 'sprint', SBRIEF: 'sprint', SPRINT: 'sprint', SPOST: 'sprint', Q: 'gp', BRIEFING: 'gp', RACE: 'gp', POST: 'gp' };
const QSTAGE = { gp: 'Q', sprint: 'SQ' };

const ws = () => state.career.weekend;
const W = () => getWorld();
const C = () => currentCircuit();
const myTeam = () => state.career.playerTeamId;
const surname = (id) => driverById(id)?.name.split(' ').slice(-1)[0] ?? id;

const kindOf = (stage) => STAGE_KIND[stage] ?? 'gp';

function displayStage() {
  const w = ws();
  const kind = STAGE_KIND[w.stage];
  if (kind && w.stage === KINDS[kind].brief && !w[KINDS[kind].seen]) return QSTAGE[kind];
  return w.stage;
}

function stepper(stage) {
  const order = FORMATS[ws().format ?? 'standard'].order;
  const idx = order.indexOf(stage);
  return `<div class="stepper ${order.length > 7 ? 'dense' : ''}">${order.map((id, i) => `<div class="s ${i < idx ? 'done' : i === idx ? 'now' : ''}">${STEP_LABEL[id]}</div>`).join('')}</div>`;
}

export function render() {
  if (state.career.phase === 'offseason' || !ws()) {
    return `<div class="stack"><div><div class="eyebrow">Weekend</div><h1>Off-season</h1></div>
      <div class="notice">No racing until the new season. Sort out drivers, staff and partners, then start the season from Home.</div>
      <a class="btn primary" href="#/home">Go to the off-season plan</a></div>`;
  }
  const w = ws();
  const c = C();
  const stage = displayStage();
  let body;
  const kind = kindOf(stage);
  if (SESSIONS.includes(stage)) body = practiceView();
  else if (stage === 'Q' || stage === 'SQ') body = qualiView(kind);
  else if (stage === 'BRIEFING' || stage === 'SBRIEF') body = briefingView(kind);
  else if (stage === 'RACE' || stage === 'SPRINT') body = '<div id="live-root"></div>';
  else body = postView(kind);
  const sprint = w.format === 'sprint';
  return `<div class="stack">
    <div><div class="eyebrow">Round ${w.round} · ${esc(c.location)}${sprint ? ' · <span class="badge red" style="vertical-align:1px">Sprint weekend</span>' : ''}</div><h1>${esc(c.name)}</h1></div>
    ${stepper(stage)}
    ${body}
  </div>`;
}

export function mount(root) {
  if (!ws()) return;
  const stage = displayStage();
  if (stage !== 'RACE' && stage !== 'SPRINT') return;
  const kind = kindOf(stage);
  const w = ws();
  const host = root.querySelector('#live-root');
  // Resume a race interrupted by a reload: replay the stored commands on the same seed.
  const resume = w.live?.kind === kind ? w.live : null;
  if (!resume) w.live = { kind, commands: [], tau: 0, latest: 0, autoEngineer: !!state.settings.autoEngineer };
  const autoEngineer = w.live.autoEngineer;
  live.mount(host, {
    key: `${state.settings.slot}-${state.career.season}-${w.round}-${kind}`,
    makeConfig: () => raceConfig(ws(), W(), C(), chosenOptions(kind), { autoEngineer }, kind),
    circuit: C(), world: W(), playerTeamId: myTeam(), settings: state.settings, resume, kind,
    onProgress: (p) => { const cur = ws(); if (cur.live?.kind === kind) { Object.assign(cur.live, p); save(); } },
    onFinish: (result, log) => {
      const cur = ws();
      finishRace(cur, kind, result, log, { commands: (cur.live?.commands ?? []).slice(), autoEngineer });
      save();
      renderMain();
    },
  });
}
export function unmount() { live.unmount(); }

// ------------------------------------------------------------------ Practice
function practiceView() {
  const w = ws();
  const idx = w.practice.length;
  const name = SESSIONS[idx];
  const wet = w.practiceWet[idx];
  const last = w.practice[idx - 1];
  return `
    <section class="section stack">
      <div class="row between"><h2 style="margin:0">${name}: choose the programme</h2>
        ${wet ? `<span class="badge warn">${ICONS.rain} Wet session · less to learn</span>` : '<span class="badge">Dry</span>'}</div>
      <div class="choices compact">${Object.entries(PROGRAMMES).map(([k, p]) => `
        <button class="choice" data-act="prog" data-arg="${k}" aria-pressed="${ui.programme === k}">
          <span class="t">${esc(p.label)}</span><span class="d">${esc(p.blurb)}</span></button>`).join('')}</div>
      <div class="row">
        <button class="btn primary" data-act="runFP">Run ${name}</button>
        ${practiceCount(w) - idx > 1 ? '<button class="btn ghost" data-act="skipFP">Simulate remaining practice</button>' : ''}
      </div>
      ${w.format === 'sprint' ? '<p class="muted" style="font-size:13px;margin:0">Sprint weekend: one practice hour before Sprint Qualifying. Choose the programme carefully.</p>' : ''}
    </section>
    ${simCard()}
    ${last ? practiceResults(last) : `<div class="notice">Engineers handle detailed set-up. Your call is where to spend track time: set-up work makes the car quicker all weekend; long runs and tyre comparisons sharpen race strategy and rival intelligence.</div>`}`;
}

function practiceResults(s) {
  const ins = s.insights;
  const k = ins.knowledge;
  const me = myTeam();
  const kbar = (label, v) => `<div class="attr"><span>${label}</span><span class="num" style="text-align:right">${Math.round(v * 100)}%</span><div class="bar ${v > 0.75 ? 'good' : v > 0.4 ? '' : 'warn'}"><i style="width:${Math.max(3, v * 100)}%"></i></div></div>`;
  return `
  <div class="grid two">
    <section class="section stack">
      <h3>Engineering read-out after ${s.name}</h3>
      ${kbar('Set-up direction', k.setup)}
      <div class="muted" style="font-size:13px;margin-top:-6px">Still costing ~${ins.setupDeficit.toFixed(2)}s per lap · ${esc(ins.balance)}</div>
      ${kbar('Long-run data', k.longRun)}${kbar('Qualifying data', k.quali)}${kbar('Tyre data', k.tyres)}
      <div class="grid stats">
        <div class="stat"><span class="v">${ins.trackTemp}°</span><span class="k">Track temp</span></div>
        <div class="stat"><span class="v">${Math.round(ins.raceRainProb * 100)}%</span><span class="k">Race-day rain</span></div>
      </div>
    </section>
    <section class="section">
      <h3>Tyre estimates (your car)</h3>
      <table class="table"><thead><tr><th>Compound</th><th class="r">Deg / lap</th><th class="r">Usable life</th></tr></thead><tbody>
      ${ins.tyres.map((t) => `<tr><td>${tyre(t.compound)} ${COMPOUNDS[t.compound].name}</td><td class="r">+${t.degPerLap.toFixed(3)}s</td><td class="r">~${t.life} laps</td></tr>`).join('')}
      </tbody></table>
      <p class="muted" style="font-size:13px;margin-top:10px">Confidence ${Math.round(k.tyres * 100)}%. Strategy is planned on these estimates; low confidence means the plan may be wrong.</p>
    </section>
  </div>
  <section class="section">
    <h3>Expected competitiveness</h3>
    <table class="table"><thead><tr><th>Team</th><th class="r">Race pace</th><th class="r">One lap</th></tr></thead><tbody>
    ${ins.teams.map((t) => `<tr class="${t.teamId === me ? 'me' : ''}"><td class="name">${teamDot(teamById(t.teamId))}${esc(teamById(t.teamId).name)}</td>
      <td class="r">${t.race === 0 ? 'Fastest' : `+${t.race.toFixed(2)}`}</td><td class="r">${t.quali === 0 ? 'Fastest' : `+${t.quali.toFixed(2)}`}</td></tr>`).join('')}
    </tbody></table>
    <p class="muted" style="font-size:13px;margin-top:10px">Rival estimates ±${ins.errLong.toFixed(2)}s (race) and ±${ins.errQuali.toFixed(2)}s (one lap). More long runs → sharper picture.</p>
  </section>
  <section class="section">
    <h3>${s.name} timesheet</h3>
    ${timesheet(s.times.slice(0, 10), s.times[0].time)}
    <details><summary>Show all 20</summary>${timesheet(s.times.slice(10), s.times[0].time, 11)}</details>
    <p class="muted" style="font-size:13px;margin:8px 0 0">Practice times hide fuel loads and programmes. Treat with care.</p>
  </section>`;
}

function timesheet(rows, best, start = 1) {
  const me = myTeam();
  return `<table class="table"><tbody>${rows.map((r, i) => `<tr class="${r.teamId === me ? 'me' : ''}"><td style="width:34px"><span class="pos">${start + i}</span></td>
    <td class="name">${teamDot(teamById(r.teamId))}${esc(driverById(r.id).name)}</td>
    <td class="r mono">${start + i === 1 ? lapTime(r.time) : `+${(r.time - best).toFixed(3)}`}</td><td class="r muted">${r.laps} laps</td></tr>`).join('')}</tbody></table>`;
}

// ------------------------------------------------------------------ Qualifying
function qualiView(kind) {
  const w = ws();
  const K = KINDS[kind];
  const sprint = kind === 'sprint';
  const wet = sprint ? w.sqWetness : w.qualiWetness;
  if (!w[K.quali]) {
    const last = w.practice[w.practice.length - 1];
    return `<section class="section stack">
      <h2 style="margin:0">${K.qLabel}</h2>
      <p class="muted" style="margin:0">${sprint
    ? 'SQ1 (12 min) · SQ2 (10 min) · SQ3 (8 min). One run per segment. Sets the grid for Saturday\'s sprint only.'
    : 'Q1 (18 min, slowest five out) · Q2 (15 min, slowest five out) · Q3 (12 min, top ten shoot-out for pole).'}</p>
      ${wet ? `<span class="badge warn">${ICONS.rain} Wet conditions expected</span>` : '<span class="badge">Dry conditions expected</span>'}
      <div class="row"><button class="btn primary" data-act="runQ" data-arg="${kind}">Run ${sprint ? 'Sprint Qualifying' : 'qualifying'}</button></div>
    </section>${simCard()}${last ? practiceResults(last) : ''}`;
  }
  const q = w[K.quali];
  const me = myTeam();
  const pole = q.times[0].time;
  const pre = sprint ? 'SQ' : 'Q';
  const segOf = (pos) => (pos <= 10 ? `${pre}3` : pos <= 15 ? `${pre}2` : `${pre}1`);
  const mine = q.times.filter((x) => x.teamId === me);
  return `
  <section class="section stack">
    <div class="row between"><h2 style="margin:0">${K.qLabel} result</h2><button class="btn primary" data-act="toBrief" data-arg="${kind}">${sprint ? 'Sprint' : 'Race'} briefing</button></div>
    <div class="grid stats">${mine.map((m) => `<div class="stat"><span class="v">P${m.pos}</span><span class="k">${esc(driverById(m.id).name)}</span></div>`).join('')}
      <div class="stat"><span class="v" style="font-size:20px">${esc(surname(q.times[0].id))}</span><span class="k">Pole · ${lapTime(pole)}</span></div></div>
  </section>
  <section class="section">
    <h3>Grid</h3>
    <table class="table"><tbody>${q.times.map((r) => `<tr class="${r.teamId === me ? 'me' : ''}">
      <td style="width:34px"><span class="pos">${r.pos}</span></td><td class="name">${teamDot(teamById(r.teamId))}${esc(driverById(r.id).name)}</td>
      <td class="r muted">${segOf(r.pos)}</td><td class="r mono">${r.time == null ? 'No time' : r.pos === 1 ? lapTime(r.time) : r.pos <= 10 ? `+${(r.time - pole).toFixed(3)}` : lapTime(r.time)}</td></tr>`).join('')}</tbody></table>
    ${q.events.length ? `<details><summary>Session incidents (${q.events.length})</summary><div class="feed">${q.events.map((e) => `<div class="ev"><span class="l">${e.session}</span><span class="m">${esc(e.message)}</span></div>`).join('')}</div></details>` : ''}
  </section>`;
}

// ------------------------------------------------------------------ Briefing
function chosenOptions(kind = 'gp') {
  const w = ws();
  const K = KINDS[kind];
  const out = {};
  if (!w[K.briefing]) return out;
  for (const d of w[K.briefing].drivers) {
    const i = w[K.choices]?.[d.driverId] ?? d.recommended;
    out[d.driverId] = d.options[i];
  }
  return out;
}

function briefingView(kind) {
  const w = ws();
  const K = KINDS[kind];
  if (!w[K.briefing]) raceBriefing(w, W(), C(), kind);
  const b = w[K.briefing];
  const c = C();
  const laps = b.laps ?? kindLaps(w, W(), c, kind);
  const sprint = kind === 'sprint';
  const avgRain = b.forecast.reduce((x, y) => x + y, 0) / b.forecast.length;
  const firstRain = b.forecast.findIndex((p) => p > 0.5);
  return `
  <section class="section stack">
    <h2 style="margin:0">${sprint ? 'Sprint briefing' : 'Strategy briefing'}</h2>
    ${sprint ? '<p class="muted" style="margin:0">About 100 km, no mandatory stop, points for the top eight. Track position is everything.</p>' : ''}
    <div class="row">
      <span class="badge">${laps} laps</span><span class="badge">Track ${b.trackTemp}°</span>
      <span class="badge">Pit loss ~${c.pitLoss.toFixed(0)}s</span>
      ${b.wetStart ? `<span class="badge warn">${ICONS.rain} Wet start: intermediates fitted</span>`
        : firstRain >= 0 ? `<span class="badge warn">${ICONS.rain} Rain likely from ~lap ${firstRain + 1}</span>`
        : `<span class="badge">${ICONS.sun} Rain risk ~${Math.max(1, Math.round(avgRain * 100))}% (first 30 laps)</span>`}
      ${c.overtaking > 0.75 ? '<span class="badge warn">Track position critical</span>' : ''}
    </div>
  </section>
  ${b.drivers.map((d) => {
    const sel = w[K.choices]?.[d.driverId] ?? d.recommended;
    return `<section class="section stack">
      <div class="row between"><h2 style="margin:0">${esc(driverById(d.driverId).name)}</h2><span class="badge">Grid P${d.grid}</span></div>
      <div class="choices">${d.options.map((o, i) => `
        <button class="choice" data-act="pick" data-kind="${kind}" data-driver="${d.driverId}" data-arg="${i}" aria-pressed="${sel === i}">
          <span class="row between"><span class="t">${o.stops.length}-stop · ${o.seq.split('').map((x) => COMPOUNDS[x].name).join(' → ')}</span>
            <span class="row" style="gap:6px">${i === d.recommended ? '<span class="badge red">Engineer pick</span>' : ''}<span class="badge ${o.risk.level === 'low' ? 'good' : o.risk.level === 'medium' ? 'warn' : 'bad'}">${o.risk.level} risk</span></span></span>
          ${stintTimeline(planStints(o, laps), laps)}
          <span class="d">${o.stops.length ? `Stops: lap ${o.stops.map((s) => `${Math.max(1, s.lap - 2)}–${s.lap + 2}`).join(', ')}` : 'No stop'} · ${o.delta === 0 ? 'Fastest on paper' : `+${o.delta.toFixed(1)}s on paper`} · est. ${raceTime(o.predictedTime)}</span>
          ${o.risk.notes.length ? `<span class="d warn">${o.risk.notes.map(esc).join(' · ')}</span>` : ''}
        </button>`).join('')}</div>
    </section>`;
  }).join('')}
  <section class="section">
    <h3>Race settings</h3>
    <label class="toggle"><span>Pause on key moments<br><span class="muted" style="font-size:13px">Safety cars, engineer calls, incidents involving your cars</span></span><input type="checkbox" data-change="autoPause" ${state.settings.autoPause ? 'checked' : ''}></label>
    <label class="toggle"><span>Let engineers make calls<br><span class="muted" style="font-size:13px">Off: weather/safety-car/undercut stops wait for your approval</span></span><input type="checkbox" data-change="autoEngineer" ${state.settings.autoEngineer ? 'checked' : ''}></label>
    <button class="btn primary block" data-act="startRace" data-arg="${kind}" style="margin-top:12px">Start the ${sprint ? 'Sprint' : 'Grand Prix'}</button>
  </section>${simCard()}`;
}

// ------------------------------------------------------------------ Post-race
function postView(kind) {
  const w = ws();
  const K = KINDS[kind];
  const res = w[K.result];
  const c = { ...C(), laps: kindLaps(w, W(), C(), kind) };
  const sprint = kind === 'sprint';
  const nextAct = sprint ? 'cont' : 'next';
  const nextLabel = sprint ? 'On to qualifying' : 'Continue';
  const me = myTeam();
  const mine = res.rows.filter((r) => r.teamId === me);
  const winner = res.rows[0];
  const log = w[K.log] ?? { positions: {}, laps: {} };
  const posSeries = Object.entries(log.positions ?? {}).map(([id, arr]) => {
    const isMe = driverById(id).teamId === me;
    return { color: isMe ? teamById(me).color : 'var(--faint)', width: isMe ? 2.6 : 1, opacity: isMe ? 1 : 0.5, points: arr.map((p, i) => [i + 1, p]).filter((x) => x[1] != null) };
  }).sort((a, b) => (a.width > b.width ? 1 : -1));
  const lapSeries = mine.map((r, i) => {
    const pts = (log.laps?.[r.id] ?? []).map((t, k) => [k + 1, t]).filter((x) => x[1] != null && x[0] > 1);
    return { color: i ? 'var(--info)' : teamById(me).color, width: 1.8, points: pts };
  });
  const allLaps = lapSeries.flatMap((s) => s.points.map((p) => p[1]));
  const lo = allLaps.length ? Math.min(...allLaps) : 0;
  const hi = allLaps.length ? Math.min(Math.max(...allLaps), lo + 6) : 1;
  lapSeries.forEach((s) => { s.points = s.points.map(([x, y]) => [x, Math.min(y, hi)]); });
  const keyEvents = (log.events ?? []).filter((e) => e.significant || ['safety_car', 'vsc', 'red_flag'].includes(e.type));

  return `
  <section class="section stack">
    <div class="eyebrow">Chequered flag · ${K.label}</div>
    <div class="row between"><h2 style="margin:0">${esc(driverById(winner.id).name)} wins the ${sprint ? 'Sprint' : 'Grand Prix'} for ${esc(teamById(winner.teamId).name)}</h2>
      <button class="btn primary" data-act="${nextAct}">${nextLabel}</button></div>
    ${w[K.log] ? '' : '<p class="muted" style="margin:0;font-size:13px">Simulated by your engineers. Lap charts are only recorded for races you watch live.</p>'}
    <div class="grid stats">${mine.map((r) => `<div class="stat"><span class="v">${r.pos ? `P${r.pos}` : 'DNF'}</span>
      <span class="k">${esc(driverById(r.id).name)} · from P${r.grid}${r.points ? ` · ${r.points} pts` : ''}</span></div>`).join('')}</div>
    ${mine.map((r) => `<div><div class="muted" style="font-size:13px;margin-bottom:4px">${esc(surname(r.id))} strategy</div>${stintTimeline(r.stints, c.laps)}</div>`).join('')}
  </section>
  <div class="grid two">
    <section class="section"><h3>Positions</h3>
      ${posSeries.length ? lineChart(posSeries, { xMax: c.laps, yMin: 1, yMax: 20, invertY: true, yTicks: [{ v: 1, label: 'P1' }, { v: 10, label: 'P10' }, { v: 20, label: 'P20' }] }) : ''}</section>
    <section class="section"><h3>Lap times</h3>
      ${lapSeries.length && allLaps.length ? lineChart(lapSeries, { xMax: c.laps, yMin: lo - 0.3, yMax: hi, yTicks: [{ v: lo, label: lapTime(lo).slice(0, 6) }, { v: hi, label: lapTime(hi).slice(0, 6) }] }) : ''}
      <div class="row" style="font-size:12px">${mine.map((r, i) => `<span><span class="teambar" style="background:${i ? 'var(--info)' : teamById(me).color}"></span>${esc(surname(r.id))}</span>`).join('')}</div></section>
  </div>
  <section class="section">
    <h3>Classification</h3>
    <div class="tablewrap"><table class="table"><thead><tr><th></th><th>Driver</th><th class="r">Gap</th><th class="r">Stops</th><th class="r">Pts</th></tr></thead><tbody>
    ${res.rows.map((r) => `<tr class="${r.teamId === me ? 'me' : ''}"><td style="width:34px"><span class="pos">${r.pos ?? '—'}</span></td>
      <td class="name">${teamDot(teamById(r.teamId))}${esc(driverById(r.id).name)}${res.fastest?.car === r.id ? ' <span class="purple" title="Fastest lap">●</span>' : ''}</td>
      <td class="r mono">${r.status === 'dnf' ? `DNF <span class="muted">${esc(r.reason)}</span>` : r.pos === 1 ? raceTime(r.time) : r.lapsDown ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : gapStr(r.gap)}</td>
      <td class="r">${r.stops}</td><td class="r">${r.points || ''}</td></tr>`).join('')}
    </tbody></table></div>
  </section>
  ${replayCard(kind)}
  ${keyEvents.length ? `<section class="section"><h3>Key moments</h3><div class="feed" style="max-height:none">${keyEvents.map((e) => `<div class="ev"><span class="l">L${e.lap}</span><span class="m">${esc(e.message)}</span></div>`).join('')}</div></section>` : ''}
  <section class="section"><div class="row between"><span class="muted">Overtakes ${res.stats.overtakes} · Safety cars ${res.stats.sc} · VSC ${res.stats.vsc} · Pit stops ${res.stats.pitStops}</span>
    <button class="btn primary" data-act="${nextAct}">${nextLabel}</button></div></section>`;
}

// ------------------------------------------------------------------ Strategy Replay
const optName = (o) => `${o.stops.length}-stop · ${o.seq.split('').map((x) => COMPOUNDS[x].name).join(' → ')}`;
const posStr = (r) => (r.pos ? `P${r.pos}` : 'DNF');

function replayCard(kind) {
  const w = ws();
  const K = KINDS[kind];
  const b = w[K.briefing];
  if (!b || !w[K.replay]) return '';
  const rp = ui.replay?.key === `${w.round}-${kind}` ? ui.replay : null;
  const out = rp?.out;
  return `<section class="section stack" id="replay">
    <h3 style="margin:0">Strategy Replay</h3>
    <p class="muted" style="margin:0;font-size:13px">Re-run this race on the same seed with a different plan. Everyone else's luck is identical, so the difference is your decision. Then the two plans are compared over 12 alternative races to separate the call from this race's luck.</p>
    ${b.drivers.map((d) => {
      const sel = w[K.choices]?.[d.driverId] ?? d.recommended;
      return `<div class="stack" style="gap:6px"><b>${esc(driverById(d.driverId).name)}</b> <span class="muted" style="font-size:13px">raced: ${esc(optName(d.options[sel]))}</span>
        <div class="row" style="flex-wrap:wrap;gap:6px">${d.options.map((o, i) => (i === sel ? '' : `<button class="btn small ${rp && rp.driverId === d.driverId && rp.idx === i ? 'primary' : ''}" data-act="replay" data-kind="${kind}" data-driver="${d.driverId}" data-arg="${i}">${esc(optName(o))}</button>`)).join('')}</div></div>`;
    }).join('')}
    ${out ? `<div class="proj stack">
      <div class="row between"><b>${esc(driverById(rp.driverId).name)}: ${esc(optName(b.drivers.find((x) => x.driverId === rp.driverId).options[rp.idx]))}</b></div>
      <div class="grid stats">
        <div class="stat"><span class="v">${posStr(out.actual)}</span><span class="k">What happened</span></div>
        <div class="stat"><span class="v ${out.alternative.pos && (!out.actual.pos || out.alternative.pos < out.actual.pos) ? 'good' : out.alternative.pos === out.actual.pos ? '' : 'bad'}">${posStr(out.alternative)}</span><span class="k">With this plan${out.timeDelta != null ? ` (${out.timeDelta >= 0 ? '+' : '−'}${Math.abs(out.timeDelta).toFixed(1)}s)` : ''}</span></div>
      </div>
      ${out.alternative.stints ? stintTimeline(out.alternative.stints, kindLaps(w, W(), C(), kind)) : ''}
      <p class="muted" style="margin:0;font-size:13px">${out.fieldChanged ? `${out.fieldChanged} other car${out.fieldChanged > 1 ? 's' : ''} finish in a different place (traffic and battles change).` : 'The rest of the field finishes in the same order.'}
        Over ${out.luck.samples} alternative races: raced plan average P${out.luck.chosenAvg.toFixed(1)}, this plan P${out.luck.alternativeAvg.toFixed(1)}; this plan finishes ahead in ${out.luck.alternativeBetter} and level in ${out.luck.same}.
        <b>${verdict(out)}</b></p>
      ${out.exact ? '' : '<p class="muted warn" style="margin:0;font-size:12px">The team has changed since this race (staff or set-up), so the re-run of the original is approximate.</p>'}
    </div>` : ''}
  </section>`;
}

function verdict(out) {
  const thisRace = out.alternative.pos && (!out.actual.pos || out.alternative.pos < out.actual.pos) ? 1 : out.alternative.pos === out.actual.pos ? 0 : -1;
  const general = out.luck.alternativeAvg < out.luck.chosenAvg - 0.3 ? 1 : out.luck.alternativeAvg > out.luck.chosenAvg + 0.3 ? -1 : 0;
  if (thisRace > 0 && general > 0) return 'The other plan was the better call.';
  if (thisRace > 0 && general <= 0) return 'It would have worked this time, but your plan was sound: this race\'s events favoured the alternative.';
  if (thisRace < 0 && general > 0) return 'Your plan was right on the day, though the alternative is usually stronger.';
  if (thisRace < 0) return 'Your plan was the better call.';
  return 'Little to choose between the two.';
}

// ------------------------------------------------------------------ Actions
export const actions = {
  replay: (el) => {
    const w = ws();
    const kind = el.dataset.kind;
    const K = KINDS[kind];
    const d = w[K.briefing].drivers.find((x) => x.driverId === el.dataset.driver);
    const idx = Number(el.dataset.arg);
    const meta = w[K.replay];
    const cfg = raceConfig(w, W(), C(), chosenOptions(kind), { autoEngineer: meta.autoEngineer }, kind);
    const out = strategyReplay({ cfg, commands: meta.commands, driverId: d.driverId, alternative: d.options[idx], samples: 12, stored: w[K.result] });
    ui.replay = { key: `${w.round}-${kind}`, driverId: d.driverId, idx, out };
  },
  prog: (el) => { ui.programme = el.dataset.arg; },
  runFP: () => { runPractice(ws(), W(), C(), ui.programme); },
  skipFP: () => { skipPractice(ws(), W(), C(), ui.programme); },
  runQ: (el) => { runQualifying(ws(), W(), C(), el.dataset.arg); },
  toBrief: (el) => { const w = ws(); const K = KINDS[el.dataset.arg]; w[K.seen] = true; raceBriefing(w, W(), C(), el.dataset.arg); },
  pick: (el) => { const w = ws(); const K = KINDS[el.dataset.kind]; w[K.choices] = w[K.choices] ?? {}; w[K.choices][el.dataset.driver] = Number(el.dataset.arg); },
  autoPause: (el) => { state.settings.autoPause = el.checked; },
  autoEngineer: (el) => { state.settings.autoEngineer = el.checked; },
  startRace: (el) => { const w = ws(); w.stage = KINDS[el.dataset.arg].live; w.live = null; },
  cont: () => { continueFrom(ws()); },
  simAll: () => {
    if (!confirm('Simulate the rest of this weekend? Your engineers will make every call.')) return false;
    autoComplete(ws(), W(), C(), { autoEngineer: true });
    return undefined;
  },
  next: () => { completeRound(); navigate('home'); return false; },
};
export { insights };

function simCard() {
  return `<div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-act="simAll">Simulate rest of weekend</button></div>`;
}
