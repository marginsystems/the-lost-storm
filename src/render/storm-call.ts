import type { BufferGeometry, Mesh, MeshBasicMaterial, Scene } from 'three';
import { Color } from 'three';
import { disposeObject, skyBolt } from './effect-shapes.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import type { GroundLight } from './ground-light.ts';
import type { ParticleSystem } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const STORM_CALL = {
  color: 0x8fe4ff,
  delay: 0.6,
  lasts: 0.55,
  most: 8,
  flickers: 3,
  dip: 0.35,
  radius: 2.1,
  fill: 0.5,
  width: 1.2,
  wobble: 0.5,
  glow: 0.8,
  softGlow: 0.4,
  sparks: 22,
  sparkLift: 0.3,
} as const;

interface Call {
  readonly x: number;
  readonly z: number;
  wait: number;
  age: number;
  bolt: Mesh<BufferGeometry, MeshBasicMaterial> | null;
  light: GroundLight | null;
}

export interface StormCalls {
  call(x: number, z: number, delay?: number): void;
  step(dt: number): void;
  clear(): void;
  count(): number;
}

export interface StormCallDeps {
  readonly scene: Scene;
  readonly particles: ParticleSystem;
  readonly reducedMotion: () => boolean;
}

export function callLight(share: number): number {
  const left: number = 1 - Math.min(1, Math.max(0, share));
  const flicker: number = 1 - STORM_CALL.dip * (0.5 - 0.5 * Math.cos(share * STORM_CALL.flickers * Math.PI * 2));
  return left * left * flicker;
}

export function createStormCalls(deps: StormCallDeps): StormCalls {
  const { scene, particles } = deps;
  const color: Color = new Color(STORM_CALL.color);
  const calls: Call[] = [];

  const drop = (call: Call): void => {
    if (call.bolt !== null) {
      disposeObject(call.bolt);
      call.bolt.removeFromParent();
    }
    if (call.light !== null) {
      call.light.dispose();
      call.light.mesh.removeFromParent();
    }
  };

  const land = (call: Call): void => {
    const { x, z } = call;
    call.light = createGroundLight(color.clone(), { kind: 'round', radius: STORM_CALL.radius, inner: 0, arc: Math.PI * 2 }, { fill: STORM_CALL.fill, band: 0, width: STORM_CALL.width, wobble: STORM_CALL.wobble });
    call.light.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height, z), z);
    scene.add(call.light.mesh);
    if (deps.reducedMotion()) return;
    call.bolt = skyBolt(color);
    call.bolt.position.set(x, floorUp(x, 0, z), z);
    scene.add(call.bolt);
    particles.burst({ x, y: floorUp(x, STORM_CALL.sparkLift, z), z, count: STORM_CALL.sparks, color, dirX: 0, dirZ: 1, spread: Math.PI * 2, speed: { min: 1, max: 3.6 }, lift: { min: 1.2, max: 4.4 }, life: { min: 0.25, max: 0.6 }, size: { min: 0.1, max: 0.26 }, gravity: 4, drag: 1.6, jitter: 0.3 });
  };

  return {
    call(x: number, z: number, delay: number = STORM_CALL.delay): void {
      while (calls.length >= STORM_CALL.most) {
        const oldest: Call | undefined = calls.shift();
        if (oldest !== undefined) drop(oldest);
      }
      calls.push({ x, z, wait: delay, age: 0, bolt: null, light: null });
    },
    step(dt: number): void {
      for (let index: number = calls.length - 1; index >= 0; index -= 1) {
        const call: Call | undefined = calls[index];
        if (call === undefined) continue;
        if (call.wait > 0) {
          call.wait -= dt;
          if (call.wait > 0) continue;
        }
        if (call.light === null) land(call);
        else call.age += dt;
        const share: number = call.age / STORM_CALL.lasts;
        if (share >= 1) {
          drop(call);
          calls.splice(index, 1);
          continue;
        }
        const light: number = callLight(share);
        call.light?.pose((call.bolt === null ? STORM_CALL.softGlow : STORM_CALL.glow) * light, call.age);
        if (call.bolt !== null) call.bolt.material.opacity = light;
      }
    },
    clear(): void {
      for (const call of calls.splice(0, calls.length)) drop(call);
    },
    count: (): number => calls.length,
  };
}
