import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { edgeNoise } from './zone-edge.ts';

interface VergeBladeTuning {
  readonly blades: number;
  readonly stalks: number;
  readonly turn: number;
  readonly segments: readonly number[];
  readonly crown: number;
  readonly sink: number;
  readonly leastReach: number;
  readonly reach: number;
  readonly leastHeight: number;
  readonly height: number;
  readonly arc: number;
  readonly rise: number;
  readonly droop: number;
  readonly halfWidth: number;
  readonly halfWidthRange: number;
  readonly stalkReach: number;
  readonly stalkHeight: number;
  readonly stalkHeightRange: number;
  readonly stalkHalfWidth: number;
  readonly headFrom: number;
  readonly headHalfWidth: number;
  readonly twist: number;
  readonly lean: number;
  readonly root: number;
  readonly olive: number;
  readonly sage: number;
  readonly dead: number;
  readonly deadShare: number;
  readonly tipLight: number;
  readonly stalk: number;
  readonly head: number;
}

export const VERGE_BLADES: VergeBladeTuning = {
  blades: 46,
  stalks: 6,
  turn: 2.39996,
  segments: [0, 0.38, 0.72],
  crown: 0.09,
  sink: 0.05,
  leastReach: 0.1,
  reach: 0.4,
  leastHeight: 0.26,
  height: 0.34,
  arc: 1.7,
  rise: 1.9,
  droop: 0.42,
  halfWidth: 0.0095,
  halfWidthRange: 0.0065,
  stalkReach: 0.17,
  stalkHeight: 0.62,
  stalkHeightRange: 0.2,
  stalkHalfWidth: 0.0045,
  headFrom: 0.8,
  headHalfWidth: 0.014,
  twist: 0.9,
  lean: 0.42,
  root: 0x0b100c,
  olive: 0x33402a,
  sage: 0x4d5c46,
  dead: 0x7a6a4a,
  deadShare: 0.24,
  tipLight: 1.12,
  stalk: 0x6a5c42,
  head: 0x8a7654,
};

interface Blade {
  readonly angle: number;
  readonly crown: number;
  readonly reach: number;
  readonly height: number;
  readonly droop: number;
  readonly twist: number;
  readonly halfWidth: number;
  readonly color: Color;
  readonly tip: Color;
}

function leaf(i: number): Blade {
  const share: number = edgeNoise(i, 2, 7);
  const dead: boolean = edgeNoise(i, 9, 2) < VERGE_BLADES.deadShare;
  const color: Color = dead ? new Color(VERGE_BLADES.dead) : new Color(VERGE_BLADES.olive).lerp(new Color(VERGE_BLADES.sage), edgeNoise(i, 1, 5));
  return {
    angle: i * VERGE_BLADES.turn,
    crown: VERGE_BLADES.crown * edgeNoise(i, 6, 1),
    reach: VERGE_BLADES.leastReach + share * VERGE_BLADES.reach,
    height: VERGE_BLADES.leastHeight + edgeNoise(i, 7, 4) * VERGE_BLADES.height,
    droop: share * VERGE_BLADES.droop,
    twist: (edgeNoise(i, 3, 8) - 0.5) * VERGE_BLADES.twist,
    halfWidth: VERGE_BLADES.halfWidth + edgeNoise(i, 5, 3) * VERGE_BLADES.halfWidthRange,
    color,
    tip: color.clone().multiplyScalar(VERGE_BLADES.tipLight),
  };
}

function stalk(i: number): Blade {
  return {
    angle: i * VERGE_BLADES.turn * 1.7,
    crown: VERGE_BLADES.crown * edgeNoise(i, 4, 6),
    reach: VERGE_BLADES.stalkReach * edgeNoise(i, 8, 2),
    height: VERGE_BLADES.stalkHeight + edgeNoise(i, 3, 1) * VERGE_BLADES.stalkHeightRange,
    droop: 0,
    twist: 0,
    halfWidth: VERGE_BLADES.stalkHalfWidth,
    color: new Color(VERGE_BLADES.stalk),
    tip: new Color(VERGE_BLADES.head),
  };
}

export function vergeBlades(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const root: Color = new Color(VERGE_BLADES.root);
  const point = (blade: Blade, t: number, half: number, color: Color): void => {
    const angle: number = blade.angle + blade.twist * t;
    const dx: number = Math.cos(angle);
    const dz: number = Math.sin(angle);
    const radius: number = blade.crown + blade.reach * t ** VERGE_BLADES.arc;
    const y: number = blade.height * (1 - (1 - t) ** VERGE_BLADES.rise - blade.droop * t ** 3) - VERGE_BLADES.sink * (1 - t);
    positions.push(dx * radius - dz * half, y, dz * radius + dx * half);
    const long: number = Math.hypot(1, VERGE_BLADES.lean);
    normals.push((dx * VERGE_BLADES.lean) / long, 1 / long, (dz * VERGE_BLADES.lean) / long);
    colors.push(color.r, color.g, color.b);
  };
  const strip = (blade: Blade): void => {
    const first: number = positions.length / 3;
    VERGE_BLADES.segments.forEach((t: number, row: number): void => {
      const half: number = blade.halfWidth * (1 - t * 0.35);
      const color: Color = row === 0 ? root : blade.color;
      point(blade, t, -half, color);
      point(blade, t, half, color);
      if (row === 0) return;
      const at: number = first + row * 2;
      indices.push(at - 2, at - 1, at, at, at - 1, at + 1);
    });
    const last: number = first + (VERGE_BLADES.segments.length - 1) * 2;
    point(blade, 1, 0, blade.tip);
    indices.push(last, last + 1, positions.length / 3 - 1);
  };
  for (let i: number = 0; i < VERGE_BLADES.blades; i += 1) strip(leaf(i));
  for (let i: number = 0; i < VERGE_BLADES.stalks; i += 1) {
    const made: Blade = stalk(i);
    strip(made);
    const first: number = positions.length / 3;
    const middle: number = (VERGE_BLADES.headFrom + 1) / 2;
    point(made, VERGE_BLADES.headFrom, 0, made.color);
    point(made, middle, -VERGE_BLADES.headHalfWidth, made.tip);
    point(made, middle, VERGE_BLADES.headHalfWidth, made.tip);
    point(made, 1, 0, made.tip);
    indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
