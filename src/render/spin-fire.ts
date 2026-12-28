import { Color, type Object3D, Vector3 } from 'three';
import { glidesWith } from '../../sim/world/momentum.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { Spray } from './spark-spray.ts';
import { createFireEmbers, type FireEmbers } from './fire-embers.ts';
import { createFlameTongues, type FlameTongues } from './flame-tongues.ts';
import type { SkillBounceLight } from './skill-lights.ts';
import { liftHere } from './terrain-lift.ts';

const FIRE = {
  tint: '#ff9636',
  grain: 11.5,
  spacing: 0.123,
  inner: 0.26,
  tip: 0.98,
  pieces: 16,
  sparks: { speed: { min: 0.9, max: 4.45 }, lift: { min: -0.65, max: 2.3 }, life: { min: 0.16, max: 0.43 }, size: { min: 0.105, max: 0.255 }, drag: 3.4, gravity: -2.4, spread: 1.55, jitter: 0.062 },
  flame: { speed: { min: 0.9, max: 3.8 }, lift: { min: -0.74, max: 1.1 }, life: { min: 0.12, max: 0.235 }, size: { min: 0.32, max: 0.64 }, drag: 4.4, gravity: -1.4, spread: 0.81, jitter: 0.105 },
  peel: { speed: { min: 1.45, max: 3.9 }, lift: { min: -0.37, max: 1.86 }, life: { min: 0.15, max: 0.285 }, size: { min: 0.29, max: 0.62 }, drag: 5.2, gravity: -3.6, spread: 1.18, jitter: 0.13 },
  peelFrom: 0.83,
  outward: 0.62,
  flares: 2,
  sparksPerCut: 1,
  radius: 3.4,
  power: 8.25,
  taper: 0.47,
  cool: 11.5,
  cold: 0.04,
  flicker: 23,
  pulse: 0.09,
  source: 0.73,
  contact: { speed: { min: 2.15, max: 6.2 }, lift: { min: -1.6, max: 3.05 }, life: { min: 0.16, max: 0.4 }, size: { min: 0.102, max: 0.27 }, drag: 2.5, gravity: 6.8, spread: 1.82, jitter: 0.112 },
  flash: { speed: { min: 1.25, max: 4.7 }, lift: { min: -1.6, max: 1.73 }, life: { min: 0.13, max: 0.265 }, size: { min: 0.36, max: 0.67 }, drag: 3.7, gravity: -1.3, spread: 1.95, jitter: 0.22 },
  hot: 0xffc66a,
  height: 1.02,
  inward: 0.24,
  direct: 0.52,
  spray: 8,
  critical: 13,
  scatter: 4,
  scatterCrit: 8,
} as const;

const SHAVING: Color = new Color(FIRE.hot);

type Hit = Pick<Extract<WorldEvent, { type: 'damage' }>, 'direction' | 'pos' | 'skill' | 'burn' | 'crit' | 'amount'>;

export function spinContact(event: Hit, spray: Spray, flame?: Spray): void {
  const { direction, pos, skill } = event;
  if (event.burn || event.amount <= 0 || skill.press?.type !== 'channel' || !glidesWith(skill.press)) return;
  const dirX: number = direction.z + direction.x * FIRE.direct;
  const dirZ: number = -direction.x + direction.z * FIRE.direct;
  const x: number = pos.x - FIRE.inward * direction.x;
  const z: number = pos.z - FIRE.inward * direction.z;
  spray(x, FIRE.height, z, SHAVING, event.crit ? FIRE.critical : FIRE.spray, { ...FIRE.contact, dirX, dirZ });
  flame?.(x, FIRE.height, z, SHAVING, event.crit ? FIRE.scatterCrit : FIRE.scatter, { ...FIRE.flash, dirX, dirZ });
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
  const fire: FlameTongues = createFlameTongues(parent, undefined, random, FIRE.grain);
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
        const along: number = FIRE.inner + (FIRE.tip - FIRE.inner) * Math.sqrt(random());
        const shed: boolean = along >= FIRE.peelFrom;
        end.sub(point);
        point.addScaledVector(end, along);
        const height: number = point.y - liftHere(point.x, point.z);
        const outward: number = shed && end.lengthSq() > 0 ? FIRE.outward * distance / end.length() : 0;
        const drift = { dirX: dirX + end.x * outward, dirZ: dirZ + end.z * outward };
        fire.spray(point.x, height, point.z, tint, FIRE.flares, { ...(shed ? FIRE.peel : FIRE.flame), ...drift });
        embers.spray(point.x, height, point.z, tint, FIRE.sparksPerCut, { ...FIRE.sparks, ...drift });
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
