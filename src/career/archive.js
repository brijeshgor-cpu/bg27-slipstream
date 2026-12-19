// Data budget. Full result records are kept for the most recent seasons only; older seasons are
// compressed into a per-season summary that still answers every standings and statistics
// question the game asks (the summary is computed from the records, so totals reconcile).
import { standings, careerStats } from './stats.js';

export const KEEP_FULL_SEASONS = 3;
const STAT = ['starts', 'wins', 'podiums', 'poles', 'fastestLaps', 'points', 'dnfs', 'sprintWins', 'best', 'finishSum', 'finishes'];

/** Compress one season's records. */
export function archiveSeason(results, season, drivers = [], teams = []) {
  const st = standings(results, season, drivers, teams);
  const pack = (rows) => Object.fromEntries(rows.map((s) => [s.id, STAT.map((k) => s[k])]));
  return {
    season,
    rounds: results.filter((r) => r.season === season).length,
    drivers: st.drivers.map((d) => [d.id, d.teamId, d.pts, d.wins]),
    teams: st.teams.map((t) => [t.id, t.pts, t.wins]),
    dstats: pack(careerStats(results, { by: 'driver', season })),
    tstats: pack(careerStats(results, { by: 'team', season })),
  };
}

/** Move seasons older than the keep window from results into the archive. Mutates career. */
export function compactCareer(career, drivers, teams) {
  const latest = Math.max(0, ...career.results.map((r) => r.season));
  const cutoff = latest - KEEP_FULL_SEASONS;
  if (cutoff < 1) return 0;
  career.archive ??= [];
  const old = [...new Set(career.results.filter((r) => r.season <= cutoff).map((r) => r.season))].sort((a, b) => a - b);
  for (const s of old) {
    if (career.archive.some((a) => a.season === s)) continue;
    career.archive.push(archiveSeason(career.results, s, drivers, teams));
  }
  career.results = career.results.filter((r) => r.season > cutoff);
  return old.length;
}

/** Standings for an archived season in the shape stats.standings() returns. */
export function archivedStandings(entry) {
  return {
    season: entry.season, archived: true,
    drivers: entry.drivers.map(([id, teamId, pts, wins]) => ({ id, teamId, pts, wins })),
    teams: entry.teams.map(([id, pts, wins]) => ({ id, pts, wins })),
  };
}

/** Unpack an archived stats line. */
export const unpackStats = (id, arr) => Object.fromEntries([['id', id], ...STAT.map((k, i) => [k, arr[i]])]);
export { STAT as ARCHIVE_STATS };
