// 10 fictional teams. Car attributes are 0-100. Each team has a distinct design philosophy:
// high-downforce cars trade top speed, low-drag cars trade cornering, etc.
// tier: 'contender' | 'established' | 'midfield' | 'struggling'

const car = (downforce, aero, topSpeed, power, mechGrip, braking, tyreMgmt, reliability, cooling) => ({
  downforce, aero, topSpeed, power, mechGrip, braking, tyreMgmt, reliability, cooling,
});

export const TEAMS = [
  {
    id: 'VAL', name: 'Valkyr Racing', color: '#2F6BFF', tier: 'contender',
    car: car(93, 92, 84, 91, 89, 89, 90, 87, 86),
    pitCrew: 90, strategy: { competence: 88, aggression: 55 },
    facilities: 92, development: 90, reputation: 94, budget: 140, expectation: 1,
    philosophy: 'All-round high-downforce benchmark',
  },
  {
    id: 'AUR', name: 'Aurex Motorsport', color: '#00C2A8', tier: 'contender',
    car: car(87, 91, 93, 94, 85, 88, 84, 90, 88),
    pitCrew: 88, strategy: { competence: 86, aggression: 45 },
    facilities: 90, development: 88, reputation: 90, budget: 140, expectation: 2,
    philosophy: 'Low-drag, power-unit led',
  },
  {
    id: 'MER', name: 'Meridian GP', color: '#E8A317', tier: 'contender',
    car: car(91, 88, 82, 87, 91, 87, 88, 81, 80),
    pitCrew: 84, strategy: { competence: 78, aggression: 68 },
    facilities: 86, development: 85, reputation: 88, budget: 138, expectation: 3,
    philosophy: 'Peaky high-downforce, fragile',
  },
  {
    id: 'KES', name: 'Kestrel Racing', color: '#FF7A1A', tier: 'established',
    car: car(85, 86, 87, 89, 84, 85, 85, 86, 85),
    pitCrew: 86, strategy: { competence: 84, aggression: 50 },
    facilities: 84, development: 82, reputation: 82, budget: 132, expectation: 4,
    philosophy: 'Balanced and dependable',
  },
  {
    id: 'HAL', name: 'Halcyon Grand Prix', color: '#9B5CFF', tier: 'established',
    car: car(84, 83, 83, 86, 86, 83, 91, 84, 83),
    pitCrew: 82, strategy: { competence: 80, aggression: 40 },
    facilities: 80, development: 78, reputation: 78, budget: 125, expectation: 5,
    philosophy: 'Tyre-friendly race car, weaker over one lap',
  },
  {
    id: 'NOV', name: 'Novaterra Racing', color: '#36B24A', tier: 'midfield',
    car: car(80, 82, 86, 86, 80, 82, 80, 81, 82),
    pitCrew: 80, strategy: { competence: 74, aggression: 58 },
    facilities: 74, development: 76, reputation: 70, budget: 115, expectation: 6,
    philosophy: 'Straight-line specialist customer team',
  },
  {
    id: 'IRO', name: 'Ironbark Racing', color: '#A0522D', tier: 'midfield',
    car: car(83, 79, 78, 83, 84, 82, 80, 79, 78),
    pitCrew: 78, strategy: { competence: 72, aggression: 62 },
    facilities: 72, development: 74, reputation: 66, budget: 108, expectation: 7,
    philosophy: 'Draggy downforce car, strong on twisty tracks',
  },
  {
    id: 'SOL', name: 'Solenne Motorsport', color: '#E6E6E6', tier: 'midfield',
    car: car(79, 80, 85, 85, 78, 80, 79, 85, 84),
    pitCrew: 80, strategy: { competence: 76, aggression: 45 },
    facilities: 70, development: 70, reputation: 64, budget: 105, expectation: 8,
    philosophy: 'Efficient and reliable, short of grip',
  },
  {
    id: 'COR', name: 'Corvane Racing', color: '#C21E56', tier: 'struggling',
    car: car(76, 77, 81, 83, 77, 78, 76, 73, 75),
    pitCrew: 72, strategy: { competence: 66, aggression: 60 },
    facilities: 64, development: 66, reputation: 58, budget: 92, expectation: 9,
    philosophy: 'Former winners in decline',
  },
  {
    id: 'TID', name: 'Tidewater GP', color: '#5AA9E6', tier: 'struggling',
    car: car(75, 76, 81, 82, 76, 77, 75, 77, 76),
    pitCrew: 74, strategy: { competence: 68, aggression: 52 },
    facilities: 60, development: 64, reputation: 52, budget: 85, expectation: 10,
    philosophy: 'Underfunded independent',
  },
];
