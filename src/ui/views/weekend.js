import { state, save, getWorld, currentCircuit, teamById, driverById, completeRound } from '../store.js';
import {
  esc, lapTime, raceTime, gapStr, tyre, stintTimeline, planStints, lineChart, teamDot, ICONS,
} from '../components.js';
import {
  PROGRAMMES, SESSIONS, FORMATS, KINDS, practiceCount, kindLaps, runPractice, skipPractice, runQualifying,
  raceBriefing, raceConfig, finishRace, continueFrom, autoComplete, insights, kindRegs,
} from '../../sim/weekend-session.js';
import { COMPOUNDS } from '../../sim/regulations.js';
import { strategyReplay } from '../../sim/counterfactual.js';
import * as live from '../live-race.js';
import { TRIM, APPROACH, RUNS, Q1_TYRE, SOFT_SETS, USED_SOFT_LAPS, planFor, softUse } from '../../sim/quali-plan.js';
import * as qlive from '../quali-live.js';
import { openArea } from './factory.js';
import { navigate, renderMain } from '../app.js';
import { coach } from '../coach.js';
import { trackFitCard } from '../track-fit-card.js';

const ui = { programme: 'balanced', qLive: null };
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
  // During a live race the header shrinks to one line so the race fits on the screen.
  if (stage === 'RACE' || stage === 'SPRINT') {
    return `<div class="stack race-page"><div class="eyebrow race-eyebrow">Round ${w.round} · ${esc(c.name)} · ${stage === 'SPRINT' ? 'Sprint' : 'Grand Prix'}</div>${body}</div>`;
  }
  return `<div class="stack">
    <div><div class="eyebrow">Round ${w.round} · ${esc(c.location)}${sprint ? ' · <span class="badge red" style="vertical-align:1px">Sprint weekend</span>' : ''}</div><h1>${esc(c.name)}</h1></div>
    ${stepper(stage)}
    ${body}
  </div>`;
}

export function mount(root) {
  if (!ws()) return;
  const stage = displayStage();
  const qhost = root.querySelector('#ql-root');
  // A new stage (or live qualifying) starts at the top of the page.
  const view = `${ws().round}-${stage}-${qhost ? 'live' : ''}`;
  if (ui.lastView !== view) { ui.lastView = view; window.scrollTo(0, 0); }
  if (qhost) {
    const kind = ui.qLive.kind;
    const w = ws();
    qlive.play(qhost, {
      q: w[KINDS[kind].quali], players: playersOf(), label: KINDS[kind].qLabel,
      seedKey: `${state.career.season}-${w.round}-${kind}`, waves: kind === 'sprint' ? 1 : 2,
      onDone: () => { ui.qLive = null; renderMain(); },
    });
    return;
  }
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
    coachHtml: coach('race', 'Watching the race', 'The race fits one screen. The <b>bar at the top</b> shows the lap and the controls: <b>❚❚</b> pauses, 1×–10× sets the speed (5× to start), <b>Next</b> fast-forwards to the next thing that matters and <b>End</b> simulates to the finish. Tap the news line for all messages. Each <b>driver card</b> shows the gaps ahead (▲) and behind (▼), tyre wear and the pit plan. <b>Push</b> is faster but wears tyres, <b>Save</b> makes them last, and <b>Box</b> pits at the end of the lap. The panel below switches between <b>Track</b>, <b>Timing</b> (with every car's tyre life), <b>Radio</b> and team <b>Orders</b>.'),
    onProgress: (p) => { const cur = ws(); if (cur.live?.kind === kind) { Object.assign(cur.live, p); save(); } },
    onFinish: (result, log) => {
      const cur = ws();
      finishRace(cur, kind, result, log, { commands: (cur.live?.commands ?? []).slice(), autoEngineer });
      save();
      renderMain();
    },
  });
}
export function unmount() { live.unmount(); qlive.stop(); }

const playersOf = () => { const q = ws()[KINDS[ui.qLive.kind].quali]; return q.times.filter((t) => t.teamId === myTeam()).map((t) => t.id); };

// ------------------------------------------------------------------ Practice
function practiceView() {
  const w = ws();
  const idx = w.practice.length;
  const name = SESSIONS[idx];
  const wet = w.practiceWet[idx];
  const last = w.practice[idx - 1];
  return `
    ${last ? '' : coach('practice', 'How practice works', `Pick a <b>programme</b> and press <b>Run ${name}</b>. Your drivers don't race here: each session teaches the engineers about the car and the tyres. Set-up work makes the car faster for the whole weekend, so it's a safe first choice. After each session, a summary shows where you stand and what to run next.`)}
    ${last ? learnedCard(last, name) : ''}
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
    ${idx === 0 ? trackFitCard(W().teams, myTeam(), C()) : ''}
    ${simCard()}
    ${last ? practiceResults(last) : `<div class="notice">Engineers handle detailed set-up. Your call is where to spend track time: set-up work makes the car quicker all weekend; long runs and tyre comparisons sharpen race strategy and rival intelligence.</div>`}`;
}

// Plain-language reading of the latest practice insights.
export function pacePicture(ins) {
  const me = myTeam();
  const n = ins.teams.length;
  const raceRank = ins.teams.findIndex((t) => t.teamId === me) + 1;
  const byQ = [...ins.teams].sort((a, b) => a.quali - b.quali);
  const qRank = byQ.findIndex((t) => t.teamId === me) + 1;
  const mine = ins.teams.find((t) => t.teamId === me);
  return { n, raceRank, qRank, raceGap: mine.race, qGap: mine.quali, gridFrom: qRank * 2 - 1, gridTo: qRank * 2 };
}

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

function nextProgramme(k) {
  if (k.setup < 0.6) return ['setup', 'the car is still some way off its best set-up, and that time counts all weekend'];
  if (k.longRun < 0.5) return ['race', 'you know little about race pace on heavy fuel yet'];
  if (k.tyres < 0.5) return ['tyres', 'the strategy plan depends on tyre data you don\'t have yet'];
  if (k.quali < 0.5) return ['quali', 'one-lap runs give a small qualifying gain and a clearer grid prediction'];
  return ['balanced', 'the basics are covered, so spread the time'];
}

function learnedCard(s, nextName) {
  const ins = s.insights;
  const pp = pacePicture(ins);
  const k = ins.knowledge;
  const gap = (x) => (x < 0.005 ? 'the fastest' : `~${x.toFixed(1)}s a lap off the fastest`);
  const [prog, why] = nextProgramme(k);
  const morePractice = SESSIONS.includes(nextName);
  return `<section class="section stack learned">
    <div class="eyebrow">What we learned in ${s.name}</div>
    <ul class="plain-list">
      <li><b>Race pace:</b> ${ord(pp.raceRank)} of ${pp.n} teams, ${gap(pp.raceGap)}.</li>
      <li><b>One lap:</b> ${ord(pp.qRank)} of ${pp.n}, which points to a grid slot around <b>P${pp.gridFrom}–P${pp.gridTo}</b>.</li>
      <li><b>The car:</b> ${esc(ins.balance.replace(/^Limited by/, 'losing most time in'))}. Set-up is still costing ~${ins.setupDeficit.toFixed(2)}s a lap: set-up work wins that back this weekend.</li>
      ${pp.n > 1 ? `<li><b>How sure:</b> rival pace is an estimate (±${ins.errLong.toFixed(2)}s). ${k.longRun < 0.5 ? 'More long runs will sharpen it.' : 'A fair picture.'}</li>` : ''}
    </ul>
    ${fixLink(ins)}
    ${morePractice ? `<div class="suggest"><span><b>Suggested for ${nextName}:</b> ${esc(PROGRAMMES[prog].label)}, because ${why}.</span>
      ${ui.programme !== prog ? `<button class="btn small" data-act="prog" data-arg="${prog}">Use ${esc(PROGRAMMES[prog].label)}</button>` : '<span class="badge good">Selected</span>'}</div>` : ''}
  </section>`;
}

// Which Factory project addresses the weak area named in the read-out.
const WEAK_FIX = {
  'high-speed stability': ['aero', 'Aerodynamics', 'more downforce for fast corners'],
  'slow-corner traction': ['chassis', 'Chassis & suspension', 'more mechanical grip'],
  'braking stability': ['chassis', 'Chassis & suspension', 'better braking'],
  'straight-line speed': ['power', 'Power unit', 'more straight-line speed'],
};
function fixLink(ins) {
  const weak = ins.balance.replace(/^Limited by /, '');
  const fix = WEAK_FIX[weak];
  if (!fix) return '';
  return `<div class="fix-link"><span><b>Long-term fix:</b> a ${fix[1]} project in the Factory (${fix[2]}). The weak area changes from track to track. If it keeps coming up, that's where to spend.</span>
    <button class="btn small" data-act="toFactory" data-arg="${fix[0]}">Open ${fix[1]} in the Factory ›</button></div>`;
}

const KNOW_HELP = {
  setup: 'How close the engineers are to the ideal set-up. Higher means a faster car all weekend.',
  longRun: 'Race pace on heavy fuel. Sharpens the rival estimates below.',
  quali: 'Low-fuel, one-lap running. A small qualifying gain and a clearer grid prediction.',
  tyres: 'How well we know tyre wear. The race strategy is planned on this.',
};

function practiceResults(s) {
  const ins = s.insights;
  const k = ins.knowledge;
  const me = myTeam();
  const kbar = (label, v, key) => `<div class="attr c-${key.toLowerCase()}"><span class="dot-k">${label}</span><span class="num" style="text-align:right">${Math.round(v * 100)}%</span><div class="bar"><i style="width:${Math.max(3, v * 100)}%"></i></div><span class="muted attr-help">${KNOW_HELP[key]}</span></div>`;
  return `
  ${coach('readout', 'Reading the practice data', 'The <b>bars</b> show how much your engineers know. More knowledge means a faster car and better forecasts. <b>Expected competitiveness</b> is each team\'s gap per lap to the fastest team: race pace is on heavy fuel, one lap is for qualifying. Ignore the <b>timesheet</b> order: teams run different fuel loads.')}
  <div class="grid two">
    <section class="section stack">
      <h3>Engineering read-out after ${s.name}</h3>
      ${kbar('Set-up direction', k.setup, 'setup')}
      <div class="muted" style="font-size:13px;margin-top:-6px">Still costing ~${ins.setupDeficit.toFixed(2)}s per lap · ${esc(ins.balance)}. Long-term fix: see <b>What we learned</b> above.</div>
      ${kbar('Long-run data', k.longRun, 'longRun')}${kbar('Qualifying data', k.quali, 'quali')}${kbar('Tyre data', k.tyres, 'tyres')}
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
    <p class="muted" style="font-size:13px;margin:-4px 0 8px">Gap per lap to the fastest team. Lower is better.</p>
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
    <p class="muted" style="font-size:13px;margin:8px 0 0">Don't read too much into this order: teams run different fuel loads and programmes. The competitiveness table above is the better guide.</p>
  </section>`;
}

function timesheet(rows, best, start = 1) {
  const me = myTeam();
  return `<table class="table"><tbody>${rows.map((r, i) => `<tr class="${r.teamId === me ? 'me' : ''}"><td style="width:34px"><span class="pos">${start + i}</span></td>
    <td class="name">${teamDot(teamById(r.teamId))}${esc(driverById(r.id).name)}</td>
    <td class="r mono">${start + i === 1 ? lapTime(r.time) : `+${(r.time - best).toFixed(3)}`}</td><td class="r muted">${r.laps} laps</td></tr>`).join('')}</tbody></table>`;
}

// ------------------------------------------------------------------ Qualifying
const QP_ROWS = [
  ['trim', 'Car trim', TRIM, ['quali', 'balanced', 'race']],
  ['q1Tyre', 'Q1 tyre', Q1_TYRE, ['S', 'M']],
  ['runs', 'Run plan', RUNS, ['two', 'one']],
  ['approach', 'Approach', APPROACH, ['safe', 'normal', 'allout']],
];

/** Pre-qualifying decisions per driver, with the Soft sets each plan leaves for the race. */
function qualiPlanCard(kind, wet) {
  const w = ws();
  const segs = kindRegs(w, W(), C(), kind).qualifying.segments;
  const alloc = SOFT_SETS[kind] ?? SOFT_SETS.gp;
  const pre = kind === 'sprint' ? 'SQ' : 'Q';
  const drivers = W().drivers.filter((d) => d.teamId === myTeam());
  return `<section class="section stack qplan">
    <div class="row between"><h3 style="margin:0">Qualifying plan</h3><span class="badge soft-badge">${alloc} new Soft sets each</span></div>
    <p class="muted" style="margin:0;font-size:13px">Every ${pre} run on Softs uses a set. Sets you don't use are <b>new for the ${kind === 'sprint' ? 'sprint' : 'race'}</b>; after that, Soft stints start on used sets with about ${Math.round(USED_SOFT_LAPS)} laps of wear.${wet ? ' <b>Wet session expected:</b> cars will run Intermediates, so the Q1 tyre choice and Soft sets may not come into play.' : ''}</p>
    ${drivers.map((d) => {
    const plan = planFor(w.qplan?.[d.id]);
    const use = softUse(plan, segs, alloc);
    return `<div class="qp-driver" style="--team:${esc(teamById(d.teamId).color)}">
      <div class="row between"><b>${esc(d.name)}</b><span class="qp-sets">Softs used if you reach ${pre}3: <b>${use.used}</b> · new for the race: <b class="${use.fresh ? 'good-t' : 'warn-t'}">${use.fresh}</b></span></div>
      ${QP_ROWS.map(([key, label, table, opts]) => {
    if (key === 'runs' && segs.every((x) => x.runs < 2)) return '';
    return `<div class="qp-row"><span class="qp-k">${label}</span>
        <div class="seg qp-${key}">${opts.map((o) => `<button class="qv-${o}" data-act="qplan" data-arg="${d.id}:${key}:${o}" aria-pressed="${plan[key] === o}" title="${esc(table[o].blurb)}">${esc(table[o].label)}</button>`).join('')}</div>
        <span class="qp-help">${esc(table[plan[key]].blurb)}</span></div>`;
  }).join('')}
    </div>`;
  }).join('')}
  </section>`;
}

function qualiView(kind) {
  const w = ws();
  const K = KINDS[kind];
  const sprint = kind === 'sprint';
  const wet = sprint ? w.sqWetness : w.qualiWetness;
  const last = w.practice[w.practice.length - 1];
  const pre = sprint ? 'SQ' : 'Q';
  if (!w[K.quali]) {
    const pp = last ? pacePicture(last.insights) : null;
    return `
    ${coach('quali', 'How qualifying works', `Qualifying sets the starting grid. All 20 cars run in <b>${pre}1</b>; the slowest five are knocked out and start P16–P20. <b>${pre}2</b> knocks out five more (P11–P15). The top ten fight for pole in <b>${pre}3</b>. You watch it live: your pace comes from the car, the set-up work and what you learned in practice. Set each driver's <b>qualifying plan</b> first: every run on Softs uses one of their Soft sets, and sets you save are new for the race.`)}
    ${last ? learnedCard(last, pre) : ''}
    <section class="section stack">
      <h2 style="margin:0">${K.qLabel}</h2>
      <p class="muted" style="margin:0">${sprint
    ? 'SQ1 (12 min) · SQ2 (10 min) · SQ3 (8 min). One run per segment. Sets the grid for Saturday\'s sprint only.'
    : 'Q1 (18 min, slowest five out) · Q2 (15 min, slowest five out) · Q3 (12 min, top ten shoot-out for pole).'}</p>
      ${pp ? `<p style="margin:0">Practice points to a grid slot around <b>P${pp.gridFrom}–P${pp.gridTo}</b>.</p>` : ''}
      ${wet ? `<span class="badge warn">${ICONS.rain} Wet conditions expected</span>` : '<span class="badge">Dry conditions expected</span>'}
    </section>
    ${qualiPlanCard(kind, wet)}
    <section class="section"><div class="row"><button class="btn primary" data-act="runQ" data-arg="${kind}">Watch ${sprint ? 'Sprint Qualifying' : 'qualifying'}</button>
        <button class="btn ghost" data-act="runQ" data-arg="${kind}" data-instant="1">Result only</button></div></section>${simCard()}${last ? practiceResults(last) : ''}`;
  }
  if (ui.qLive?.kind === kind && ui.qLive.round === w.round) return '<div id="ql-root"></div>';
  const q = w[K.quali];
  const me = myTeam();
  const pole = q.times[0].time;
  const outIn = (id) => {
    for (let si = 0; si < q.segments.length - 1; si++) {
      if (!q.segments[si + 1].times.some((t) => t.id === id)) return si;
    }
    return q.segments.length - 1;
  };
  const mine = q.times.filter((x) => x.teamId === me);
  return `
  <section class="section stack">
    <div class="row between"><h2 style="margin:0">${K.qLabel} result</h2><button class="btn primary" data-act="toBrief" data-arg="${kind}">${sprint ? 'Sprint' : 'Race'} briefing</button></div>
    <div class="grid stats">${mine.map((m) => `<div class="stat"><span class="v">P${m.pos}</span><span class="k">${esc(driverById(m.id).name)}</span></div>`).join('')}
      <div class="stat"><span class="v" style="font-size:20px">${esc(surname(q.times[0].id))}</span><span class="k">Pole · ${lapTime(pole)}</span></div></div>
    ${qualiSummary(q, mine, last, outIn, sprint)}
    <button class="btn small ghost" data-act="watchQ" data-arg="${kind}" style="align-self:flex-start">Watch it again</button>
  </section>
  ${coach('qualiResult', 'What next', `Next is the <b>briefing</b>, where you pick a race strategy for each driver. Where you start matters: overtaking is hard, so a car starting ahead of its true pace needs to defend, and a car starting behind can gain places with a different strategy.`)}
  <section class="section">
    <h3>Grid</h3>
    <table class="table"><thead><tr><th></th><th>Driver</th><th class="r">Out in</th><th class="r">Time</th></tr></thead><tbody>${q.times.map((r) => `<tr class="${r.teamId === me ? 'me' : ''}">
      <td style="width:34px"><span class="pos">${r.pos}</span></td><td class="name">${teamDot(teamById(r.teamId))}${esc(driverById(r.id).name)}</td>
      <td class="r muted">${outIn(r.id) === q.segments.length - 1 ? q.segments[q.segments.length - 1].name : q.segments[outIn(r.id)].name}</td><td class="r mono">${r.time == null ? 'No time' : r.pos === 1 ? lapTime(r.time) : r.pos <= 10 ? `+${(r.time - pole).toFixed(3)}` : lapTime(r.time)}</td></tr>`).join('')}</tbody></table>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Top ten show the gap to pole. Others show their best time in the segment where they went out.</p>
    ${q.events.length ? `<details><summary>Session incidents (${q.events.length})</summary><div class="feed">${q.events.map((e) => `<div class="ev"><span class="l">${e.session}</span><span class="m">${esc(e.message)}</span></div>`).join('')}</div></details>` : ''}
  </section>`;
}

function qualiSummary(q, mine, last, outIn, sprint) {
  const lines = mine.map((m) => {
    const name = esc(surname(m.id));
    const si = outIn(m.id);
    const seg = q.segments[si];
    const inc = q.events.find((e) => e.car === m.id && e.session === seg.name && !e.minor) ?? q.events.find((e) => e.car === m.id && e.session === seg.name);
    if (si === q.segments.length - 1) {
      return `<li><b>${name}</b> reached ${seg.name}${m.pos === 1 ? ' and took <b>pole</b>' : `: P${m.pos}, ${(m.time - q.times[0].time).toFixed(3)}s off pole`}.</li>`;
    }
    const adv = q.segments[si + 1].times.length;
    const cutRow = seg.times[adv - 1];
    const mineT = seg.times.find((t) => t.id === m.id)?.time;
    if (mineT == null) return `<li><b>${name}</b> was out in ${seg.name} with no time${inc ? ` (${esc(inc.message.replace(/^.*?(crashes|aborts|lap deleted)/, '$1'))})` : ''}.</li>`;
    return `<li><b>${name}</b> was out in ${seg.name}, <b>${(mineT - cutRow.time).toFixed(3)}s</b> short of ${q.segments[si + 1].name}${cutRow ? ` (${esc(surname(cutRow.id))} was last through)` : ''}${inc ? `. ${esc(inc.message)}` : ''}.</li>`;
  });
  if (q.tyres) {
    lines.push(`<li><b>Soft sets for the ${sprint ? 'sprint' : 'race'}:</b> ${mine.map((m) => `${esc(surname(m.id))} has <b class="${q.tyres[m.id]?.fresh ? 'good-t' : 'warn-t'}">${q.tyres[m.id]?.fresh ?? 0} new</b>`).join(', ')} (of ${q.softSets}). Used sets start a stint with some wear.</li>`);
  }
  if (last) {
    const pp = pacePicture(last.insights);
    const best = Math.min(...mine.map((m) => m.pos));
    const verdict = best < pp.gridFrom ? 'better than' : best > pp.gridTo ? 'below' : 'about what';
    lines.push(`<li><b>Against expectations:</b> practice pointed to P${pp.gridFrom}–P${pp.gridTo}; this is ${verdict}${verdict === 'about what' ? ' the car could do' : ' the car\'s pace suggested'}.</li>`);
    const avgGrid = mine.reduce((a, m) => a + m.pos, 0) / mine.length;
    const racePos = pp.raceRank * 2 - 0.5;
    lines.push(`<li><b>${sprint ? 'Sprint' : 'Race'} outlook:</b> on race pace you're the ${ord(pp.raceRank)} fastest team. ${avgGrid < racePos - 2 ? 'You start ahead of that, so expect faster cars to attack: protect position.' : avgGrid > racePos + 2 ? 'You start behind that, so there are places to gain: an alternative strategy can help.' : 'You start about where your pace belongs.'}</li>`);
  }
  return `<ul class="plain-list">${lines.join('')}</ul>`;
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
  ${coach('briefing', 'Choosing a strategy', 'Each card is one plan for that driver. The coloured bar shows the stints: which tyre and for how many laps (S soft, M medium, H hard). Softs are fast but wear quickly. Hards last but are slower. <b>Engineer pick</b> is the recommended plan. <b>Risk</b> is how much could go wrong, for example a stint longer than the tyre is expected to last. Pick one per driver, then start the race. You can change the plan during the race.')}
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
    const fresh = w[K.quali]?.tyres?.[d.driverId]?.fresh;
    const softStints = (o) => [...(o.seq ?? '')].filter((x) => x === 'S').length;
    return `<section class="section stack">
      <div class="row between"><h2 style="margin:0">${esc(driverById(d.driverId).name)}</h2><span class="row" style="gap:6px">${fresh != null && !b.wetStart ? `<span class="badge soft-badge" title="New Soft sets left after qualifying">${fresh} new Soft${fresh === 1 ? '' : 's'}</span>` : ''}<span class="badge">Grid P${d.grid}</span></span></div>
      <div class="choices">${d.options.map((o, i) => `
        <button class="choice" data-act="pick" data-kind="${kind}" data-driver="${d.driverId}" data-arg="${i}" aria-pressed="${sel === i}">
          <span class="row between"><span class="t">${o.stops.length}-stop · ${o.seq.split('').map((x) => COMPOUNDS[x].name).join(' → ')}</span>
            <span class="row" style="gap:6px">${i === d.recommended ? '<span class="badge red">Engineer pick</span>' : ''}<span class="badge ${o.risk.level === 'low' ? 'good' : o.risk.level === 'medium' ? 'warn' : 'bad'}">${o.risk.level} risk</span></span></span>
          ${stintTimeline(planStints(o, laps), laps)}
          <span class="d">${o.stops.length ? `Stops: lap ${o.stops.map((s) => `${Math.max(1, s.lap - 2)}–${s.lap + 2}`).join(', ')}` : 'No stop'} · ${o.delta === 0 ? 'Fastest on paper' : `+${o.delta.toFixed(1)}s on paper`} · est. ${raceTime(o.predictedTime)}</span>
          ${o.risk.notes.length ? `<span class="d warn">${o.risk.notes.map(esc).join(' · ')}</span>` : ''}
          ${fresh != null && !b.wetStart && softStints(o) > fresh ? `<span class="d warn">${softStints(o) - fresh} Soft stint${softStints(o) - fresh > 1 ? 's' : ''} on a used set (about ${Math.round(USED_SOFT_LAPS)} laps of wear already)</span>` : ''}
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
  ${coach('post', 'After the race', 'Here are your results, the strategy each driver ran, and charts of positions and lap times. <b>Strategy Replay</b> re-runs the race with other strategies and different luck, to show whether your call or luck decided the result. <b>Continue</b> moves on to the next round.')}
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
  qplan: (el) => {
    const [id, key, val] = el.dataset.arg.split(':');
    const w = ws();
    w.qplan = w.qplan ?? {};
    w.qplan[id] = { ...planFor(w.qplan[id]), [key]: val };
    save();
  },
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
  toFactory: (el) => { openArea(el.dataset.arg); navigate('factory'); return false; },
  runQ: (el) => {
    runQualifying(ws(), W(), C(), el.dataset.arg);
    ui.qLive = el.dataset.instant ? null : { kind: el.dataset.arg, round: ws().round };
  },
  watchQ: (el) => { ui.qLive = { kind: el.dataset.arg, round: ws().round }; },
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
