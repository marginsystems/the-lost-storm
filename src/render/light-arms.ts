import type { BoxGeometry, Mesh, ShaderMaterial } from 'three';
import { Color } from 'three';
import type { GroundLight, GroundLightForm } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';

export const LIGHT_ARMS = {
  hot: 0.6,
  seeds: 40,
} as const;

export interface ArmLight {
  readonly width: number;
  readonly strength: number;
  readonly grain?: number;
}

export interface ArmShape {
  readonly arms: number;
  readonly arc: number;
  readonly pitch: number;
  readonly taper: number;
  readonly wobble: number;
  readonly halo: ArmLight;
  readonly core: ArmLight;
}

export interface ArmPose {
  readonly front: number;
  readonly turn: number;
  readonly strength: number;
  readonly time: number;
}

export interface LightArms {
  readonly meshes: readonly Mesh<BoxGeometry, ShaderMaterial>[];
  place(this: void, x: number, y: number, z: number): void;
  pose(this: void, at: ArmPose): void;
  dispose(this: void): void;
}

const FIRE_CORE: Color = new Color(0xffe2a0);
const COLD_CORE: Color = new Color(0xffffff);

export function hotCore(color: Color): Color {
  return color.clone().lerp(color.r > color.b ? FIRE_CORE : COLD_CORE, LIGHT_ARMS.hot);
}

export function scaledArms(shape: ArmShape, radius: number): ArmShape {
  const { halo, core } = shape;
  return { ...shape, wobble: shape.wobble * radius, halo: { ...halo, width: halo.width * radius }, core: { ...core, width: core.width * radius } };
}

export function createLightArms(color: Color, radius: number, heading: number, shape: ArmShape): LightArms {
  const { arms, arc, pitch, taper, wobble, halo, core } = shape;
  const form: GroundLightForm = { kind: 'round', radius, inner: 0, arc };
  const shared = { fill: 0, band: 1, arms, pitch, taper, wobble, seed: Math.random() * LIGHT_ARMS.seeds } as const;
  const glow: GroundLight = createGroundLight(color, form, { ...shared, ...halo });
  const heart: GroundLight = createGroundLight(hotCore(color), form, { ...shared, ...core, fine: true });
  heart.mesh.renderOrder += 1;
  const lights: readonly GroundLight[] = [glow, heart];
  return {
    meshes: lights.map((light: GroundLight): Mesh<BoxGeometry, ShaderMaterial> => light.mesh),
    place(x: number, y: number, z: number): void {
      for (const light of lights) light.mesh.position.set(x, y, z);
    },
    pose({ front, turn, strength, time }: ArmPose): void {
      for (const light of lights) {
        light.mesh.rotation.z = heading + turn;
        light.front(front);
      }
      glow.pose(halo.strength * strength, time);
      heart.pose(core.strength * strength * strength, time);
    },
    dispose(): void {
      for (const light of lights) light.dispose();
    },
  };
}
