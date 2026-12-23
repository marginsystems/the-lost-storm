import type { IUniform, Texture } from 'three';
import { Vector2 } from 'three';
import type { VoidShore } from '../../sim/content/story-types.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import { CAMERA } from './iso-camera.ts';
import { STAGE } from './stage.ts';
import { floorSources, surfaceColourMap, surfaceNormalMap } from './surfaces.ts';
import { glimpseTurn } from './void-glimpse.ts';

export interface WakeFloor {
  readonly stone: SurfaceDef;
  readonly earth: SurfaceDef;
}

export interface WakeGroundUniforms {
  readonly [name: string]: IUniform<unknown>;
  readonly uWakeStone: IUniform<Texture>;
  readonly uWakeStoneBump: IUniform<Texture>;
  readonly uWakeEarth: IUniform<Texture>;
  readonly uWakeMetres: IUniform<Vector2>;
  readonly uWakeWay: IUniform<Vector2>;
  readonly uWakeSun: IUniform<Vector2>;
  readonly uWakeTime: IUniform<number>;
}

export interface WakeGround {
  readonly uniforms: WakeGroundUniforms;
  readonly ready: Promise<void>;
}

export function wakeFloor(content: Pick<Content, 'surfaces'>, zone: ZoneDef): WakeFloor | null {
  const shore: VoidShore | null = zone.void?.shore ?? null;
  const stone: SurfaceDef | null = content.surfaces.get(shore?.surface ?? '') ?? null;
  const earth: SurfaceDef | null = content.surfaces.get(shore?.ground?.sand ?? '') ?? null;
  return stone === null || earth === null ? null : { stone, earth };
}

export function wakeWay(): Vector2 {
  const turn: number = glimpseTurn(CAMERA.yawDegrees, WAKE_ARCH.turn);
  return new Vector2(Math.sin(turn), Math.cos(turn));
}

export function wakeSun(way: Vector2): Vector2 {
  const { stormOffsetX: x, stormOffsetZ: z } = STAGE;
  return new Vector2(x * way.y - z * way.x, -(x * way.x + z * way.y)).normalize();
}

export function createWakeGround(floor: WakeFloor | null, blank: Texture, time: IUniform<number>): WakeGround {
  const way: Vector2 = wakeWay();
  return {
    uniforms: {
      uWakeStone: { value: floor === null ? blank : surfaceColourMap(floor.stone) },
      uWakeStoneBump: { value: floor === null ? blank : (surfaceNormalMap(floor.stone) ?? blank) },
      uWakeEarth: { value: floor === null ? blank : surfaceColourMap(floor.earth) },
      uWakeMetres: { value: new Vector2(floor?.stone.metres ?? 0, floor?.earth.metres ?? 0) },
      uWakeWay: { value: way },
      uWakeSun: { value: wakeSun(way) },
      uWakeTime: time,
    },
    ready: floor === null ? Promise.resolve() : floorSources([floor.stone, floor.earth]).then((): void => undefined),
  };
}
