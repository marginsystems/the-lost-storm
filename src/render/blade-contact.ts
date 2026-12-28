import { Matrix4, Quaternion, Vector3 } from 'three';
import type { BladeFrame, BladePath } from './blade-path.ts';
import { BLADE_PATH } from './blade-path.ts';
import type { Blade } from './blade-sampler.ts';

const ARC = { reversalCosine: -0.95 } as const;

interface Trace {
  time: number;
  readonly tip: Vector3;
  readonly hilt: Vector3;
}

export interface BladeContact {
  begin(path: BladePath, blade: Blade): void;
  follow(place: Matrix4, head: number): readonly BladeFrame[];
}

export function createBladeContact(): BladeContact {
  const frames: Trace[] = Array.from({ length: BLADE_PATH.segments + 1 }, (): Trace => ({ time: 0, tip: new Vector3(), hilt: new Vector3() }));
  const local: Matrix4 = new Matrix4();
  const priorHilt: Vector3 = new Vector3();
  const priorAxis: Vector3 = new Vector3();
  const hilt: Vector3 = new Vector3();
  const axis: Vector3 = new Vector3();
  const turn: Quaternion = new Quaternion();
  const sample: Quaternion = new Quaternion();
  const from: Vector3 = new Vector3();
  const to: Vector3 = new Vector3();
  let last: number = -1;
  let held: Blade | null = null;

  return {
    begin(path: BladePath, blade: Blade): void {
      held = blade;
      last = -1;
      path.frames.forEach((frame: BladeFrame, index: number): void => {
        const trace: Trace | undefined = frames[index];
        if (trace === undefined) return;
        trace.time = frame.time;
        trace.tip.copy(frame.tip);
        trace.hilt.copy(frame.hilt);
      });
    },
    follow(place: Matrix4, head: number): readonly BladeFrame[] {
      const at: number = head * BLADE_PATH.segments;
      if (held === null || at < last || head < 0 || head > 1) return frames;
      held.holder.updateWorldMatrix(true, false);
      local.copy(place).invert().multiply(held.holder.matrixWorld);
      hilt.copy(held.hilt).applyMatrix4(local);
      axis.copy(held.tip).applyMatrix4(local).sub(hilt);
      const length: number = axis.length();
      const before: number = priorAxis.length();
      const start: number = Math.max(0, Math.floor(last));
      const end: number = Math.floor(at);
      const reversing: boolean = last >= 0 && end - start > 1 && priorAxis.dot(axis) < ARC.reversalCosine * before * length;
      if (reversing) turn.setFromUnitVectors(from.copy(priorAxis).normalize(), to.copy(axis).normalize());
      for (let i: number = start; i <= Math.ceil(at); i++) {
        const trace: Trace | undefined = frames[i];
        if (trace === undefined) continue;
        const t: number = last < 0 || i >= end ? 1 : (i - start) / (end - start);
        trace.hilt.lerpVectors(priorHilt, hilt, t);
        if (reversing && t > 0 && t < 1) trace.tip.copy(from).applyQuaternion(sample.identity().slerp(turn, t));
        else trace.tip.lerpVectors(priorAxis, axis, t);
        trace.tip.setLength(before + (length - before) * t).add(trace.hilt);
      }
      last = at;
      priorHilt.copy(hilt);
      priorAxis.copy(axis);
      return frames;
    },
  };
}
