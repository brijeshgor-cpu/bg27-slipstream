// Qualifying plan: the choices a team makes before qualifying, and the Soft tyre allocation
// that links qualifying to the race. AI teams use the same rules with a default plan.
//
//  trim      'quali' | 'balanced' | 'race'   one-lap pace vs race tyre wear
//  q1Tyre    'S' | 'M'                        Mediums in Q1 save a Soft set per run (dry only)
//  runs      'two' | 'one'                    one late run per segment saves sets, no second chance
//  approach  'safe' | 'normal' | 'allout'     lap time vs mistakes and deleted laps

export const QPLAN_DEFAULT = Object.freeze({ trim: 'balanced', q1Tyre: 'S', runs: 'two', approach: 'normal' });

/** Seconds per 90 s lap in qualifying (scaled by circuit) and race tyre-wear factor. */
export const TRIM = Object.freeze({
  quali: { label: 'Qualifying', q: -0.12, wear: 1.07, blurb: 'Faster over one lap, harder on tyres in the race' },
  balanced: { label: 'Balanced', q: 0, wear: 1, blurb: 'No trade-off either way' },
  race: { label: 'Race', q: 0.10, wear: 0.95, blurb: 'Slower over one lap, kinder to tyres in the race' },
});

export const APPROACH = Object.freeze({
  safe: { label: 'Safe', q: 0.06, err: 0.5, limits: 0.5, blurb: 'Fewer mistakes and deleted laps, a little slower' },
  normal: { label: 'Normal', q: 0, err: 1, limits: 1, blurb: 'The driver\'s usual limit' },
  allout: { label: 'All-out', q: -0.11, err: 1.6, limits: 1.5, blurb: 'Faster, but far more mistakes and deleted laps' },
});

export const RUNS = Object.freeze({
  two: { label: 'Two runs', blurb: 'A banker lap, then a second go. Uses a Soft set per run.' },
  one: { label: 'One late run', blurb: 'One run at the end, on the fastest track in clear air. Saves Softs, no second chance.' },
});

export const Q1_TYRE = Object.freeze({
  S: { label: 'Soft', blurb: 'Fastest. Uses Soft sets.' },
  M: { label: 'Medium', blurb: 'About 0.3s slower: saves Softs, risks going out in Q1.' },
});

/** New Soft sets per driver for a qualifying session and the race that follows it. */
export const SOFT_SETS = Object.freeze({ gp: 6, sprint: 3 });

/** A used (qualifying) Soft set starts the race with this many laps of wear on it. */
export const USED_SOFT_LAPS = 2.5;

export const planFor = (plan) => ({ ...QPLAN_DEFAULT, ...(plan ?? {}) });

/** AI default: the strongest cars risk Mediums in Q1 to keep a fresh set of Softs. */
export function aiPlan(team) {
  return { ...QPLAN_DEFAULT, q1Tyre: (team?.expectation ?? 10) <= 2 ? 'M' : 'S' };
}

/**
 * Soft sets a plan uses in a dry session if the driver reaches the final segment, and how
 * many that leaves for the race.
 */
export function softUse(plan, segments, allocation) {
  const p = planFor(plan);
  let used = 0;
  segments.forEach((seg, si) => {
    const runs = p.runs === 'one' ? 1 : seg.runs;
    if (!(si === 0 && p.q1Tyre === 'M')) used += runs;
  });
  return { used, fresh: Math.max(0, allocation - used) };
}
