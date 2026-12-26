import type { Vec2 } from '../../sim/math.ts';
import type { WakeStage } from '../../sim/world/wake.ts';
import { wakeFrame, WAKE_SHOT } from '../opening/wake-shot.ts';
import type { ZoneWake } from '../../sim/content/story-types.ts';
import { CAMERA } from './iso-camera.ts';
import type { LampGlow } from './mist-lamps.ts';
import { lampGlow } from './mist-lamps.ts';

export const WAKE_LIGHT = {
  key: { color: 0xffe8cd, intensity: 3.0, turnDegrees: -55, elevationDegrees: 42, distance: 4.5 },
  rim: { color: 0x8796ac, intensity: 3.5, turnDegrees: 205, elevationDegrees: 42, distance: 4 },
  reach: 12,
} as const;

interface LampSpec {
  readonly color: number;
  readonly intensity: number;
  readonly turnDegrees: number;
  readonly elevationDegrees: number;
  readonly distance: number;
}

export interface LampOffset {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface WakeLights {
  readonly glows: readonly LampGlow[];
  readonly update: (hero: Vec2, floor: number, lit: number, cameraYawDegrees: number) => void;
}

function smoother(value: number): number {
  const t: number = Math.min(1, Math.max(0, value));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function wakeLit(stage: WakeStage | null): number {
  return stage === null ? 0 : 1 - smoother(stage.settle);
}

export function lampOffset(spec: LampSpec, cameraYawDegrees: number): LampOffset {
  const yaw: number = ((cameraYawDegrees + spec.turnDegrees) * Math.PI) / 180;
  const pitch: number = (spec.elevationDegrees * Math.PI) / 180;
  const across: number = Math.cos(pitch) * spec.distance;
  return { x: Math.sin(yaw) * across, y: Math.sin(pitch) * spec.distance, z: Math.cos(yaw) * across };
}

export function reachShare(away: number): number {
  return (1 - Math.min(1, away / WAKE_LIGHT.reach) ** 4) ** 2;
}

interface Lamp {
  readonly glow: LampGlow;
  readonly spec: LampSpec;
}

function lamp(spec: LampSpec): Lamp {
  return { glow: lampGlow(spec.color, WAKE_LIGHT.reach, 0), spec };
}

export function createWakeLights(): WakeLights {
  const lamps: readonly Lamp[] = [lamp(WAKE_LIGHT.key), lamp(WAKE_LIGHT.rim)];
  return {
    glows: lamps.map(({ glow }: Lamp): LampGlow => glow),
    update: (hero: Vec2, floor: number, lit: number, cameraYawDegrees: number): void => {
      for (const { glow, spec } of lamps) {
        const offset: LampOffset = lampOffset(spec, cameraYawDegrees);
        glow.intensity = (spec.intensity * lit) / reachShare(spec.distance);
        glow.at.set(hero.x + offset.x, floor + offset.y, hero.z + offset.z);
      }
    },
  };
}

export function wakeCameraYaw(plan: ZoneWake, elapsed: number): number {
  const blend: number = wakeFrame(plan, elapsed).shot.blend;
  return WAKE_SHOT.start.yawDegrees + (CAMERA.yawDegrees - WAKE_SHOT.start.yawDegrees) * blend;
}
