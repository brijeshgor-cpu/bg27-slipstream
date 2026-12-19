// Pure statistics over result records. Everything shown in Career is computed here from the
// stored results, so standings and statistics always reconcile with what was raced.
import { normaliseRecord } from './season.js';

const recs = (results) => results.map(normaliseRecord);

/**
 * Championship standings for a season, with countback tie-break
 * (most Grand Prix wins, then most 2nd places, and so on).
 */
export function standings(results, season, drivers, teams, archive = null) {
  const arc = archive?.find((a) => a.season === season);
  if (arc) {
    return {
      season, archived: true,
      drivers: arc.drivers.map(([id, teamId, pts, wins]) => ({ id, teamId, pts, wins })),
      teams: arc.teams.map(([id, pts, wins]) => ({ id, pts, wins })),
    };
  }
  const rs = recs(results).filter((r) => r.season === season);
  const raced = new Set(rs.flatMap((r) => [...r.race, ...(r.sprint ?? [])].map((x) => x.id)));
  const d = new Map(drivers.map((x) => [x.id, { id: x.id, teamId: x.teamId, pts: 0, finishes: new Array(21).fill(0) }]));
  const t = new Map(teams.map((x) => [x.id, { id: x.id, pts: 0, finishes: new Array(21).fill(0) }]));
  for (const r of rs) {
    for (const rows of [r.sprint, r.race]) {
      if (!rows) continue;
      for (const row of rows) {
        const dr = d.get(row.id) ?? d.set(row.id, { id: row.id, teamId: row.teamId, pts: 0, finishes: new Array(21).fill(0) }).get(row.id);
        dr.pts += row.points;
        dr.teamId = row.teamId;
        const tm = t.get(row.teamId) ?? t.set(row.teamId, { id: row.teamId, pts: 0, finishes: new Array(21).fill(0) }).get(row.teamId);
        tm.pts += row.points;
        if (rows === r.race && row.pos) { dr.finishes[row.pos - 1]++; tm.finishes[row.pos - 1]++; }
      }
    }
  }
  const cmp = (a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    for (let i = 0; i < 21; i++) if (b.finishes[i] !== a.finishes[i]) return b.finishes[i] - a.finishes[i];
    return 0;
  };
  return {
    season,
    drivers: [...d.values()].filter((x) => !rs.length || raced.has(x.id)).sort(cmp).map(({ finishes, ...x }) => ({ ...x, wins: finishes[0] })),
    teams: [...t.values()].sort(cmp).map(({ finishes, ...x }) => ({ ...x, wins: finishes[0] })),
  };
}

function blank(id) {
  return { id, starts: 0, wins: 0, podiums: 0, poles: 0, fastestLaps: 0, points: 0, dnfs: 0, sprintWins: 0, best: null, finishSum: 0, finishes: 0, titles: 0 };
}

/** Per-driver (by = 'driver') or per-team (by = 'team') statistics. Optional season filter. */
const ARC = ['starts', 'wins', 'podiums', 'poles', 'fastestLaps', 'points', 'dnfs', 'sprintWins', 'best', 'finishSum', 'finishes'];

export function careerStats(results, { by = 'driver', season = null, champions = [], archive = null } = {}) {
  const out = new Map();
  const get = (id) => out.get(id) ?? out.set(id, blank(id)).get(id);
  // Archived (compressed) seasons contribute their stored totals.
  for (const a of archive ?? []) {
    if (season != null && a.season !== season) continue;
    for (const [id, arr] of Object.entries(by === 'driver' ? a.dstats : a.tstats)) {
      const s = get(id);
      ARC.forEach((k, i) => {
        if (k === 'best') { if (arr[i] != null) s.best = s.best == null ? arr[i] : Math.min(s.best, arr[i]); } else s[k] += arr[i];
      });
    }
  }
  const key = (row) => (by === 'driver' ? row.id : row.teamId);
  for (const r of recs(results)) {
    if (season != null && r.season !== season) continue;
    const seenTeam = new Set();
    for (const row of r.race) {
      const s = get(key(row));
      if (by === 'driver' || !seenTeam.has(row.teamId)) { if (by === 'team') seenTeam.add(row.teamId); s.starts++; }
      s.points += row.points;
      if (row.pos === 1) s.wins++;
      if (row.pos && row.pos <= 3) s.podiums++;
      if (row.status === 'dnf') s.dnfs++;
      if (row.pos) { s.best = s.best == null ? row.pos : Math.min(s.best, row.pos); s.finishSum += row.pos; s.finishes++; }
    }
    for (const row of r.sprint ?? []) {
      const s = get(key(row));
      s.points += row.points;
      if (row.pos === 1) s.sprintWins++;
    }
    if (r.quali?.pole) {
      const poleRow = r.race.find((x) => x.id === r.quali.pole);
      if (poleRow) get(key(poleRow)).poles++;
    }
    if (r.fastest) {
      const fr = r.race.find((x) => x.id === r.fastest.car);
      if (fr) get(key(fr)).fastestLaps++;
    }
  }
  for (const c of champions) {
    const id = by === 'driver' ? c.driver : c.team;
    if (id && (season == null || c.season === season)) get(id).titles++;
  }
  return [...out.values()].map((s) => ({ ...s, avgFinish: s.finishes ? s.finishSum / s.finishes : null }));
}

/** Champions per completed season. */
export function champions(results, lastCompletedSeason, drivers, teams, archive = null) {
  const out = [];
  for (let s = 1; s <= lastCompletedSeason; s++) {
    const st = standings(results, s, drivers, teams, archive);
    if (!st.drivers.length || st.drivers[0].pts === 0) continue;
    out.push({ season: s, driver: st.drivers[0].id, driverPts: st.drivers[0].pts, team: st.teams[0].id, teamPts: st.teams[0].pts, margin: st.drivers[0].pts - (st.drivers[1]?.pts ?? 0) });
  }
  return out;
}

/** All-time leaders for a handful of categories. */
export function records(results, champs = [], archive = null) {
  const ds = careerStats(results, { by: 'driver', champions: champs, archive });
  const ts = careerStats(results, { by: 'team', champions: champs, archive });
  const top = (arr, k, n = 3) => [...arr].filter((x) => x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, n).map((x) => ({ id: x.id, value: x[k] }));
  return {
    drivers: { titles: top(ds, 'titles'), wins: top(ds, 'wins'), poles: top(ds, 'poles'), podiums: top(ds, 'podiums'), points: top(ds, 'points') },
    teams: { titles: top(ts, 'titles'), wins: top(ts, 'wins'), poles: top(ts, 'poles'), points: top(ts, 'points') },
  };
}
