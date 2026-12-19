// 20 fictional drivers. Attributes 0-100.
// pace = race pace, quali = one-lap pace, consistency = lap-to-lap spread & mistake rate,
// aggression = willingness to attack (more passes, more incidents), awareness = avoids contact.

const d = (id, name, nat, age, team, a) => ({ id, name, nationality: nat, age, teamId: team, ...a });

export const DRIVERS = [
  d('KOV', 'Adrian Kovac', 'CRO', 29, 'VAL', { pace: 96, quali: 95, overtaking: 92, defending: 90, consistency: 93, tyreMgmt: 90, wet: 93, awareness: 90, aggression: 72, confidence: 85, experience: 88, potential: 96 }),
  d('VAR', 'Mateo Vargas', 'ARG', 24, 'VAL', { pace: 90, quali: 91, overtaking: 85, defending: 82, consistency: 84, tyreMgmt: 82, wet: 84, awareness: 82, aggression: 66, confidence: 75, experience: 60, potential: 93 }),
  d('THO', 'Elias Thorne', 'GBR', 33, 'AUR', { pace: 93, quali: 92, overtaking: 90, defending: 92, consistency: 92, tyreMgmt: 94, wet: 95, awareness: 93, aggression: 58, confidence: 80, experience: 95, potential: 93 }),
  d('ARA', 'Kenji Arakawa', 'JPN', 26, 'AUR', { pace: 91, quali: 93, overtaking: 86, defending: 84, consistency: 86, tyreMgmt: 84, wet: 86, awareness: 85, aggression: 64, confidence: 78, experience: 70, potential: 94 }),
  d('DUA', 'Rafael Duarte', 'POR', 31, 'MER', { pace: 92, quali: 90, overtaking: 91, defending: 88, consistency: 88, tyreMgmt: 88, wet: 88, awareness: 86, aggression: 75, confidence: 80, experience: 86, potential: 92 }),
  d('BRE', 'Noah Brennan', 'IRL', 22, 'MER', { pace: 87, quali: 89, overtaking: 84, defending: 78, consistency: 78, tyreMgmt: 76, wet: 80, awareness: 76, aggression: 80, confidence: 72, experience: 40, potential: 95 }),
  d('LAU', 'Sebastien Laurent', 'FRA', 35, 'KES', { pace: 88, quali: 86, overtaking: 86, defending: 91, consistency: 91, tyreMgmt: 92, wet: 89, awareness: 93, aggression: 50, confidence: 76, experience: 97, potential: 88 }),
  d('LIN', 'Oskar Lindqvist', 'SWE', 27, 'KES', { pace: 88, quali: 89, overtaking: 83, defending: 82, consistency: 85, tyreMgmt: 83, wet: 82, awareness: 84, aggression: 60, confidence: 74, experience: 72, potential: 89 }),
  d('BEL', 'Marco Bellandi', 'ITA', 30, 'HAL', { pace: 87, quali: 85, overtaking: 85, defending: 86, consistency: 87, tyreMgmt: 89, wet: 85, awareness: 86, aggression: 62, confidence: 72, experience: 82, potential: 87 }),
  d('OKA', 'Aiden Okafor', 'NGA', 21, 'HAL', { pace: 85, quali: 87, overtaking: 84, defending: 76, consistency: 76, tyreMgmt: 75, wet: 79, awareness: 74, aggression: 78, confidence: 70, experience: 25, potential: 97 }),
  d('MOR', 'Felipe Moraes', 'BRA', 29, 'NOV', { pace: 85, quali: 84, overtaking: 86, defending: 83, consistency: 82, tyreMgmt: 81, wet: 88, awareness: 80, aggression: 70, confidence: 70, experience: 76, potential: 85 }),
  d('HAR', 'Jonas Hartmann', 'GER', 34, 'NOV', { pace: 83, quali: 81, overtaking: 80, defending: 87, consistency: 89, tyreMgmt: 87, wet: 83, awareness: 89, aggression: 45, confidence: 68, experience: 92, potential: 83 }),
  d('MEN', 'Ravi Menon', 'IND', 25, 'IRO', { pace: 84, quali: 85, overtaking: 82, defending: 80, consistency: 80, tyreMgmt: 79, wet: 78, awareness: 79, aggression: 68, confidence: 68, experience: 55, potential: 88 }),
  d('REI', 'Callum Reid', 'SCO', 28, 'IRO', { pace: 83, quali: 82, overtaking: 81, defending: 84, consistency: 84, tyreMgmt: 82, wet: 84, awareness: 83, aggression: 55, confidence: 66, experience: 68, potential: 84 }),
  d('DAN', 'Pierre Danvers', 'BEL', 37, 'SOL', { pace: 82, quali: 79, overtaking: 80, defending: 88, consistency: 90, tyreMgmt: 90, wet: 86, awareness: 91, aggression: 42, confidence: 64, experience: 99, potential: 80 }),
  d('MIZ', 'Haruto Mizuno', 'JPN', 23, 'SOL', { pace: 83, quali: 85, overtaking: 81, defending: 76, consistency: 77, tyreMgmt: 76, wet: 77, awareness: 75, aggression: 74, confidence: 66, experience: 42, potential: 90 }),
  d('VOL', 'Dmitri Volkov', 'EST', 26, 'COR', { pace: 82, quali: 83, overtaking: 80, defending: 79, consistency: 79, tyreMgmt: 78, wet: 80, awareness: 77, aggression: 70, confidence: 62, experience: 58, potential: 85 }),
  d('IBA', 'Tomás Ibarra', 'MEX', 20, 'COR', { pace: 80, quali: 82, overtaking: 80, defending: 74, consistency: 72, tyreMgmt: 72, wet: 75, awareness: 70, aggression: 82, confidence: 64, experience: 12, potential: 94 }),
  d('ERI', 'Lars Eriksen', 'DEN', 32, 'TID', { pace: 81, quali: 80, overtaking: 79, defending: 83, consistency: 85, tyreMgmt: 84, wet: 81, awareness: 85, aggression: 52, confidence: 60, experience: 80, potential: 81 }),
  d('WHI', 'Cole Whitaker', 'USA', 22, 'TID', { pace: 79, quali: 81, overtaking: 78, defending: 74, consistency: 74, tyreMgmt: 73, wet: 72, awareness: 72, aggression: 76, confidence: 62, experience: 30, potential: 86 }),
];

// Free agents and reserve drivers without a race seat at the start of a career.
export const FREE_AGENTS = [
  d('SAN', 'Diego Santoro', 'ESP', 30, null, { pace: 83, quali: 82, overtaking: 82, defending: 81, consistency: 83, tyreMgmt: 82, wet: 80, awareness: 82, aggression: 60, confidence: 62, experience: 74, potential: 83 }),
  d('KAH', 'Mika Kahila', 'FIN', 24, null, { pace: 81, quali: 83, overtaking: 79, defending: 76, consistency: 77, tyreMgmt: 76, wet: 81, awareness: 76, aggression: 66, confidence: 62, experience: 34, potential: 89 }),
  d('ABE', 'Lucas Abernathy', 'AUS', 28, null, { pace: 80, quali: 79, overtaking: 81, defending: 80, consistency: 80, tyreMgmt: 79, wet: 78, awareness: 79, aggression: 63, confidence: 60, experience: 62, potential: 81 }),
  d('NIE', 'Jan Nielsen', 'NED', 21, null, { pace: 78, quali: 80, overtaking: 77, defending: 72, consistency: 71, tyreMgmt: 72, wet: 74, awareness: 70, aggression: 74, confidence: 60, experience: 15, potential: 92 }),
  d('COS', 'Rafael Costa', 'BRA', 33, null, { pace: 81, quali: 79, overtaking: 80, defending: 84, consistency: 86, tyreMgmt: 85, wet: 83, awareness: 86, aggression: 48, confidence: 60, experience: 88, potential: 81 }),
  d('PAR', 'Yuna Park', 'KOR', 23, null, { pace: 79, quali: 81, overtaking: 78, defending: 74, consistency: 75, tyreMgmt: 75, wet: 76, awareness: 75, aggression: 64, confidence: 60, experience: 22, potential: 90 }),
];
