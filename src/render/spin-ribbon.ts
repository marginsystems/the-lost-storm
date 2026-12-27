import { Color, type Object3D, Vector3 } from 'three';
import { BLADE_PATH, type BladePath } from './blade-path.ts';
import { heldBlade, type Blade, type BladeRig } from './blade-sampler.ts';
import { createBladeTrail, type BladeTrail } from './blade-trail.ts';
import { createSpinFire, type SpinFire } from './spin-fire.ts';
import { createHotSteel, type HotSteel } from './wheelsteel.ts';
import type { SkillBounceLight } from './skill-lights.ts';

const RIBBON = {
  history: 48,
  seconds: 0.168,
  lightLag: 0.35,
  head: 0.999,
  inner: 0.28,
  maxShift: 1.65,
  brightness: 0.97,
  brightAt: 0.085,
  motionAt: 0.95,
  shortest: 0.045,
} as const;

interface Cut {
  time: number;
  readonly centre: Vector3;
  readonly tip: Vector3;
  readonly hilt: Vector3;
}

export interface SpinRibbon {
  step(dt: number, active: boolean, color: string, power?: number): void;
  light(): SkillBounceLight | null;
  clear(): void;
  dispose(): void;
}

function cut(): Cut {
  return { time: 0, centre: new Vector3(), tip: new Vector3(), hilt: new Vector3() };
}

function curve(point: Vector3, a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number): void {
  const u: number = 1 - t;
  point.copy(b).multiplyScalar(u * (1 + t - 1.5 * t * t)).addScaledVector(c, t * (1 + u - 1.5 * u * u))
    .addScaledVector(a, -0.5 * t * u * u).addScaledVector(d, -0.5 * t * t * u);
}

export function createSpinRibbon(parent: Object3D, rig: BladeRig): SpinRibbon {
  const history: Cut[] = Array.from({ length: RIBBON.history }, cut);
  const frames: Cut[] = Array.from({ length: BLADE_PATH.segments + 1 }, cut);
  const path: BladePath = { frames, from: 0, to: 1 };
  const trail: BladeTrail = createBladeTrail(Math.random, true);
  parent.add(trail.mesh);
  const steel: HotSteel = createHotSteel();
  const fire: SpinFire = createSpinFire(parent);
  const tint: Color = new Color();
  let blade: Blade | null = null;
  let clock: number = 0;
  let first: number = 0;
  let count: number = 0;
  const origin: Cut = cut();
  const at = (age: number): Cut => history[(first + Math.min(count - 1, Math.max(0, age))) % history.length] ?? origin;
  const clear = (): void => {
    trail.clear();
    fire.clear();
    steel.clear();
    blade = null;
    count = 0;
    clock = 0;
  };
  const fade = (dt: number): void => {
    count = 0;
    blade = null;
    trail.release();
    trail.step(dt, 0);
  };
  return {
    light: (): SkillBounceLight | null => fire.light(),
    step(dt: number, active: boolean, color: string, power: number = 1): void {
      if (!rig.root.visible) {
        clear();
        return;
      }
      if (dt <= 0) return;
      fire.step(dt, clock + dt);
      steel.step(dt, 0);
      if (!active) {
        clock += dt;
        if (count > 0 || trail.live()) fade(dt);
        return;
      }
      if (blade === null || rig.inHands?.().includes(blade.holder) !== true) {
        clear();
        blade = heldBlade(rig);
        steel.take(blade?.holder ?? null);
      }
      if (blade === null || !blade.holder.visible || blade.holder.children[0]?.visible === false) {
        clear();
        return;
      }
      blade.holder.updateWorldMatrix(true, false);
      clock += dt;
      first = (first + history.length - 1) % history.length;
      count = Math.min(history.length, count + 1);
      const head: Cut = at(0);
      head.time = clock;
      head.centre.setFromMatrixPosition(rig.root.matrixWorld);
      head.tip.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
      head.hilt.copy(blade.hilt).applyMatrix4(blade.holder.matrixWorld).lerp(head.tip, RIBBON.inner);
      if (dt > RIBBON.seconds || head.centre.distanceTo(at(1).centre) > RIBBON.maxShift) {
        count = 1;
        trail.clear();
        fire.clear();
        steel.clear();
        steel.take(blade.holder);
      }
      if (count < 2) return;
      const span: number = Math.min(RIBBON.seconds, clock - at(count - 1).time);
      let cursor: number = 0;
      for (let index: number = BLADE_PATH.segments; index >= 0; index -= 1) {
        const frame: Cut | undefined = frames[index];
        if (frame === undefined) continue;
        const wanted: number = clock - span * (1 - index / BLADE_PATH.segments);
        while (cursor + 2 < count && at(cursor + 1).time > wanted) cursor += 1;
        const a: Cut = at(cursor - 1);
        const b: Cut = at(cursor);
        const c: Cut = at(cursor + 1);
        const d: Cut = at(cursor + 2);
        const t: number = Math.min(1, Math.max(0, (b.time - wanted) / (b.time - c.time)));
        curve(frame.tip, a.tip, b.tip, c.tip, d.tip, t);
        curve(frame.hilt, a.hilt, b.hilt, c.hilt, d.hilt, t);
      }
      const moved: number = head.tip.distanceTo(at(cursor + 1).tip);
      const strength: number = Math.min(1, power, span / RIBBON.brightAt, moved / RIBBON.motionAt);
      if (strength <= RIBBON.shortest) {
        trail.clear();
        return;
      }
      steel.step(0, strength);
      tint.set(color);
      const wake: Cut = frames[Math.round(BLADE_PATH.segments * (1 - RIBBON.lightLag))] ?? head;
      fire.kindle(at(1), head, wake, strength, clock);
      trail.spin(path, tint, strength * RIBBON.brightness, RIBBON.head, clock);
    },
    clear,
    dispose(): void {
      clear();
      fire.dispose();
      trail.dispose();
    },
  };
}
