import { Color } from 'three';
import type { RigDef } from '../../sim/content/rig-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { HERO, heroRig } from '../../sim/hero.ts';
import type { Actor, BurnState, World } from '../../sim/world/types.ts';
import { renderBudget } from '../mobile/quality.ts';
import type { FlameTongues, Tongue } from './flame-tongues.ts';
import type { BurstOptions } from './particles.ts';
import type { Spray } from './spark-spray.ts';
import { liftHere } from './terrain-lift.ts';

export interface BodyLick {
  readonly angle: number;
  readonly out: number;
  readonly foot: number;
  readonly tall: number;
  readonly wide: number;
}

export const BODY_FLAMES = {
  most: { desktop: 32, mobile: 12 },
  licks: {
    desktop: [
      { angle: 0, out: 0.7, foot: 0.02, tall: 0.6, wide: 0.85 },
      { angle: 2.2, out: 0.75, foot: 0.03, tall: 0.52, wide: 0.78 },
      { angle: 4.3, out: 0.65, foot: 0.06, tall: 0.58, wide: 0.75 },
      { angle: 1.1, out: 0.5, foot: 0.24, tall: 0.62, wide: 0.66 },
      { angle: 3.3, out: 0.55, foot: 0.32, tall: 0.55, wide: 0.6 },
      { angle: 5.4, out: 0.4, foot: 0.5, tall: 0.7, wide: 0.62 },
    ],
    mobile: [
      { angle: 0.4, out: 0.7, foot: 0.03, tall: 0.55, wide: 1.1 },
      { angle: 2.5, out: 0.6, foot: 0.25, tall: 0.55, wide: 1 },
      { angle: 4.6, out: 0.5, foot: 0.5, tall: 0.6, wide: 0.9 },
    ],
  },
  plainHeight: 2.2,
  plainRadius: 0.5,
  catchTime: 0.12,
  dieTime: 0.3,
  ebb: 0.5,
  goneBelow: 0.02,
  small: 0.72,
  fierce: 1.15,
  fullShare: 0.16,
  easeHeat: 0.25,
  cool: 0.35,
  heroLevel: 0.7,
  breathe: 0.14,
  breatheRate: 7,
  breatheStep: 1.9,
  leanTime: 0.1,
  leanPerSpeed: 0.1,
  leanMost: 0.45,
  jumpPast: 1.5,
  turn: 2.399963,
  seedStep: 0.137,
  emberRate: 7,
  emberFoot: 0.35,
  emberTall: 0.5,
} as const;

const EMBERS: Partial<BurstOptions> = { speed: { min: 0.2, max: 1 }, lift: { min: 1.8, max: 3.6 }, life: { min: 0.5, max: 1.1 }, size: { min: 0.08, max: 0.16 }, gravity: -0.8, drag: 0.9, jitter: 0.5 };

export interface BodyFlames {
  readonly count: number;
  update(dt: number, world: World): void;
  clear(): void;
}

export interface BodySize {
  readonly height: number;
  readonly lift: number;
  readonly radius: number;
}

interface BodyFlame {
  actor: Actor;
  size: BodySize;
  readonly color: Color;
  skill: string;
  level: number;
  heat: number;
  fed: boolean;
  target: number;
  wantedHeat: number;
  x: number;
  z: number;
  leanX: number;
  leanZ: number;
  owed: number;
}

export function burnsHot(burn: BurnState | null): burn is BurnState {
  return burn !== null && burn.skill.burn?.kind !== 'venom';
}

export function burnLeft(burn: BurnState): number {
  if (burn.ticksLeft <= 0) return 0;
  return Math.max(0, burn.tickLeft) + (burn.ticksLeft - 1) * (burn.skill.burn?.tick ?? 0);
}

export function burnFierceness(burn: BurnState, maxLife: number): number {
  if (maxLife <= 0) return 0;
  return Math.min(1, (burn.perTick * burn.ticksLeft) / (maxLife * BODY_FLAMES.fullShare));
}

export function bodySize(content: Content, actor: Actor): BodySize {
  const rig: RigDef | undefined = content.rigs.get(actor.kind === 'player' ? heroRig(content, actor.hero) : actor.def.rig);
  const scale: number = actor.kind === 'player' ? HERO.size : actor.def.scale;
  const radius: number = actor.kind === 'player' ? BODY_FLAMES.plainRadius : actor.def.radius;
  if (rig === undefined) return { height: BODY_FLAMES.plainHeight, lift: 0, radius };
  return { height: rig.height * rig.scale * scale, lift: rig.lift * scale, radius };
}

function ease(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

function toward(value: number, target: number, time: number, dt: number): number {
  return target + (value - target) * Math.exp(-dt / time);
}

export function createBodyFlames(tongues: Pick<FlameTongues, 'hold'>, sparks: Spray, random: () => number = Math.random): BodyFlames {
  const lit: Map<number, BodyFlame> = new Map<number, BodyFlame>();
  const licks: readonly BodyLick[] = BODY_FLAMES.licks[renderBudget().name];
  const most: number = BODY_FLAMES.most[renderBudget().name];
  const tongue: Tongue = { x: 0, y: 0, z: 0, seed: 0, width: 0, height: 0, leanX: 0, leanZ: 0, level: 0, wear: 0, heat: 0 };

  const feed = (actor: Actor, content: Content): void => {
    const burn: BurnState | null = actor.burn;
    if (!actor.alive || !burnsHot(burn)) return;
    let flame: BodyFlame | undefined = lit.get(actor.id);
    if (flame === undefined) {
      if (lit.size >= most) return;
      flame = { actor, size: bodySize(content, actor), color: new Color(burn.skill.vfx.color), skill: burn.skill.id, level: 0, heat: 0, fed: true, target: 0, wantedHeat: 0, x: actor.pos.x, z: actor.pos.z, leanX: 0, leanZ: 0, owed: 0 };
      lit.set(actor.id, flame);
    }
    if (flame.skill !== burn.skill.id) {
      flame.skill = burn.skill.id;
      flame.color.set(burn.skill.vfx.color);
    }
    flame.actor = actor;
    flame.fed = true;
    flame.target = ease(burnLeft(burn) / BODY_FLAMES.ebb) * (actor.kind === 'player' ? BODY_FLAMES.heroLevel : 1);
    flame.wantedHeat = burnFierceness(burn, actor.maxLife);
  };

  const follow = (flame: BodyFlame, dt: number): void => {
    const { pos } = flame.actor;
    const movedX: number = pos.x - flame.x;
    const movedZ: number = pos.z - flame.z;
    const far: boolean = Math.hypot(movedX, movedZ) > BODY_FLAMES.jumpPast;
    const pace: number = dt > 0 && !far ? BODY_FLAMES.leanPerSpeed / dt : 0;
    const wantedX: number = -movedX * pace;
    const wantedZ: number = -movedZ * pace;
    const tamed: number = Math.min(1, BODY_FLAMES.leanMost / Math.max(BODY_FLAMES.leanMost, Math.hypot(wantedX, wantedZ)));
    flame.leanX = toward(flame.leanX, wantedX * tamed, BODY_FLAMES.leanTime, dt);
    flame.leanZ = toward(flame.leanZ, wantedZ * tamed, BODY_FLAMES.leanTime, dt);
    flame.x = pos.x;
    flame.z = pos.z;
  };

  const draw = (flame: BodyFlame, id: number, time: number): void => {
    const { size } = flame;
    const grown: number = (BODY_FLAMES.small + (BODY_FLAMES.fierce - BODY_FLAMES.small) * flame.heat) * (BODY_FLAMES.small + (1 - BODY_FLAMES.small) * flame.level);
    const floor: number = liftHere(flame.x, flame.z) + size.lift;
    licks.forEach((lick: BodyLick, index: number): void => {
      const angle: number = lick.angle + id * BODY_FLAMES.turn;
      const breath: number = 1 + BODY_FLAMES.breathe * Math.sin(time * BODY_FLAMES.breatheRate + index * BODY_FLAMES.breatheStep + id);
      tongue.x = flame.x + Math.sin(angle) * size.radius * lick.out;
      tongue.z = flame.z + Math.cos(angle) * size.radius * lick.out;
      tongue.y = floor + size.height * lick.foot;
      tongue.seed = (id * BODY_FLAMES.seedStep + index * BODY_FLAMES.turn) % 1;
      tongue.height = size.height * lick.tall * grown * breath;
      tongue.width = size.radius * 2 * lick.wide * grown;
      tongue.leanX = flame.leanX * tongue.height;
      tongue.leanZ = flame.leanZ * tongue.height;
      tongue.level = flame.level;
      tongue.wear = (1 - flame.level) * (1 - flame.level);
      tongue.heat = BODY_FLAMES.cool + (1 - BODY_FLAMES.cool) * flame.heat;
      tongues.hold(tongue, flame.color);
    });
  };

  const shed = (flame: BodyFlame, dt: number): void => {
    flame.owed += BODY_FLAMES.emberRate * flame.level * dt;
    if (flame.owed < 1) return;
    flame.owed -= 1;
    sparks(flame.x, flame.size.lift + flame.size.height * (BODY_FLAMES.emberFoot + BODY_FLAMES.emberTall * random()), flame.z, flame.color, 1, EMBERS);
  };

  return {
    get count(): number {
      return lit.size;
    },
    update(dt: number, world: World): void {
      for (const flame of lit.values()) flame.fed = false;
      for (const hero of world.heroes) feed(hero, world.content);
      for (const monster of world.monsters) feed(monster, world.content);
      for (const [id, flame] of lit) {
        const target: number = flame.fed ? flame.target : 0;
        flame.level = toward(flame.level, target, target > flame.level ? BODY_FLAMES.catchTime : BODY_FLAMES.dieTime, dt);
        flame.heat = toward(flame.heat, flame.wantedHeat, BODY_FLAMES.easeHeat, dt);
        if (!flame.fed && flame.level < BODY_FLAMES.goneBelow) {
          lit.delete(id);
          continue;
        }
        follow(flame, dt);
        draw(flame, id, world.time);
        shed(flame, dt);
      }
    },
    clear(): void {
      lit.clear();
    },
  };
}
