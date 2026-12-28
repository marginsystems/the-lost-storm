import type { ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Mote } from './hit-matter.ts';
import { pressRain, PUDDLES, WAKE, waterAt } from './rain-steps.ts';

interface Fan {
  readonly side: number;
  readonly angle: number;
  readonly spread: number;
  readonly speed: number;
  readonly lift: number;
  readonly width: number;
  readonly tint: number;
}

const SPRAY = {
  gravity: 12.8,
  drag: 0.96,
  gap: 0.045,
  height: 0.048,
  root: 0.135,
  thickness: 0.095,
  crestShare: 0.4,
  dropSize: 0.49,
  cover: 0.53,
  glint: 0.86,
  arc: 0.4,
  arcSpeed: 0.55,
  fast: 0.42,
  arcLift: 0.47,
  rim: 0.57,
  flight: 0.14,
  crestStretch: 0.034,
  dropStretch: 0.011,
  wing: 0.46,
  ahead: 0.39,
  wingCount: 38,
  bankShare: 0.63,
  cold: 0xb3cede,
  silver: 0xd3e2eb,
  gold: 0xe2c098,
  reflect: 0.22,
  haze: 0x99b3c6,
  fogCount: 6,
  fogSize: 0.26,
  fogLife: 0.54,
  fogDrag: 3.9,
  fogLift: 0.67,
  fogCover: 0.24,
  fogGlow: 0.29,
  slam: { angle: 1.05, spread: 0.79, speed: 5.6, lift: 5.8, width: 0.058 },
} as const;

export const DASH_DROPS = { angle: 0.83, spread: 0.51, speed: 3.7, lift: 2.95, width: 0.037, cover: SPRAY.cover } as const;

interface Jet {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
}

function addFan(out: Mote[], from: Jet, fan: Fan, count: number, random: () => number): void {
  const heading: number = Math.atan2(from.dirX, from.dirZ);
  const high: number = random();
  for (let index: number = 0; index < count; index += 1) {
    const across: number = (index + random()) / count;
    const bend: number = fan.angle + fan.spread * (2 * across - 1);
    const angle: number = heading + fan.side * bend;
    const dx: number = Math.sin(angle);
    const dz: number = Math.cos(angle);
    const crest: boolean = random() < SPRAY.crestShare;
    const speed: number = fan.speed * (SPRAY.arcSpeed + random() * SPRAY.fast);
    const arc: number = 1 - SPRAY.arc * Math.abs(across - high);
    const vy: number = fan.lift * arc * (SPRAY.arcLift + random() * SPRAY.rim) * (crest ? SPRAY.rim : 1);
    const radius: number = SPRAY.root + random() * SPRAY.thickness;
    const color: number = random() < SPRAY.reflect ? fan.tint : crest ? SPRAY.cold : SPRAY.silver;
    out.push({
      kind: 'streak', water: true, color,
      x: from.x + dx * radius, y: SPRAY.gap + random() * SPRAY.height, z: from.z + dz * radius,
      vx: dx * speed, vy, vz: dz * speed,
      gravity: SPRAY.gravity, drag: SPRAY.drag, life: SPRAY.flight + 2 * vy / SPRAY.gravity,
      size: fan.width * (crest ? 1 : SPRAY.dropSize) * (SPRAY.arcSpeed + random() * SPRAY.rim),
      stretch: crest ? SPRAY.crestStretch : SPRAY.dropStretch,
      glow: SPRAY.glint, cover: SPRAY.cover,
    });
  }
}

export function rollDrops(from: Jet, count: number, random: () => number): Mote[] {
  const out: Mote[] = [];
  const half: number = Math.floor(count / 2);
  addFan(out, from, { ...DASH_DROPS, side: -1, tint: SPRAY.gold }, half, random);
  addFan(out, from, { ...DASH_DROPS, side: 1, tint: SPRAY.gold }, count - half, random);
  return out;
}

export function landingSpray(zone: ZoneDef, at: ReadonlyVec2, direction: ReadonlyVec2, tint: number, time: number, density: number, random: () => number): Mote[] {
  const out: Mote[] = [];
  const heading: number = Math.atan2(direction.x, direction.z);
  const dx: number = Math.sin(heading);
  const dz: number = Math.cos(heading);
  for (const side of [-1, 1]) {
    const x: number = at.x + side * dz * SPRAY.wing;
    const z: number = at.z - side * dx * SPRAY.wing;
    const toeX: number = x + dx * SPRAY.ahead;
    const toeZ: number = z + dz * SPRAY.ahead;
    const heel: number = waterAt(zone, x, z) ?? -1;
    const toe: number = waterAt(zone, toeX, toeZ) ?? -1;
    const depth: number = Math.max(heel, toe);
    if (depth < -PUDDLES.edge) continue;
    const jet: Jet = { x: heel > toe ? x : toeX, z: heel > toe ? z : toeZ, dirX: dx, dirZ: dz };
    const strength: number = Math.min(1, density) * (depth >= PUDDLES.deep ? 1 : SPRAY.bankShare);
    pressRain(jet.x, jet.z, side * dz, -side * dx, time, WAKE.impact);
    addFan(out, jet, { ...SPRAY.slam, side, tint }, Math.round(SPRAY.wingCount * strength), random);
    const count: number = Math.round(SPRAY.fogCount * strength);
    for (let i: number = 0; i < count; i++) {
      const angle: number = heading + side * (SPRAY.slam.angle + SPRAY.slam.spread * (2 * random() - 1));
      const speed: number = SPRAY.slam.speed * (SPRAY.arcSpeed + SPRAY.fast * random());
      out.push({
        kind: 'puff', color: SPRAY.haze, x: jet.x, y: SPRAY.height, z: jet.z,
        vx: Math.sin(angle) * speed, vy: SPRAY.fogLift + random(), vz: Math.cos(angle) * speed,
        gravity: 0, drag: SPRAY.fogDrag, life: SPRAY.fogLife,
        size: SPRAY.fogSize * (1 + random()), stretch: 0, glow: SPRAY.fogGlow, cover: SPRAY.fogCover,
      });
    }
  }
  return out;
}
