import type { Object3D } from 'three';
import { Quaternion, Vector3 } from 'three';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { sparedPull, steadiness } from '../../sim/world/poise.ts';
import { hasStaggerBar } from '../../sim/world/stun.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { StruckJoints } from './body-joints.ts';
import type { GuardWeight } from './guard-weight.ts';
import type { TurnSpare } from './root-turn.ts';
import { turnInWorld } from './root-turn.ts';

export const RECOIL = {
  least: 0.5,
  most: 1.25,
  fullShare: 0.3,
  crit: 1.25,
  shove: 0.03,
  shoveMost: 0.25,
  steadyFloor: 0.35,
  hero: 0.43,
  anchored: 0.22,
  braced: 0.45,
  start: 0.7,
  kick: 6.5,
  give: 0.14,
  deflect: 18.5,
  openGuard: 0.9,
  bracedTurn: 0.5,
  rear: 9.5,
  bend: 0.62,
  root: 0.17,
  twist: 0.34,
  whip: 0.8,
  arms: 1.1,
  follow: 0.075,
  rest: 0.002,
  lyingYaw: 1.15,
  lyingRoot: 0.8,
  guardedFlash: 0.34,
  glancingFlash: 0.48,
  forceFlash: 0.38,
  staggerFlash: 0.78,
} as const;

export interface Blow {
  readonly x: number;
  readonly z: number;
  readonly strength: number;
  readonly pulled?: boolean;
  readonly deflection?: number;
}

export type DamageEvent = Extract<WorldEvent, { readonly type: 'damage' }>;

export function impactFlash(event: Pick<DamageEvent, 'crit' | 'killed' | 'staggered' | 'amount' | 'dealt' | 'skill'>, maxLife: number, guarded: boolean): number {
  if (event.killed) return 1;
  if (guarded) return RECOIL.guardedFlash;
  if (event.crit) return 1;
  const force: number = blowStrength(event.dealt ?? event.amount, maxLife, false, event.skill.knockback);
  const rise: number = (force - RECOIL.least) / (RECOIL.most - RECOIL.least);
  return Math.max(event.staggered === true ? RECOIL.staggerFlash : 0, RECOIL.glancingFlash + rise * RECOIL.forceFlash);
}

export function blowStrength(dealt: number, maxLife: number, crit: boolean, knockback: number): number {
  const share: number = maxLife > 0 ? Math.min(1, Math.max(0, dealt) / (maxLife * RECOIL.fullShare)) : 0;
  const weight: number = RECOIL.least + (1 - RECOIL.least) * Math.sqrt(share) + Math.min(RECOIL.shoveMost, Math.abs(knockback) * RECOIL.shove);
  return Math.min(RECOIL.most, weight * (crit ? RECOIL.crit : 1));
}

function pulls(world: World, monster: MonsterState, knockback: number): boolean {
  return knockback < 0 && !hasStaggerBar(world, monster) && !sparedPull(world.content.world.recovery, monster);
}

export function heroImpact(event: Pick<DamageEvent, 'amount' | 'dealt' | 'crit' | 'direction' | 'skill'>, maxLife: number, anchored: boolean): Blow | null {
  const length: number = Math.hypot(event.direction.x, event.direction.z);
  const damage: number = event.dealt ?? event.amount;
  if (length <= 0 || damage <= 0) return null;
  const pulled: boolean = event.skill.knockback < 0;
  const toward: number = (pulled ? -1 : 1) / length;
  const strength: number = blowStrength(damage, maxLife, event.crit, event.skill.knockback) * (anchored ? RECOIL.anchored : RECOIL.hero);
  return { x: event.direction.x * toward, z: event.direction.z * toward, strength, pulled };
}

export function blowOn(world: World, monster: MonsterState, event: Pick<DamageEvent, 'amount' | 'dealt' | 'crit' | 'direction' | 'skill'>): Blow | null {
  const length: number = Math.hypot(event.direction.x, event.direction.z);
  if (length <= 0) return null;
  const pulled: boolean = pulls(world, monster, event.skill.knockback);
  const toward: number = pulled ? -1 : 1;
  const steady: number = RECOIL.steadyFloor + (1 - RECOIL.steadyFloor) * Math.min(1, Math.max(0, steadiness(monster)));
  const braced: number = monster.action?.phase === 'windup' ? RECOIL.braced : 1;
  const damage: number = event.dealt ?? event.amount;
  const force: number = blowStrength(damage, monster.maxLife, event.crit, event.skill.knockback);
  const strength: number = force * steady * braced;
  const blow: Blow = { x: (event.direction.x / length) * toward, z: (event.direction.z / length) * toward, strength, pulled };
  if (damage <= 0 || pulled || monster.def.boss === null || monster.def.gear.length === 0 || event.skill.delivery.type !== 'arc') return blow;
  return { ...blow, deflection: Math.max(0, force - strength) };
}

export interface BodyRecoil {
  strike(blow: Blow): void;
  rear(from: Blow): void;
  step(dt: number): void;
  restore(): void;
  apply(yaw?: number): void;
  reset(): void;
  pitch(yaw: number): number;
  roll(yaw: number): number;
}

interface Loose {
  readonly bone: Object3D;
  readonly beneath: Quaternion;
}

function loose(bone: Object3D): Loose {
  return { bone, beneath: new Quaternion() };
}

function push(x: Spring, z: Spring, blow: Blow, start: number, kick: number): void {
  const bent: number = x.value * blow.x + z.value * blow.z;
  const further: number = Math.max(0, blow.strength * start - bent);
  x.value += blow.x * further;
  z.value += blow.z * further;
  const moving: number = x.velocity * blow.x + z.velocity * blow.z;
  const faster: number = Math.max(0, blow.strength * kick - moving);
  x.velocity += blow.x * faster;
  z.velocity += blow.z * faster;
}

export function createBodyRecoil(joints: Pick<StruckJoints, 'chest' | 'head' | 'arms'> & Partial<Pick<StruckJoints, 'lie'>>, weight?: GuardWeight | null): BodyRecoil {
  const lie: number = joints.lie ?? 0;
  const rootTilt: number = RECOIL.root * (1 + lie * RECOIL.lyingRoot);
  const torso: readonly Loose[] = joints.chest.map(loose);
  const trailing: readonly Loose[] = [...(joints.head === undefined ? [] : [joints.head]), ...joints.arms].map(loose);
  const head: Object3D | undefined = joints.head;
  const bendX: Spring = { value: 0, velocity: 0, target: 0 };
  const bendZ: Spring = { value: 0, velocity: 0, target: 0 };
  const openX: Spring = { value: 0, velocity: 0, target: 0 };
  const openZ: Spring = { value: 0, velocity: 0, target: 0 };
  const axis: Vector3 = new Vector3();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  let lagX: number = 0;
  let lagZ: number = 0;
  let side: number = 1;
  let applied: boolean = false;

  const turn = (part: Loose, x: number, z: number, twist: number): void => {
    part.beneath.copy(part.bone.quaternion);
    axis.set(z, twist, -x);
    const angle: number = axis.length();
    if (angle > 0) turnInWorld(part.bone, axis.divideScalar(angle), angle, spare);
  };

  const swing = (x: number, z: number, yaw: number): number => (x * Math.cos(yaw) - z * Math.sin(yaw)) * lie * RECOIL.lyingYaw;

  const restore = (): void => {
    weight?.restore();
    if (!applied) return;
    for (const part of trailing) part.bone.quaternion.copy(part.beneath);
    for (const part of torso) part.bone.quaternion.copy(part.beneath);
    applied = false;
  };

  return {
    strike(blow: Blow): void {
      push(bendX, bendZ, blow, RECOIL.start, RECOIL.kick);
      side = -side;
      if (blow.deflection !== undefined) {
        push(openX, openZ, { ...blow, strength: blow.deflection }, RECOIL.give, RECOIL.deflect);
        if (blow.deflection > 0) weight?.strike(blow.x, blow.z, blow.deflection, side);
      }
    },
    rear: (from: Blow): void => push(bendX, bendZ, from, 0, RECOIL.rear),
    step(dt: number): void {
      restore();
      springTo(bendX, 0);
      springTo(bendZ, 0);
      stepSpring(bendX, dt);
      stepSpring(bendZ, dt);
      stepSpring(openX, dt);
      stepSpring(openZ, dt);
      weight?.step(dt);
      const share: number = -Math.expm1(-dt / RECOIL.follow);
      lagX += (bendX.value - lagX) * share;
      lagZ += (bendZ.value - lagZ) * share;
    },
    restore,
    apply(yaw: number = 0): void {
      const behindX: number = lagX - bendX.value;
      const behindZ: number = lagZ - bendZ.value;
      const chestX: number = bendX.value + openX.value;
      const chestZ: number = bendZ.value + openZ.value;
      const bent: number = Math.hypot(chestX, chestZ);
      if (applied || Math.max(bent, Math.hypot(behindX, behindZ)) < RECOIL.rest) return;
      const each: number = torso.length > 0 ? RECOIL.bend / torso.length : 0;
      const across: number = chestX * Math.cos(yaw) - chestZ * Math.sin(yaw);
      const torque: number = across + side * (bent - Math.abs(across));
      const opening: number = Math.hypot(openX.value, openZ.value);
      const lateral: number = Math.min(1, Math.abs(across) / Math.max(RECOIL.rest, bent));
      const limit: number = RECOIL.bracedTurn + (RECOIL.openGuard - RECOIL.bracedTurn) * lateral;
      const twistRate: number = RECOIL.twist + (limit - RECOIL.twist) * Math.min(1, opening / Math.max(RECOIL.rest, bent));
      const twist: number = torso.length > 0 ? (torque * twistRate * (1 - lie)) / torso.length : 0;
      for (const part of torso) turn(part, chestX * each, chestZ * each, twist + swing(bendX.value, bendZ.value, yaw) * each);
      for (const part of trailing) {
        const loosely: number = part.bone === head ? RECOIL.whip : RECOIL.arms;
        const past: number = part.bone === head ? 1 : -1;
        turn(part, behindX * loosely, behindZ * loosely, swing(behindX, behindZ, yaw) * loosely * past);
      }
      applied = true;
    },
    reset(): void {
      weight?.reset();
      bendX.value = bendX.velocity = bendZ.value = bendZ.velocity = 0;
      openX.value = openX.velocity = openZ.value = openZ.velocity = 0;
      lagX = lagZ = 0;
    },
    pitch: (yaw: number): number => (bendX.value * Math.sin(yaw) + bendZ.value * Math.cos(yaw)) * rootTilt,
    roll: (yaw: number): number => -(bendX.value * Math.cos(yaw) - bendZ.value * Math.sin(yaw)) * rootTilt,
  };
}
