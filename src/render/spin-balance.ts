import type { AnimationAction, Object3D } from 'three';
import type { RigInstance } from './character-loader.ts';
import { easeInOut } from './motion-blend.ts';
import { centreShift, createSpinCentre, followPivot, holdSpinCentre, type SpinCentre } from './spin-centre.ts';
import { spinWeight, type SpinPlayback } from './spin-clips.ts';
import { spinPosture, type SpinPosture } from './spin-posture.ts';

const SHIFT = { enter: 0.29, letGo: 0.41, plant: 0.25, brace: 0.69 } as const;

export interface SpinBalance {
  begin(playback: SpinPlayback): void;
  restore(): void;
  shift(pose: AnimationAction | null, yaw: number): boolean;
  feet(dt: number, floor: number): void;
  step(dt: number, turn: number, spinning: boolean, released: boolean): void;
  follow(): void;
  remove(action: AnimationAction): void;
  empty(): boolean;
}

export function spinBalance(rig: RigInstance, hips: Object3D | null, scale: number): SpinBalance {
  const centre: SpinCentre = createSpinCentre();
  const layers = new Set<AnimationAction>();
  let posture: SpinPosture | null | undefined;
  let pivot: Object3D | null = hips;
  let transfer: boolean = false;
  let elapsed: number = 0;
  let braking: number = 0;
  let phase: number = 0;
  let heading: number = 0;
  return {
    begin(playback: SpinPlayback): void {
      pivot = playback.sequence?.pivot ?? hips;
      transfer = playback.sequence?.clips.weightTransfer === true;
      if (transfer && posture === undefined) posture = spinPosture(rig, scale);
      elapsed = 0;
      braking = 0;
    },
    restore(): void {
      posture?.restore();
    },
    shift(pose: AnimationAction | null, yaw: number): boolean {
      const active: boolean = holdSpinCentre(centre, spinWeight(layers, pose));
      if (!active || pivot === null || (transfer && posture)) return false;
      const shift = centreShift(centre, yaw);
      rig.root.position.x += shift.x;
      rig.root.position.z += shift.z;
      return true;
    },
    feet(dt: number, floor: number): void {
      if (transfer) posture?.feet(dt, floor);
    },
    step(dt: number, turn: number, spinning: boolean, released: boolean): void {
      if (!transfer || !posture) return;
      if (spinning) {
        elapsed = Math.min(SHIFT.enter, elapsed + dt);
        phase = turn;
        heading = rig.root.rotation.y - phase;
      } else if (released) {
        braking += dt;
        if (dt > 0) phase = rig.root.rotation.y - heading;
      } else {
        elapsed = 0;
        transfer = false;
      }
      const power: number = easeInOut(elapsed / SHIFT.enter) * (1 - easeInOut((braking - SHIFT.plant) / (SHIFT.brace - SHIFT.plant)));
      posture.apply(phase, power, Math.min(1, braking / SHIFT.letGo), braking);
    },
    follow(): void {
      if (pivot !== null) followPivot(centre, rig.root, pivot);
    },
    remove(action: AnimationAction): void {
      layers.delete(action);
    },
    empty: (): boolean => layers.size === 0,
  };
}
