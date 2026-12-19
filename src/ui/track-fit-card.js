// "<Track> vs our car" card, shown on Home and before FP1. Views using it need a toFactory action.
import { esc } from './components.js';
import { trackFit } from '../sim/track-fit.js';

/** This circuit against our car: where the lap is won and lost, and what else matters. */
export function trackFitCard(teams, teamId, circuit) {
  const f = trackFit(teams, teamId, circuit);
  const n = teams.length;
  const tone = (r) => (r <= 3 ? 'good' : r <= 6 ? 'warn' : 'bad');
  const sec = (x) => `${x <= 0 ? '−' : '+'}${Math.abs(x).toFixed(2)}s`;
  return `<section class="section stack card-fit">
    <h3 style="margin:0">${esc(circuit.name)} vs our car</h3>
    <p class="fit-sum"><span class="${f.strength.rank <= 3 ? 'good-t' : ''}">Best: <b>${esc(f.strength.label)}</b> (#${f.strength.rank})</span>${f.weakness ? `<span class="${f.weakness.rank > 6 ? 'bad-t' : f.weakness.rank > 3 ? 'warn-t' : ''}">Weakest: <b>${esc(f.weakness.label)}</b> (#${f.weakness.rank})</span>` : ''}
      <span class="muted">Overall ${f.total <= 0 ? `${Math.abs(f.total).toFixed(2)}s a lap faster` : `${f.total.toFixed(2)}s a lap slower`} than the average car.</span></p>
    <div class="fit-rows">${f.rows.map((r) => `<div class="fit-row">
      <span class="fit-l">${esc(r.label)}</span>
      <span class="fit-w" title="Share of the lap time"><i style="width:${Math.min(100, Math.round(r.weight * 200))}%"></i></span><span class="fit-pct">${Math.round(r.weight * 100)}%</span>
      <span class="fit-rank ${tone(r.rank)}" title="Our rank of ${n} on this">#${r.rank}</span>
      <span class="fit-s ${r.sec <= 0 ? 'good-t' : 'bad-t'}" title="Per lap against the average car">${sec(r.sec)}</span></div>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin:0">% = share of the lap. # = our rank of ${n}. Time = gained or lost per lap against the average car.</p>
    ${f.factors.length ? `<ul class="fit-factors">${f.factors.map((x) => `<li><b>${esc(x.label)}</b>${x.rank ? ` <span class="fit-rank ${tone(x.rank)}">#${x.rank}</span>` : ''}: ${esc(x.detail)}</li>`).join('')}</ul>` : ''}
    ${f.weakness ? `<button class="btn small" data-act="toFactory" data-arg="${f.weakness.area}" style="align-self:flex-start">Improve ${esc(f.weakness.label.toLowerCase())}: ${esc(f.weakness.areaLabel)} ›</button>` : ''}
  </section>`;
}
