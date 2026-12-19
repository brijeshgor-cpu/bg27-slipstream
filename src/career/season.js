// Turning a finished weekend into a compact, permanent result record.
// Records are the single source of truth: standings, stats and records are derived from them.

const row = (r) => ({
  pos: r.pos, id: r.id, teamId: r.teamId, grid: r.grid, status: r.status, reason: r.reason ?? null,
  points: r.points, stops: r.stops, gap: r.gap ?? null, lapsDown: r.lapsDown ?? 0, time: r.time ?? null,
});

const quali = (q) => (q ? { grid: q.times.map((t) => t.id), pole: q.times[0].id, poleTime: q.times[0].time } : null);

export function buildRoundRecord(ws, season) {
  return {
    season, round: ws.round, circuitId: ws.circuitId, format: ws.format ?? 'standard',
    quali: quali(ws.quali),
    sprintQuali: quali(ws.sq),
    sprint: ws.sprintResult ? ws.sprintResult.rows.map(row) : null,
    race: ws.result.rows.map(row),
    fastest: ws.result.fastest ? { car: ws.result.fastest.car, time: ws.result.fastest.time, lap: ws.result.fastest.lap } : null,
    stats: { overtakes: ws.result.stats.overtakes, sc: ws.result.stats.sc, vsc: ws.result.stats.vsc, redFlags: ws.result.stats.redFlags },
    orders: [...(ws.sprintResult?.stats.orders ?? []), ...(ws.result.stats.orders ?? [])],
  };
}

/** Older (Phase 2) records stored race rows as `rows`. */
export function normaliseRecord(r) {
  if (r.race) return r;
  return { ...r, format: r.format ?? 'standard', race: r.rows, sprint: null, quali: r.quali ?? (r.grid ? { grid: r.grid, pole: r.grid[0], poleTime: null } : null), sprintQuali: null };
}
