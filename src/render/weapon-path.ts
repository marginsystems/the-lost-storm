import { Vector3 } from 'three';
import { BLADE_PATH, type BladeFrame, type BladePath } from './blade-path.ts';
import type { Blade } from './blade-sampler.ts';

export const WEAPON_PATH = {
  span: 0.12,
  samples: 32,
  speed: 3.5,
  length: 0.12,
  jump: 3,
  stall: 0.09,
} as const;

interface Sample extends BladeFrame {
  time: number;
  readonly hilt: Vector3;
  readonly tip: Vector3;
}

export interface WeaponPath {
  readonly path: BladePath;
  record(blade: Blade, time: number): boolean;
  reset(): void;
}

function sample(): Sample {
  return { time: 0, hilt: new Vector3(), tip: new Vector3() };
}

function interpolate(out: Sample, before: Sample, after: Sample, time: number): void {
  const part: number = after.time > before.time ? Math.min(1, Math.max(0, (time - before.time) / (after.time - before.time))) : 1;
  out.time = time;
  out.hilt.lerpVectors(before.hilt, after.hilt, part);
  out.tip.lerpVectors(before.tip, after.tip, part);
  const length: number = before.hilt.distanceTo(before.tip) * (1 - part) + after.hilt.distanceTo(after.tip) * part;
  out.tip.sub(out.hilt).setLength(length).add(out.hilt);
}

export function createWeaponPath(): WeaponPath {
  const history: Sample[] = [];
  const spares: Sample[] = Array.from({ length: WEAPON_PATH.samples }, sample);
  const frames: Sample[] = Array.from({ length: BLADE_PATH.segments + 1 }, sample);
  const path: BladePath = { frames, from: 0, to: 1 };
  const reset = (): void => {
    spares.push(...history);
    history.length = 0;
  };

  const trace = (now: Sample): boolean => {
    const first: Sample | undefined = history[0];
    if (first === undefined || history.length < 2) return false;
    const start: number = Math.max(first.time, now.time - WEAPON_PATH.span);
    let at: number = 0;
    let length: number = 0;
    let last: Sample | null = null;
    for (const [index, frame] of frames.entries()) {
      const time: number = start + (now.time - start) * index / BLADE_PATH.segments;
      while (at + 1 < history.length - 1 && (history[at + 1]?.time ?? Infinity) < time) at += 1;
      interpolate(frame, history[at] ?? first, history[at + 1] ?? now, time);
      if (last !== null) length += frame.tip.distanceTo(last.tip);
      last = frame;
    }
    const size: number = Math.max(1, now.hilt.distanceTo(now.tip));
    return length >= size * Math.max(WEAPON_PATH.length, WEAPON_PATH.speed * (now.time - start));
  };

  return {
    path,
    reset,
    record(blade: Blade, time: number): boolean {
      const last: Sample | undefined = history.at(-1);
      if (last !== undefined && last.time === time) return false;
      const next: Sample | undefined = spares.pop() ?? history.shift();
      if (next === undefined) return false;
      blade.holder.updateWorldMatrix(true, false);
      next.time = time;
      next.tip.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
      next.hilt.copy(blade.hilt).applyMatrix4(blade.holder.matrixWorld);
      if (last !== undefined && (time < last.time || time - last.time > WEAPON_PATH.stall || next.hilt.distanceTo(last.hilt) > WEAPON_PATH.jump)) reset();
      history.push(next);
      return trace(next);
    },
  };
}
