import type { Object3D } from 'three';
import { Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import type { BurstOptions } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const FLIGHT_FX = {
  takeoffHeight: 1.0,
  takeoffSparks: 24,
  takeoffFlames: 16,
  takeoffRing: 2.0,
  takeoffRingTime: 0.36,
  takeoffLight: 38,
  trailRate: 56,
  trailHeight: 1.5,
  trailCap: 8,
  wingSpan: 1.7,
  wingBack: 0.5,
  tailBack: 2.3,
  tailHeight: 1.3,
  emberChance: 0.48,
  groundRadius: 2.8,
  groundFill: 0.65,
  groundWidth: 1.15,
  groundWobble: 0.28,
  groundGlow: 0.42,
  landHeight: 0.9,
  landSparks: 22,
  landRing: 1.8,
  landRingTime: 0.32,
  landLight: 30,
  hotTint: 0xffe49e,
  emberTint: 0xff6218,
} as const;

const HOT: Color = new Color(FLIGHT_FX.hotTint);
const EMBER: Color = new Color(FLIGHT_FX.emberTint);

export interface FlightFxDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly parent?: Object3D;
}

export interface FlightFx {
  takeoff(actorId: number, pos: ReadonlyVec2, color: Color, light: number): void;
  update(dt: number, world: World): void;
  clear(): void;
}

interface Flyer {
  readonly color: Color;
  readonly light: number;
  readonly glow: GroundLight | null;
  x: number;
  z: number;
  owed: number;
  wing: number;
}

export function isFlying(hero: PlayerState): boolean {
  return hero.alive && hero.action !== null && hero.action.skill.press?.type === 'travel';
}

export function wingtipSpot(pos: ReadonlyVec2, facing: number, side: number): ReadonlyVec2 {
  const forwardX: number = Math.sin(facing);
  const forwardZ: number = Math.cos(facing);
  const rightX: number = forwardZ;
  const rightZ: number = -forwardX;
  return {
    x: pos.x + rightX * side * FLIGHT_FX.wingSpan - forwardX * FLIGHT_FX.wingBack,
    z: pos.z + rightZ * side * FLIGHT_FX.wingSpan - forwardZ * FLIGHT_FX.wingBack,
  };
}

export function tailSpot(pos: ReadonlyVec2, facing: number, sway: number): ReadonlyVec2 {
  const forwardX: number = Math.sin(facing);
  const forwardZ: number = Math.cos(facing);
  return {
    x: pos.x - forwardX * FLIGHT_FX.tailBack + forwardZ * sway,
    z: pos.z - forwardZ * FLIGHT_FX.tailBack - forwardX * sway,
  };
}

export function createFlightFx(deps: FlightFxDeps, random: () => number = Math.random): FlightFx {
  const flyers: Map<number, Flyer> = new Map<number, Flyer>();

  const makeGlow = (pos: ReadonlyVec2, color: Color): GroundLight | null => {
    if (deps.parent === undefined) return null;
    const glow: GroundLight = createGroundLight(color, { kind: 'round', radius: FLIGHT_FX.groundRadius, inner: 0, arc: Math.PI * 2 }, { fill: FLIGHT_FX.groundFill, band: 0, width: FLIGHT_FX.groundWidth, wobble: FLIGHT_FX.groundWobble });
    glow.mesh.position.set(pos.x, floorUp(pos.x, GROUND_LIGHT.height, pos.z), pos.z);
    glow.show(FLIGHT_FX.groundGlow);
    deps.parent.add(glow.mesh);
    return glow;
  };

  const dropGlow = (flyer: Flyer): void => {
    flyer.glow?.dispose();
  };

  const burstTakeoff = (pos: ReadonlyVec2, color: Color, light: number): void => {
    deps.ring(pos.x, pos.z, FLIGHT_FX.takeoffRing, color, FLIGHT_FX.takeoffRingTime);
    deps.spray(pos.x, FLIGHT_FX.takeoffHeight, pos.z, color, FLIGHT_FX.takeoffSparks, { speed: { min: 2.2, max: 6.8 }, lift: { min: 1.6, max: 5.5 }, life: { min: 0.25, max: 0.55 }, size: { min: 0.22, max: 0.52 }, gravity: -0.8, drag: 2.2, jitter: 0.4 });
    deps.spray(pos.x, FLIGHT_FX.takeoffHeight, pos.z, HOT, FLIGHT_FX.takeoffFlames, { speed: { min: 0.8, max: 3.2 }, lift: { min: 2.2, max: 5.2 }, life: { min: 0.22, max: 0.48 }, size: { min: 0.35, max: 0.72 }, gravity: -1.6, drag: 1.8, jitter: 0.35 });
    deps.flashLight(pos.x, FLIGHT_FX.takeoffHeight, pos.z, color, FLIGHT_FX.takeoffLight * Math.max(0.5, light));
  };

  const burstLanding = (x: number, z: number, color: Color, light: number): void => {
    deps.ring(x, z, FLIGHT_FX.landRing, color, FLIGHT_FX.landRingTime);
    deps.spray(x, FLIGHT_FX.landHeight, z, EMBER, FLIGHT_FX.landSparks, { speed: { min: 1.8, max: 5.8 }, lift: { min: 0.8, max: 3.6 }, life: { min: 0.25, max: 0.6 }, size: { min: 0.16, max: 0.42 }, gravity: 2.5, drag: 2.4, jitter: 0.45 });
    deps.flashLight(x, FLIGHT_FX.landHeight, z, color, FLIGHT_FX.landLight * Math.max(0.5, light));
  };

  return {
    takeoff(actorId: number, pos: ReadonlyVec2, color: Color, light: number): void {
      const prev: Flyer | undefined = flyers.get(actorId);
      if (prev !== undefined) dropGlow(prev);
      flyers.set(actorId, { color, light, glow: makeGlow(pos, color), x: pos.x, z: pos.z, owed: 0, wing: 0 });
      burstTakeoff(pos, color, light);
    },
    update(dt: number, world: World): void {
      for (const hero of world.heroes) {
        if (!isFlying(hero)) continue;
        const existing: Flyer | undefined = flyers.get(hero.id);
        const skill = hero.action?.skill;
        if (existing === undefined && skill !== undefined) {
          const color: Color = deps.colorOf(skill.vfx.color);
          flyers.set(hero.id, { color, light: skill.vfx.light, glow: makeGlow(hero.pos, color), x: hero.pos.x, z: hero.pos.z, owed: 0, wing: 0 });
        }
      }
      for (const [id, flyer] of flyers) {
        const hero: PlayerState | undefined = world.heroes.find((candidate: PlayerState): boolean => candidate.id === id);
        if (hero === undefined || !isFlying(hero)) {
          burstLanding(hero?.pos.x ?? flyer.x, hero?.pos.z ?? flyer.z, flyer.color, flyer.light);
          dropGlow(flyer);
          flyers.delete(id);
          continue;
        }
        flyer.x = hero.pos.x;
        flyer.z = hero.pos.z;
        if (flyer.glow !== null) {
          flyer.glow.mesh.position.set(hero.pos.x, floorUp(hero.pos.x, GROUND_LIGHT.height, hero.pos.z), hero.pos.z);
          flyer.glow.step(dt, world.time);
        }
        flyer.owed += FLIGHT_FX.trailRate * dt;
        const due: number = Math.min(FLIGHT_FX.trailCap, Math.floor(flyer.owed));
        flyer.owed -= due;
        for (let index: number = 0; index < due; index += 1) {
          flyer.wing = (flyer.wing + 1) % 3;
          const tail: boolean = flyer.wing === 2;
          const spot: ReadonlyVec2 = tail ? tailSpot(hero.pos, hero.facing, random() - 0.5) : wingtipSpot(hero.pos, hero.facing, flyer.wing === 0 ? -1 : 1);
          const ember: boolean = random() < FLIGHT_FX.emberChance;
          deps.spray(spot.x, (tail ? FLIGHT_FX.tailHeight : FLIGHT_FX.trailHeight) + (random() - 0.5) * 0.25, spot.z, ember ? EMBER : HOT, 1, { speed: { min: 0.2, max: 1.3 }, lift: { min: 0.3, max: 1.6 }, life: { min: 0.24, max: 0.58 }, size: ember ? { min: 0.12, max: 0.24 } : { min: 0.26, max: 0.56 }, gravity: ember ? -0.5 : -1.1, drag: 1.7, jitter: 0.25 });
        }
      }
    },
    clear(): void {
      for (const flyer of flyers.values()) dropGlow(flyer);
      flyers.clear();
    },
  };
}
