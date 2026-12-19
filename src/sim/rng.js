// Seeded randomness.
//
// Two kinds of generator:
//  1. Counter-based (stateless) draws: rand(seed, a, b, c, d). The value depends only on
//     the keys, never on how many draws happened before. The race engine uses this so that
//     changing one decision (e.g. pit 5 laps earlier) does not reshuffle every later random
//     number. That gives "common random numbers" for Strategy Replay counterfactuals and
//     makes A/B validation of a single factor far less noisy.
//  2. A sequential stream (mulberry32) for world generation where order is fixed.

function mix(h, k) {
  k = Math.imul(k | 0, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Uniform [0,1) determined entirely by (seed, a, b, c, d). */
export function rand(seed, a = 0, b = 0, c = 0, d = 0) {
  let h = seed | 0;
  h = mix(h, a);
  h = mix(h, b);
  h = mix(h, c);
  h = mix(h, d);
  return fmix(h ^ 16) / 4294967296;
}

/** Standard normal from counter-based draws (Box-Muller). */
export function gauss(seed, a = 0, b = 0, c = 0, d = 0) {
  const u1 = Math.max(rand(seed, a, b, c, d * 2 + 1), 1e-12);
  const u2 = rand(seed, a, b, c, d * 2 + 2);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Hash a string to a 32-bit int (for deriving sub-seeds from names). */
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function deriveSeed(seed, ...keys) {
  return Math.floor(rand(seed, ...keys) * 4294967296) | 0;
}

/** Sequential PRNG stream (mulberry32). */
export function createStream(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    gauss: () => {
      const u1 = Math.max(next(), 1e-12);
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * next());
    },
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

/** Purpose codes keep counter-based draws for different things independent. */
export const P = Object.freeze({
  LAP_NOISE: 1,
  MISTAKE: 2,
  MISTAKE_KIND: 3,
  MECH: 4,
  PASS: 5,
  COLLISION: 6,
  PIT_STOP: 7,
  START: 8,
  WEATHER: 9,
  NEUTRAL: 10,
  TRACK_LIMITS: 11,
  PUNCTURE: 12,
  HOLD: 13,
  QUALI: 14,
  QUALI_TRAFFIC: 15,
  QUALI_ERR: 16,
  STRATEGY: 17,
  AI: 18,
  PENALTY: 19,
  TEMP: 20,
  DEBRIS: 21,
  RED_FLAG: 22,
  // Career layer
  DEV: 30,
  MARKET: 31,
  SPONSOR: 32,
  STAFF: 33,
  CAREER: 34,
  AGE: 35,
  ERA: 36,
  BOARD: 37,
  DILEMMA: 38,
});
