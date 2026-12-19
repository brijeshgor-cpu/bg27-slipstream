// Sporting & technical regulations. Everything era-specific lives here so that
// regulation changes are data, not code. A career season holds a copy of this object.

export const COMPOUNDS = Object.freeze({
  S: { id: 'S', name: 'Soft', dry: true, offset: 0.0, deg: 0.075, life: 19, warmup: 0.15 },
  M: { id: 'M', name: 'Medium', dry: true, offset: 0.45, deg: 0.048, life: 29, warmup: 0.35 },
  H: { id: 'H', name: 'Hard', dry: true, offset: 0.80, deg: 0.032, life: 42, warmup: 0.7 },
  I: { id: 'I', name: 'Intermediate', dry: false, offset: 0.0, deg: 0.050, life: 32, warmup: 0.4 },
  W: { id: 'W', name: 'Wet', dry: false, offset: 0.0, deg: 0.040, life: 40, warmup: 0.5 },
});

export const DRY_COMPOUNDS = ['S', 'M', 'H'];

export function defaultRegulations() {
  return {
    era: 'Ground-effect era',
    points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
    sprintPoints: [8, 7, 6, 5, 4, 3, 2, 1],
    sprint: {
      distanceKm: 100,
      mandatoryTwoCompounds: false,
      qualifying: {
        format: 'knockout',
        segments: [
          { name: 'SQ1', minutes: 12, runs: 1, advance: 15 },
          { name: 'SQ2', minutes: 10, runs: 1, advance: 10 },
          { name: 'SQ3', minutes: 8, runs: 1, advance: null },
        ],
      },
    },
    fastestLapPoint: false,
    mandatoryTwoCompounds: true,
    overtakingAid: { enabled: true, bonus: 0.55, activationGap: 1.0, fromLap: 3 },
    qualifying: {
      format: 'knockout',
      segments: [
        { name: 'Q1', minutes: 18, runs: 2, advance: 15 },
        { name: 'Q2', minutes: 15, runs: 2, advance: 10 },
        { name: 'Q3', minutes: 12, runs: 2, advance: null },
      ],
    },
    safetyCar: true,
    // Lapped cars are waved past the safety car before the restart and rejoin at the back.
    lappedCarsMayUnlap: true,
    virtualSafetyCar: true,
    redFlags: true,
    freeTyreChangeUnderRedFlag: true,
    trackLimitWarnings: 3,
    timePenalty: 5,
    fuel: { startKg: 100, effectPerKg: 0.032 },
    // Hazard scale factors (global calibration knobs, validated by tools/validate.js)
    hazards: {
      mistake: 0.0022,
      mechanical: 0.00052,
      puncture: 0.00008,
      collisionPerAttempt: 0.012,
      debrisPerLap: 0.0012,
    },
    // Weekend format: 'standard' | 'sprint'
    weekendFormats: {
      standard: ['FP1', 'FP2', 'FP3', 'Q', 'R'],
      sprint: ['FP1', 'SQ', 'S', 'Q', 'R'],
    },
    // Financial regulations (used from Phase 4)
    costCap: 130_000_000,
    aeroTestingSliding: [0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 1.00, 1.05, 1.10, 1.15],
  };
}

/** Laps for a sprint at this circuit (about 100 km). */
export function sprintLaps(regs, circuit) {
  return Math.ceil(regs.sprint.distanceKm / circuit.lengthKm);
}

/** Regulations as they apply to a sprint race: sprint points, no compound rule, less fuel. */
export function sprintRegs(regs, circuit) {
  const laps = sprintLaps(regs, circuit);
  return {
    ...regs,
    points: regs.sprintPoints,
    mandatoryTwoCompounds: regs.sprint.mandatoryTwoCompounds,
    qualifying: regs.sprint.qualifying,
    fuel: { ...regs.fuel, startKg: regs.fuel.startKg * (laps + 1) / (circuit.laps + 1) },
  };
}
