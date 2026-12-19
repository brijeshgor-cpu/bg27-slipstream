// Deterministic fictional names for generated staff, drivers and sponsors.
import { rand } from '../sim/rng.js';

const FIRST = ['Alex', 'Bruno', 'Carla', 'Dario', 'Elena', 'Femi', 'Greta', 'Hugo', 'Ines', 'Jakub', 'Kaia', 'Luca',
  'Maren', 'Nikhil', 'Olga', 'Paolo', 'Quinn', 'Rosa', 'Stefan', 'Tamsin', 'Ugo', 'Vera', 'Wes', 'Xavi', 'Yara', 'Zane',
  'Amara', 'Bastien', 'Chloe', 'Diego', 'Emeka', 'Freya', 'Gideon', 'Hana', 'Ilya', 'Jonas', 'Keiko', 'Lior', 'Mateus', 'Nadia'];
const LAST = ['Albrecht', 'Bianchi', 'Castell', 'Dufour', 'Eklund', 'Ferreira', 'Grant', 'Hollis', 'Ivers', 'Jansen',
  'Kowal', 'Lindgren', 'Moreau', 'Nakamura', 'Oduya', 'Petrov', 'Quist', 'Rossi', 'Sato', 'Thibault', 'Ulmer', 'Varga',
  'Wexley', 'Yilmaz', 'Zeller', 'Achebe', 'Brandt', 'Cortez', 'Dalton', 'Esposito', 'Falk', 'Gallo', 'Haas', 'Ibsen',
  'Joubert', 'Kane', 'Lasso', 'Marsh', 'Novak', 'Orsini'];
const NAT = ['GBR', 'ITA', 'GER', 'FRA', 'ESP', 'NED', 'JPN', 'AUS', 'USA', 'BRA', 'SWE', 'FIN', 'POL', 'CAN', 'NZL', 'SUI', 'AUT', 'BEL'];

const SPONSOR_A = ['Helix', 'Northwind', 'Quanta', 'Lumen', 'Arcadia', 'Vertex', 'Orbis', 'Stratos', 'Kinetic', 'Monarch',
  'Pioneer', 'Silverline', 'Cobalt', 'Everest', 'Zenith', 'Atlas', 'Nimbus', 'Solace', 'Tessera', 'Verdant'];
const SPONSOR_B = ['Energy', 'Bank', 'Logistics', 'Telecom', 'Watches', 'Cloud', 'Air', 'Mobility', 'Beverages', 'Insurance',
  'Labs', 'Motors', 'Capital', 'Systems', 'Apparel', 'Fuels'];

const pick = (arr, seed, a, b) => arr[Math.floor(rand(seed, 77, a, b) * arr.length)];

export function personName(seed, k) {
  return `${pick(FIRST, seed, k, 1)} ${pick(LAST, seed, k, 2)}`;
}
export function nationality(seed, k) { return pick(NAT, seed, k, 3); }
export function sponsorName(seed, k) { return `${pick(SPONSOR_A, seed, k, 4)} ${pick(SPONSOR_B, seed, k, 5)}`; }
