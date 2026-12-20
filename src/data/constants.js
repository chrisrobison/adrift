import { rad } from '../math/mat4.js';

/* Simulation & world constants */
export const GRAV = 9.81;
export const N = 256, LOGN = 8;
export const CAS = [1033, 187, 37, 7.9], NC = 4;
export const BANDS = CAS.map((L, i) => [i ? 12 * Math.PI / L : 0, i < NC - 1 ? 12 * Math.PI / CAS[i + 1] : 1e9]);
export const NR = 512, LOGNR = 9, LR = 256, RTEX = LR / NR;
export const LOOP = 1000, SKY = 96, PROBES = 2, MAXF = 512;
export const WATER = [0.0009, 0.0046, 0.0074];

/* World axes: +x is east, -z is north, y is up. Bearings are compass degrees (0 = north, 90 = east). */
export const TIME_SCALE = 2;              // game minutes per real second (1 game hour = 30 s)
export const START_MIN = 6 * 60 + 20;     // day 1, 06:20
export const WRECK = [20, 85];
export const LANE_Z = -4200, FAR_LANE_Z = -9500;
export const CURRENT = [0.2, -0.055];     // m/s, drifting east-north-east
export const SWELL_BEARING = 110;
export const TANK = 20;
export const SAVE_KEY = 'adrift-save-v1';
export const FOOT = { walk: 2.5, run: 5 };
export const SPECIAL_TINT = [0.1, 0.14, 0.1];

export const bearingVec = b => [Math.sin(rad(b)), -Math.cos(rad(b))];
export const toBearing = (dx, dz) => ((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
export const thOfBearing = b => Math.atan2(-Math.cos(rad(b)), Math.sin(rad(b)));
export const cardinal = b => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(b / 45) % 8];
export const outwardYaw = a => Math.atan2(Math.cos(a), Math.sin(a));
export const dayOf = t => Math.floor(t / 1440) + 1;
export const hourOf = t => (t / 60) % 24;
export const period = h => h < 5 ? 'Deep night' : h < 6.5 ? 'Dawn' : h < 11 ? 'Morning' : h < 13 ? 'Midday' : h < 17 ? 'Afternoon' : h < 19 ? 'Sunset' : h < 22 ? 'Evening' : 'Night';
