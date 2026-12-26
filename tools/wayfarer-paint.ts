import { noise, type Rgb } from './mage-face-paint.ts';
import { bell, ease, type Point } from './wayfarer-sculpt.ts';

export interface Finish {
  readonly color: Rgb;
  readonly roughness: number;
  readonly height: number;
}

const IRIS = {
  x: 0.518, y: 0.502, width: 0.095, height: 0.086,
  pupil: [9, 6, 7],
  outer: [39, 25, 23],
  fibres: [111, 72, 45],
  amber: [155, 105, 61],
  white: [191, 188, 181],
  edge: [159, 109, 105],
} as const;

const SKIN = {
  shadow: [64, 52, 49],
  blood: [184, 85, 71],
  line: [75, 39, 31],
  freckle: [88, 46, 31],
  scar: [225, 176, 147],
  scarEdge: [133, 60, 54],
} as const;

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const amount: number = Math.min(1, Math.max(0, t));
  return [a[0] + amount * (b[0] - a[0]), a[1] + amount * (b[1] - a[1]), a[2] + amount * (b[2] - a[2])];
}

function shade(a: Rgb, light: number): Rgb {
  return [a[0] * light, a[1] * light, a[2] * light];
}

export function eyeFinish(u: number, v: number): Finish {
  const x: number = (u - IRIS.x) / IRIS.width;
  const y: number = (v - IRIS.y) / IRIS.height;
  const r: number = Math.hypot(x, y);
  const edge: number = ease(1.08, 2.77, r);
  const upper: number = ease(0.08, -1.15, y);
  const white: Rgb = shade(mix(IRIS.white, IRIS.edge, edge), 1 - 0.22 * upper);
  const coat: number = 0.315 + edge * 0.17 + upper * 0.045;
  if (r >= 1.05) return { color: white, roughness: coat, height: 0 };
  const angle: number = Math.atan2(y, x);
  const rays = (frequency: number, warp: number): number => noise(Math.cos(angle) * frequency + warp * r, Math.sin(angle) * frequency + 30);
  const grain: number = rays(52, 6);
  const spokes: number = 0.6 * rays(13, 2) + 0.4 * grain;
  const pupil: number = ease(0.39, 0.44, r);
  const ring: number = bell(r - 0.5 - 0.12 * rays(17, 3), 0.095);
  const border: number = ease(0.77, 0.96, r + 0.035 * grain);
  const iris: Rgb = mix(mix(IRIS.fibres, IRIS.amber, ring), IRIS.outer, border);
  const lit: Rgb = shade(iris, (0.54 + 0.76 * spokes) * (0.8 + 0.26 * y));
  const color: Rgb = mix(mix(IRIS.pupil, lit, pupil), white, ease(0.95, 1.035, r));
  return { color, roughness: coat - 0.05 * bell(r, 0.7), height: 0.65 * (1 - ease(0, 1.05, r)) };
}

export function browFinish(u: number, v: number): Finish {
  const hair: number = v - 0.25 * (1 - Math.exp(-4 * u)) + 0.11 * u * u;
  const fine: number = noise(15 * u, 187 * hair + 0.9 * noise(9 * u, hair * 34));
  const thick: number = noise(6 * u, 46 * hair + 0.35 * fine);
  const soft: number = ease(0.08, 0.83, u);
  const value: number = 0.36 + 0.38 * fine + 0.33 * thick + 0.12 * soft;
  const lash: boolean = v > 0.84;
  return {
    color: shade(lash ? [119, 110, 101] : [237, 221, 212], value),
    height: 0.075 * fine + 0.18 * thick,
    roughness: 0.82 - 0.21 * fine + 0.04 * soft,
  };
}

const MARK = {
  eye: [34, 1697, 18, 9], cheek: [43, 1668, 22, 15], nose: [0, 1656, 16, 10],
  chin: [0, 1598, 31, 19], lip: [0, 1620, 21, 6], bridge: [0, 1681, 9, 29],
  temple: [59, 1700, 15, 28], jaw: [51, 1620, 28, 33],
  spot: [24, 1636, 19, 15], beard: [5, 1633, 18, 5.1],
  scar: [49, 1679, 1.15, 12.2], furrow: [5.5, 1718, 0.94, 10],
  cheekbone: [47, 1676, 17, 6], corner: [26, 1624, 4.5, 3.2],
} as const;

type Swath = readonly [x: number, y: number, width: number, height: number];

function mark(x: number, y: number, [u, v, w, h]: Swath): number {
  return bell(x - u, w) * bell(y - v, h);
}

export function skinFinish([x, y, z]: Point, base: Rgb): Finish {
  const a: number = Math.abs(x);
  const fore: number = ease(17, 60, z);
  const along: number = Math.atan2(x, z + 8) * 88;
  const grain: number = noise(4.2 * along, y * 4.2) - 0.5;
  const pore: number = noise(2.15 * along, y * 2.5);
  const weather: number = noise(along * 0.26, y * 0.25 + z * 0.1) - 0.5;
  const flush: number = noise(along * 0.06, y * 0.052) - 0.5;
  const skin: number = ease(1558, 1620, y);
  const age: number = skin * (0.039 * grain + 0.066 * (pore - 0.5) + 0.058 * weather + 0.044 * flush);
  const eye: number = mark(a, y, MARK.eye) * fore;
  const cheek: number = mark(a, y, MARK.cheek) * fore;
  const nose: number = mark(a, y, MARK.nose) * fore;
  const bridge: number = mark(a, y, MARK.bridge) * fore;
  const chin: number = mark(a, y, MARK.chin) * fore;
  const temple: number = mark(a, y, MARK.temple) * fore;
  const lip: number = mark(a, y, MARK.lip) * fore;
  const corner: number = mark(a, y, MARK.corner) * fore;
  const bony: number = mark(a, y, MARK.cheekbone) * fore;
  const edge: number = 1627 + 0.73 * (a - 24) + 2.5 * weather + 3 * flush;
  const jaw: number = ease(8, 37, z) * mark(a, y, MARK.jaw) * ease(edge + 8, edge - 6, y);
  const beard: number = Math.min(1, chin + jaw + fore * (0.82 * mark(a, y, MARK.beard) + 0.35 * mark(a, y, MARK.spot))) * (1 - lip);
  const roots: number = ease(0.57, 0.9, noise(along * 3.15 + y * 0.16, y * 1.92)) * beard;
  const fleck: number = ease(0.74, 0.94, noise(along * 1.33, y * 1.15)) * (cheek + bridge + 0.32 * temple);
  const scarX: number = x + (1679 - y) * 0.34 + 0.29 * weather;
  const scar: number = mark(scarX, y, MARK.scar) * fore;
  const bank: number = mark(scarX + 1.15, y, MARK.scar) * fore;
  const frown: number = mark(a + (1718 - y) * 0.26 + weather, y, MARK.furrow) * fore;
  const crease: number = bell(y - 1685.3 - (a - 34) ** 2 * 0.017 - weather, 0.7) * bell(a - 35, 12) * fore;
  const lid: number = bell(y - 1704 + (a - 36) ** 2 * 0.021, 0.74) * bell(a - 35, 15) * fore;
  const mouth: number = bell(y - 1622.1 - 0.05 * a, 0.84) * bell(a, 23) * fore;
  const track: number = Math.abs(noise(x * 1.8 + 0.13 * y, y * 0.23) - 0.5) * lip;
  const sockets: number = bell(y - 1706 - 0.155 * a, 7.2) * bell(a - 34, 25) * fore;
  const hairline: number = ease(1738, 1778, y + 0.15 * a) * fore;
  const duct: number = bell(a - 20.8, 4.1) * bell(y - 1693, 3.7) * fore;
  const patina: number = 1 - 0.23 * duct - 0.21 * sockets - 0.19 * hairline + age + 0.045 * bony + 0.03 * bridge + 0.06 * chin;
  let color: Rgb = shade([base[0], base[1] * (1 + 0.05 * skin + 0.08 * nose), base[2] * (1 + 0.105 * skin)], patina);
  color = mix(color, SKIN.blood, (0.38 * duct + cheek * 0.105 + nose * 0.015) * (1 + 0.5 * flush));
  color = mix(color, SKIN.shadow, 0.265 * beard + 0.44 * roots + 0.17 * lip + 0.15 * temple + 0.08 * eye);
  color = mix(color, SKIN.freckle, 0.24 * fleck);
  color = mix(color, SKIN.line, 0.19 * lid + 0.2 * crease + 0.17 * frown + 0.47 * mouth + 0.22 * corner + 0.49 * track);
  color = mix(mix(color, SKIN.scarEdge, bank * 0.48), SKIN.scar, scar * 0.64);
  const sheen: number = 0.13 * nose + 0.075 * bridge + 0.1 * bony + 0.065 * eye + 0.11 * lip + 0.08 * scar;
  const roughness: number = 0.69 - sheen + 0.09 * beard + 0.055 * weather + 0.075 * grain;
  const height: number = (0.054 * grain + 0.094 * (pore - 0.5)) * skin - 0.18 * track - 0.118 * roots
    - 0.25 * crease - 0.26 * frown - 0.23 * lid - 0.37 * scar + 0.14 * bank - 0.21 * mouth;
  return { color, roughness, height };
}
