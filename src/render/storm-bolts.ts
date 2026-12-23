import { Vector3 } from 'three';
import type { BufferGeometry, Color, Group, Mesh, MeshBasicMaterial } from 'three';
import type { VfxImpact, VfxLightning } from '../../sim/content/types.ts';
import type { VfxPunch } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { glow, lightningLine } from './effect-shapes.ts';
import type { BurstOptions } from './particles.ts';
import type { PunchRoll } from './punch.ts';
import { dustHeadings, PUNCH, punchRoll, reachedFrom, swungFrom } from './punch.ts';
import { charged } from './shockwave.ts';
import { STRAND } from './strand-shape.ts';
import { floorUp } from './terrain-lift.ts';

export const STORM_BOLTS = {
  handHeight: 1.35,
  handSide: 0.2,
  handReach: 0.5,
  bodyHeight: 1.1,
  linkTime: 0.24,
  linkJitter: 0.55,
  linkWidth: 0.13,
  beamJitter: 0.35,
  beamWidth: 0.18,
  beamHold: 0.24,
  hop: 0.035,
  missShare: 0.4,
  castLight: 24,
  castReach: 0.7,
  castSparks: 7,
} as const;

const CAST_SPARKS: Partial<BurstOptions> = { spread: 0.8, speed: { min: 3, max: 9 }, lift: { min: -1, max: 2 }, gravity: 2 };

export interface BoltKit {
  readonly add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly kit: EffectKit;
}

export interface StormBolts {
  flicker(mesh: Mesh<BufferGeometry, MeshBasicMaterial>, duration: number): void;
  chain(event: Extract<WorldEvent, { type: 'chain' }>): void;
  beam(event: Extract<WorldEvent, { type: 'beam' }>): void;
}

export interface Spot {
  x: number;
  y: number;
  z: number;
}

export const START: Spot = { x: 0, y: 0, z: 0 };
export const END: Spot = { x: 0, y: 0, z: 0 };

export function placed(target: Spot, at: Vec2, y: number): Spot {
  target.x = at.x;
  target.y = y;
  target.z = at.z;
  return target;
}

function inHand(target: Spot, at: Vec2, toward: Vec2, reach: number): Spot {
  const dx: number = toward.x - at.x;
  const dz: number = toward.z - at.z;
  const length: number = Math.max(1e-4, Math.hypot(dx, dz));
  target.x = at.x + (dz * STORM_BOLTS.handSide + dx * reach) / length;
  target.y = STORM_BOLTS.handHeight;
  target.z = at.z + (dz * reach - dx * STORM_BOLTS.handSide) / length;
  return target;
}

export function missed(impact: VfxImpact, hits: number): VfxImpact {
  return hits > 0 ? impact : { sparks: Math.round(impact.sparks * STORM_BOLTS.missShare), flash: impact.flash * STORM_BOLTS.missShare };
}

export function createStormBolts(kit: BoltKit): StormBolts {
  const flicker = (mesh: Mesh<BufferGeometry, MeshBasicMaterial>, duration: number): void => {
    kit.add(
      mesh,
      duration,
      (t: number): void => {
        mesh.visible = t < 0.45 || (t > 0.55 && t < 0.85);
        mesh.material.opacity = 1 - t * t;
      },
      null,
    );
  };

  const onPunch = (event: Extract<WorldEvent, { type: 'chain' }>, look: VfxLightning, punch: VfxPunch): void => {
    const color: Color = kit.colorOf(event.skill.vfx.color);
    const impact: VfxImpact | null = event.skill.vfx.impact;
    event.points.forEach((from: Vec2, index: number): void => {
      const to: Vec2 | undefined = event.points[index + 1];
      if (to === undefined) return;
      const roll: PunchRoll = punchRoll(impact === null ? 0 : impact.sparks, Math.random);
      const delay: number = index * STORM_BOLTS.hop;
      const start: Spot = index === 0 ? placed(START, swungFrom(reachedFrom(from, to, SKILLS.projectileOrigin), to, roll.swing), STORM_BOLTS.handHeight) : placed(START, from, STORM_BOLTS.bodyHeight);
      kit.kit.strike(start, placed(END, to, STORM_BOLTS.bodyHeight), color, look, delay);
      if (impact !== null) kit.kit.impact(to.x, to.z, color, { sparks: roll.sparks, flash: impact.flash }, event.skill.vfx.light, delay);
      for (const heading of dustHeadings(punch.dust, roll.turn)) {
        kit.spray(to.x, PUNCH.dustHeight, to.z, color, 1, { dirX: heading.x, dirZ: heading.z, spread: PUNCH.dustSpread, speed: { min: punch.kick * PUNCH.dustSlowest, max: punch.kick }, lift: { min: PUNCH.dustLiftMin, max: PUNCH.dustLiftMax }, life: { min: PUNCH.dustLifeMin, max: PUNCH.dustLifeMax }, size: { min: PUNCH.dustSizeMin, max: PUNCH.dustSizeMax }, gravity: 0, drag: PUNCH.dustDrag, jitter: 0.1 });
      }
    });
  };

  const leaveHand = (event: Extract<WorldEvent, { type: 'chain' }>, color: Color): void => {
    const from: Vec2 | undefined = event.points[0];
    const to: Vec2 | undefined = event.points[1];
    if (event.team !== 'player' || from === undefined || to === undefined) return;
    const hand: Spot = inHand(START, from, to, STORM_BOLTS.castReach);
    const away: number = Math.max(1e-4, Math.hypot(to.x - from.x, to.z - from.z));
    kit.flashLight(hand.x, hand.y, hand.z, charged(color), STORM_BOLTS.castLight * event.skill.vfx.light);
    kit.spray(hand.x, hand.y, hand.z, color, STORM_BOLTS.castSparks, { ...CAST_SPARKS, dirX: (to.x - from.x) / away, dirZ: (to.z - from.z) / away });
  };

  const onChain = (event: Extract<WorldEvent, { type: 'chain' }>): void => {
    const color: Color = kit.colorOf(event.skill.vfx.color);
    const lightning = event.skill.vfx.lightning;
    const punch: VfxPunch | null = event.skill.vfx.punch;
    if (lightning !== null && punch !== null) {
      onPunch(event, lightning, punch);
      return;
    }
    if (lightning !== null) {
      const impact = event.skill.vfx.impact;
      leaveHand(event, color);
      event.points.forEach((point: Vec2, index: number): void => {
        const next: Vec2 | undefined = event.points[index + 1];
        if (next === undefined) return;
        const delay: number = index * STORM_BOLTS.hop;
        kit.kit.strike(index === 0 ? inHand(START, point, next, STORM_BOLTS.handReach) : placed(START, point, STORM_BOLTS.bodyHeight), placed(END, next, STORM_BOLTS.bodyHeight), color, lightning, delay);
        if (impact !== null) kit.kit.impact(next.x, next.z, color, impact, event.skill.vfx.light, delay + STRAND.lead);
      });
      return;
    }
    event.points.forEach((point: Vec2, index: number): void => {
      const next: Vec2 | undefined = event.points[index + 1];
      if (next === undefined) return;
      const from: Vector3 = new Vector3(point.x, floorUp(point.x, index === 0 ? STORM_BOLTS.handHeight : STORM_BOLTS.bodyHeight, point.z), point.z);
      const to: Vector3 = new Vector3(next.x, floorUp(next.x, STORM_BOLTS.bodyHeight, next.z), next.z);
      flicker(lightningLine(from, to, color, STORM_BOLTS.linkJitter, STORM_BOLTS.linkWidth), STORM_BOLTS.linkTime + index * 0.03);
      kit.spray(next.x, STORM_BOLTS.bodyHeight, next.z, color, 12, { speed: { min: 2, max: 8 }, lift: { min: 0.5, max: 4 }, life: { min: 0.12, max: 0.32 }, size: { min: 0.2, max: 0.45 } });
      if (index < 3) kit.flashLight(next.x, 1.6, next.z, color, 45);
    });
  };

  const onBeam = (event: Extract<WorldEvent, { type: 'beam' }>): void => {
    const color: Color = kit.colorOf(event.skill.vfx.color);
    const lightning = event.skill.vfx.lightning;
    if (lightning !== null) {
      inHand(START, event.from, event.to, 0);
      placed(END, event.to, STORM_BOLTS.bodyHeight);
      if (event.skill.press?.type === 'channel') kit.kit.channel(event.actorId, START, END, color, lightning, STORM_BOLTS.beamHold);
      else kit.kit.strike(START, END, color, lightning, 0);
      const impact = event.skill.vfx.impact;
      if (impact !== null) kit.kit.impact(event.to.x, event.to.z, color, missed(impact, event.hits), event.skill.vfx.light, 0);
      return;
    }
    const from: Vector3 = new Vector3(event.from.x, floorUp(event.from.x, STORM_BOLTS.handHeight, event.from.z), event.from.z);
    const to: Vector3 = new Vector3(event.to.x, floorUp(event.to.x, STORM_BOLTS.bodyHeight, event.to.z), event.to.z);
    flicker(lightningLine(from, to, color, STORM_BOLTS.beamJitter, STORM_BOLTS.beamWidth), STORM_BOLTS.beamHold);
    flicker(lightningLine(from, to, glow(color, 0.6), STORM_BOLTS.beamJitter * 2, STORM_BOLTS.beamWidth * 0.5), STORM_BOLTS.beamHold * 0.7);
    kit.spray(event.to.x, STORM_BOLTS.bodyHeight, event.to.z, color, event.hits > 0 ? 8 : 4, { speed: { min: 1, max: 6 }, lift: { min: 0.3, max: 3 }, life: { min: 0.1, max: 0.25 }, size: { min: 0.2, max: 0.4 } });
    kit.flashLight(event.from.x, 1.5, event.from.z, color, 18);
  };

  return { flicker, chain: onChain, beam: onBeam };
}
