// 24 fictional circuits inspired by real-world circuit archetypes.
// profile: share of lap time decided by high-speed corners (hs), low-speed corners (ls),
//          straights (st) and braking zones (br). Sums to 1.
// overtaking: difficulty 0 (easy) .. 1 (near impossible)
// deg: tyre degradation multiplier; evo: seconds of track evolution across the weekend
// incident: incident-risk multiplier (walls, kerbs); scBias: chance an incident needs a full SC
// rain: probability a race weekend sees rain; temp: typical track temperature (C)

const c = (id, name, location, archetype, km, laps, baseLap, hs, ls, st, br, o) => ({
  id, name, location, archetype, lengthKm: km, laps, baseLap,
  profile: { hs, ls, st, br },
  overtaking: o.ovt, deg: o.deg, evo: o.evo ?? 0.6, pitLoss: o.pit, incident: o.inc ?? 1,
  scBias: o.sc ?? 0.5, rain: o.rain ?? 0.08, temp: o.temp ?? 38, street: !!o.street,
  sprint: !!o.sprint, trackLimits: o.tl ?? 1, dirtyAir: o.da ?? 1,
});

export const CIRCUITS = [
  c('SAH', 'Sahran International', 'Desert Gulf', 'Abrasive desert night circuit', 5.41, 57, 93.0, 0.20, 0.30, 0.30, 0.20, { ovt: 0.30, deg: 1.40, pit: 23.0, sc: 0.45, rain: 0.01, temp: 32 }),
  c('QAS', 'Qasr Corniche', 'Red Sea Coast', 'High-speed street circuit', 6.17, 50, 90.0, 0.45, 0.10, 0.35, 0.10, { ovt: 0.40, deg: 0.85, pit: 20.0, inc: 1.6, sc: 0.75, street: true, temp: 34, tl: 0.6 }),
  c('ALB', 'Albury Park', 'Southern Lakes', 'Fast parkland street hybrid', 5.28, 58, 80.5, 0.35, 0.25, 0.25, 0.15, { ovt: 0.55, deg: 0.95, pit: 19.5, inc: 1.3, sc: 0.65, rain: 0.12, temp: 30 }),
  c('SUZ', 'Suzaku Hills', 'Eastern Isles', 'Flowing figure-of-eight classic', 5.81, 53, 92.5, 0.55, 0.15, 0.20, 0.10, { ovt: 0.70, deg: 1.20, pit: 22.5, rain: 0.25, temp: 30 }),
  c('LIA', 'Lianhua International', 'Yangtze Delta', 'Long-straight modern circuit', 5.45, 56, 95.5, 0.25, 0.30, 0.30, 0.15, { ovt: 0.40, deg: 1.10, pit: 22.0, rain: 0.18, temp: 28, sprint: true }),
  c('BAY', 'Bayfront Autodrome', 'Gulf Coast', 'Semi-permanent marina layout', 5.41, 57, 90.5, 0.25, 0.30, 0.30, 0.15, { ovt: 0.50, deg: 1.00, pit: 20.5, inc: 1.2, sc: 0.6, rain: 0.15, temp: 48, sprint: true }),
  c('CAS', 'Castellano Circuit', 'Northern Hills', 'Old-school narrow parkland', 4.91, 63, 77.5, 0.30, 0.35, 0.20, 0.15, { ovt: 0.82, deg: 0.90, pit: 28.0, inc: 1.1, rain: 0.15, temp: 36, tl: 1.3 }),
  c('AZU', 'Port Azure Street', 'Riviera', 'Tight harbour street circuit', 3.34, 78, 74.5, 0.05, 0.70, 0.05, 0.20, { ovt: 0.97, deg: 0.55, pit: 19.5, inc: 1.5, sc: 0.75, street: true, rain: 0.10, temp: 40, evo: 1.2, da: 1.4 }),
  c('ILE', 'Île Fleuve', 'River Island', 'Stop-start semi-street', 4.36, 70, 75.0, 0.10, 0.30, 0.30, 0.30, { ovt: 0.45, deg: 0.95, pit: 18.5, inc: 1.6, sc: 0.70, rain: 0.25, temp: 35, evo: 1.0 }),
  c('MON', 'Montserrat Ridge', 'Catalan Coast', 'Aero benchmark test track', 4.66, 66, 78.0, 0.45, 0.30, 0.15, 0.10, { ovt: 0.72, deg: 1.30, pit: 22.0, rain: 0.06, temp: 42 }),
  c('ALP', 'Alpenring', 'Styrian Valley', 'Short power circuit', 4.32, 71, 67.0, 0.25, 0.20, 0.35, 0.20, { ovt: 0.33, deg: 1.05, pit: 20.5, rain: 0.22, temp: 38, tl: 1.8, sprint: true }),
  c('WEX', 'Wexmoor Aerodrome', 'Midlands', 'Ultra high-speed airfield', 5.89, 52, 89.5, 0.60, 0.10, 0.22, 0.08, { ovt: 0.48, deg: 1.20, pit: 20.0, rain: 0.30, temp: 30 }),
  c('DNB', 'Danube Ring', 'Central Plains', 'Twisty bowl, hard to pass', 4.38, 70, 79.0, 0.15, 0.60, 0.10, 0.15, { ovt: 0.88, deg: 1.15, pit: 20.5, rain: 0.10, temp: 45 }),
  c('ARD', 'Ardenne Forest', 'Ardennes', 'Long, fast, elevation-rich', 7.00, 44, 107.0, 0.40, 0.15, 0.35, 0.10, { ovt: 0.30, deg: 1.05, pit: 18.5, rain: 0.40, temp: 26, sprint: true }),
  c('DUI', 'Duinkerk Dunes', 'North Sea Coast', 'Banked seaside rollercoaster', 4.26, 72, 73.0, 0.45, 0.35, 0.10, 0.10, { ovt: 0.85, deg: 1.05, pit: 21.0, rain: 0.25, temp: 30, tl: 1.2 }),
  c('PAR', 'Parco Reale', 'Royal Park', 'Temple of speed, low downforce', 5.79, 53, 82.5, 0.15, 0.10, 0.55, 0.20, { ovt: 0.35, deg: 0.90, pit: 24.0, rain: 0.08, temp: 38 }),
  c('CAP', 'Caspian Boulevard', 'Caspian Shore', 'Castle street circuit, huge straight', 6.00, 51, 105.0, 0.05, 0.40, 0.45, 0.10, { ovt: 0.35, deg: 0.70, pit: 20.5, inc: 1.5, sc: 0.75, street: true, temp: 40, sprint: true }),
  c('LCN', 'Lion City Night', 'Equatorial Strait', 'Humid night street circuit', 4.94, 62, 95.5, 0.05, 0.65, 0.15, 0.15, { ovt: 0.85, deg: 0.95, pit: 27.5, inc: 1.6, sc: 0.85, street: true, rain: 0.18, temp: 36, evo: 1.2 }),
  c('LON', 'Lone Star Raceway', 'Central Prairie', 'Modern multi-character circuit', 5.51, 56, 98.0, 0.35, 0.25, 0.25, 0.15, { ovt: 0.45, deg: 1.15, pit: 21.0, rain: 0.08, temp: 38, tl: 1.5, sprint: true }),
  c('SIE', 'Sierra Madre Autódromo', 'High Plateau', 'Thin-air stadium circuit', 4.30, 71, 80.5, 0.20, 0.35, 0.35, 0.10, { ovt: 0.50, deg: 0.95, pit: 22.0, rain: 0.06, temp: 44 }),
  c('SVE', 'Serra Verde', 'Highland Basin', 'Anti-clockwise bowl, rain-prone', 4.31, 71, 73.0, 0.30, 0.30, 0.30, 0.10, { ovt: 0.38, deg: 1.00, pit: 20.5, inc: 1.2, sc: 0.65, rain: 0.40, temp: 40, sprint: true }),
  c('NEO', 'Neon Strip', 'Desert Boulevard', 'Cold night street circuit', 6.20, 50, 96.0, 0.05, 0.25, 0.60, 0.10, { ovt: 0.30, deg: 0.75, pit: 20.5, inc: 1.3, sc: 0.65, street: true, temp: 18 }),
  c('PEA', 'Pearl Gulf', 'Peninsula', 'Flowing high-speed, tyre-killer', 5.42, 57, 84.0, 0.60, 0.15, 0.17, 0.08, { ovt: 0.55, deg: 1.45, pit: 25.0, rain: 0.01, temp: 32, tl: 1.4, sprint: true }),
  c('MAR', 'Marina Dusk', 'Gulf Island', 'Twilight finale circuit', 5.28, 58, 87.0, 0.20, 0.35, 0.30, 0.15, { ovt: 0.45, deg: 0.90, pit: 21.5, rain: 0.01, temp: 30 }),
];

export const DEFAULT_CALENDAR = CIRCUITS.map((x) => x.id);
