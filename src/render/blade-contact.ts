import { Matrix4, Vector3 } from 'three';
import type { BladeFrame, BladePath, BladePoint } from './blade-path.ts';
import { BLADE_PATH } from './blade-path.ts';
import type { Blade } from './blade-sampler.ts';

interface Offset {
  readonly tip: Vector3;
  readonly hilt: Vector3;
}

interface Trace extends Offset {
  time: number;
}

export interface BladeContact {
  begin(path: BladePath, blade: Blade): void;
  follow(place: Matrix4, head: number): readonly BladeFrame[];
}

function offset(): Offset {
  return { tip: new Vector3(), hilt: new Vector3() };
}

function apply(out: Vector3, point: BladePoint, before: Vector3, now: Vector3, t: number): void {
  out.lerpVectors(before, now, t);
  out.x += point.x;
  out.y += point.y;
  out.z += point.z;
}

export function createBladeContact(): BladeContact {
  const frames: Trace[] = Array.from({ length: BLADE_PATH.segments + 1 }, (): Trace => ({ time: 0, ...offset() }));
  const local: Matrix4 = new Matrix4();
  const previous: Offset = offset();
  const current: Offset = offset();
  const point: Vector3 = new Vector3();
  let last: number = 0;
  let source: readonly BladeFrame[] = [];
  let held: Blade | null = null;

  const delta = (out: Vector3, position: Vector3, from: BladePoint, to: BladePoint, t: number): void => {
    point.set(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t);
    out.copy(position).applyMatrix4(local).sub(point);
  };

  return {
    begin(path: BladePath, blade: Blade): void {
      source = path.frames;
      held = blade;
      last = 0;
      previous.tip.setScalar(0);
      previous.hilt.setScalar(0);
      source.forEach((frame: BladeFrame, index: number): void => {
        const trace: Trace | undefined = frames[index];
        if (trace === undefined) return;
        trace.time = frame.time;
        trace.tip.copy(frame.tip);
        trace.hilt.copy(frame.hilt);
      });
    },
    follow(place: Matrix4, head: number): readonly BladeFrame[] {
      const at: number = head * BLADE_PATH.segments;
      const lo: number = Math.floor(at);
      const a: BladeFrame | undefined = source[lo];
      const b: BladeFrame | undefined = source[lo + 1] ?? a;
      if (held === null || at <= last || a === undefined || b === undefined) return frames;
      held.holder.updateWorldMatrix(true, false);
      local.copy(place).invert().multiply(held.holder.matrixWorld);
      delta(current.tip, held.tip, a.tip, b.tip, at - lo);
      delta(current.hilt, held.hilt, a.hilt, b.hilt, at - lo);
      for (let i: number = Math.ceil(last); i <= Math.ceil(at); i++) {
        const frame: BladeFrame | undefined = source[i];
        const trace: Trace | undefined = frames[i];
        if (frame === undefined || trace === undefined) continue;
        const t: number = Math.min(1, (i - last) / (at - last));
        apply(trace.tip, frame.tip, previous.tip, current.tip, t);
        apply(trace.hilt, frame.hilt, previous.hilt, current.hilt, t);
      }
      last = at;
      previous.tip.copy(current.tip);
      previous.hilt.copy(current.hilt);
      return frames;
    },
  };
}
