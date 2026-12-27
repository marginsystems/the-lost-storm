import { Color, type Object3D, Vector3 } from 'three';
import { glidesWith } from '../../sim/world/momentum.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { Spray } from './spark-spray.ts';
import { createFireEmbers, type FireEmbers } from './fire-embers.ts';
import { createFlameTongues, type FlameTongues } from './flame-tongues.ts';
import type { SkillBounceLight } from './skill-lights.ts';
import { liftHere } from './terrain-lift.ts';

const FIRE = {
  tint: '#ffb44a',
  spacing: 0.11,
  inner: 0.26,
  tip: 0.98,
  pieces: 16,
  sparks: { speed: { min: 0.65, max: 3.65 }, lift: { min: 0.25, max: 2.9 }, life: { min: 0.15, max: 0.46 }, size: { min: 0.088, max: 0.235 }, drag: 3.2, gravity: -4.5, spread: 1.9, jitter: 0.038 },
  flame: { speed: { min: 0.3, max: 1.25 }, lift: { min: 0.33, max: 1.5 }, life: { min: 0.1, max: 0.215 }, size: { min: 0.23, max: 0.49 }, drag: 2.1, gravity: 1.1, spread: 0.75, jitter: 0.065 },
  flares: 2,
  sparksPerCut: 1,
  radius: 3.15,
  power: 6.4,
  taper: 0.29,
  cool: 14,
  cold: 0.04,
  flicker: 23,
  pulse: 0.09,
  source: 0.67,
  contact: { speed: { min: 1.6, max: 5.2 }, lift: { min: -0.81, max: 2.64 }, life: { min: 0.16, max: 0.38 }, size: { min: 0.092, max: 0.21 }, drag: 2, gravity: 6.8, spread: 1.5, jitter: 0.09 },
  hot: 0xffc66a,
  height: 1.02,
  inward: 0.24,
  direct: 0.52,
  spray: 5,
  critical: 9,
} as const;

const SHAVING: Color = new Color(FIRE.hot);

type Hit = Pick<Extract<WorldEvent, { type: 'damage' }>, 'direction' | 'pos' | 'skill' | 'burn' | 'crit' | 'amount'>;

export function spinContact(event: Hit, spray: Spray): void {
  const { direction, pos, skill } = event;
  if (event.burn || event.amount <= 0 || skill.press?.type !== 'channel' || !glidesWith(skill.press)) return;
  const dirX: number = direction.z + direction.x * FIRE.direct;
  const dirZ: number = -direction.x + direction.z * FIRE.direct;
  spray(pos.x - FIRE.inward * direction.x, FIRE.height, pos.z - FIRE.inward * direction.z, SHAVING, event.crit ? FIRE.critical : FIRE.spray, { ...FIRE.contact, dirX, dirZ });
}

export interface SpinCut {
  readonly hilt: Vector3;
  readonly tip: Vector3;
}

export interface SpinFire {
  light(): SkillBounceLight | null;
  kindle(before: SpinCut, after: SpinCut, wake: SpinCut, strength: number, clock: number): void;
  step(dt: number, clock: number): void;
  clear(): void;
  dispose(): void;
}

export function createSpinFire(parent: Object3D, random: () => number = Math.random): SpinFire {
  const embers: FireEmbers = createFireEmbers(parent, undefined, random);
  const fire: FlameTongues = createFlameTongues(parent, undefined, random);
  const point: Vector3 = new Vector3();
  const end: Vector3 = new Vector3();
  const tint: Color = new Color(FIRE.tint);
  let credit: number = 0;
  let light: SkillBounceLight | null = null;
  const clear = (): void => {
    fire.clear();
    embers.clear();
    credit = 0;
    light = null;
  };
  return {
    light: (): SkillBounceLight | null => light,
    kindle(before: SpinCut, after: SpinCut, wake: SpinCut, strength: number, clock: number): void {
      const distance: number = after.tip.distanceTo(before.tip);
      if (distance <= 0 || strength <= 0) return;
      point.lerpVectors(after.hilt, after.tip, FIRE.source);
      end.lerpVectors(wake.hilt, wake.tip, FIRE.source).sub(point);
      const power: number = FIRE.power * strength * (1 + FIRE.pulse * Math.sin(clock * FIRE.flicker));
      light = { x: point.x, y: point.y, z: point.z, radius: FIRE.radius, strength: power, color: FIRE.tint, tail: { dx: end.x, dy: end.y, dz: end.z, share: FIRE.taper } };
      const amount: number = Math.min(FIRE.pieces, strength * distance / FIRE.spacing);
      const due: number = credit + amount;
      const dirX: number = after.tip.x - before.tip.x;
      const dirZ: number = after.tip.z - before.tip.z;
      for (let index: number = 1; index <= due; index += 1) {
        const t: number = (index - credit) / amount;
        point.lerpVectors(before.hilt, after.hilt, t);
        end.lerpVectors(before.tip, after.tip, t);
        point.lerp(end, FIRE.inner + (FIRE.tip - FIRE.inner) * Math.sqrt(random()));
        const height: number = point.y - liftHere(point.x, point.z);
        fire.spray(point.x, height, point.z, tint, FIRE.flares, { ...FIRE.flame, dirX, dirZ });
        embers.spray(point.x, height, point.z, tint, FIRE.sparksPerCut, { ...FIRE.sparks, dirX, dirZ });
      }
      credit = due - Math.floor(due);
    },
    step(dt: number, clock: number): void {
      if (light !== null) {
        const strength: number = light.strength * Math.exp(-dt * FIRE.cool);
        light = strength > FIRE.cold ? { ...light, strength } : null;
      }
      if (fire.loose > 0 || fire.mesh.visible) fire.update(dt, clock);
      embers.update(dt);
    },
    clear,
    dispose(): void {
      clear();
      for (const { mesh } of [fire, embers]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
