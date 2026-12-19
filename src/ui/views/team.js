import { playerTeam, getWorld } from '../store.js';
import { esc, attrBar } from '../components.js';

export function render() {
  const t = playerTeam();
  const drivers = getWorld().drivers.filter((d) => d.teamId === t.id);
  return `<div class="stack">
    <div><div class="eyebrow">Team</div><h1>${esc(t.name)}</h1></div>
    <div class="grid stats section">
      <div class="stat"><span class="v">$${t.budget}M</span><span class="k">Budget</span></div>
      <div class="stat"><span class="v">${t.facilities}</span><span class="k">Facilities</span></div>
      <div class="stat"><span class="v">${t.pitCrew}</span><span class="k">Pit crew</span></div>
      <div class="stat"><span class="v">${t.strategy.competence}</span><span class="k">Strategy dept.</span></div>
      <div class="stat"><span class="v">${t.reputation}</span><span class="k">Reputation</span></div>
    </div>
    <div class="grid two">${drivers.map((d) => `
      <section class="section stack" style="gap:10px">
        <div class="row between"><h2 style="margin:0">${esc(d.name)}</h2><span class="badge">${esc(d.nationality)} · ${d.age}</span></div>
        ${attrBar('Race pace', d.pace)}${attrBar('Qualifying', d.quali)}${attrBar('Overtaking', d.overtaking)}${attrBar('Defending', d.defending)}
        <details><summary>More attributes</summary><div class="stack" style="gap:10px;padding-top:8px">
          ${attrBar('Consistency', d.consistency)}${attrBar('Tyre management', d.tyreMgmt)}${attrBar('Wet weather', d.wet)}
          ${attrBar('Race awareness', d.awareness)}${attrBar('Aggression', d.aggression, { min: 30 })}${attrBar('Confidence', d.confidence, { min: 40 })}
          ${attrBar('Experience', d.experience, { min: 0 })}${attrBar('Potential', d.potential)}
        </div></details>
      </section>`).join('')}</div>
    <div class="notice">Contracts, salaries, staff (technical director, chief designer, race engineers, sporting director) and finances arrive in Phase 4.</div>
  </div>`;
}
export const actions = {};
