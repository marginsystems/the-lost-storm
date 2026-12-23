import type { BoxGeometry, Color, Mesh, ShaderMaterial } from 'three';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight, spread } from './ground-light.ts';
import type { LightArms } from './light-arms.ts';
import { createLightArms, hotCore, LIGHT_ARMS } from './light-arms.ts';

export const SLAM_TONGUES = {
  long: { arms: 3, arc: 1.7, pitch: 0.3, taper: 0.95, wobble: 0.36, halo: 0.085, haloStrength: 1.3, haloGrain: 0.6, core: 0.022, coreStrength: 2.6, coreGrain: 0.3, turn: -0.3 },
  short: { arms: 4, arc: 0.8, pitch: 0.55, taper: 0.95, wobble: 0.12, width: 0.03, strength: 1.7, grain: 0.4, turn: -0.2, apart: 0.7, reach: 0.7, hot: 0.3 },
} as const;

export interface SlamTongues {
  readonly meshes: readonly Mesh<BoxGeometry, ShaderMaterial>[];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, t: number, strength: number, time: number): void;
}

export function createSlamTongues(color: Color, radius: number, heading: number): SlamTongues {
  const { long, short } = SLAM_TONGUES;
  const sweep: LightArms = createLightArms(color, radius, heading, {
    arms: long.arms,
    arc: long.arc,
    pitch: long.pitch,
    taper: long.taper,
    wobble: radius * long.wobble,
    halo: { width: radius * long.halo, strength: long.haloStrength, grain: long.haloGrain },
    core: { width: radius * long.core, strength: long.coreStrength, grain: long.coreGrain },
  });
  const licks: GroundLight = createGroundLight(
    color.clone().lerp(hotCore(color), short.hot),
    { kind: 'round', radius, inner: 0, arc: short.arc },
    { fill: 0, band: 1, arms: short.arms, pitch: short.pitch, taper: short.taper, wobble: radius * short.wobble, width: radius * short.width, grain: short.grain, seed: Math.random() * LIGHT_ARMS.seeds, fine: true },
  );
  licks.mesh.renderOrder += 1;
  return {
    meshes: [...sweep.meshes, licks.mesh],
    place(x: number, y: number, z: number): void {
      sweep.place(x, y, z);
      licks.mesh.position.set(x, y, z);
    },
    pose(t: number, strength: number, time: number): void {
      const out: number = spread(t);
      sweep.pose({ front: out, turn: long.turn * out, strength, time });
      licks.mesh.rotation.z = heading + short.apart + short.turn * out;
      licks.front(short.reach * out);
      licks.pose(short.strength * strength * strength, time);
    },
  };
}
