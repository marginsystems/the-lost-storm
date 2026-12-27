import fixtures from '../../data/street-fixtures.json' with { type: 'json' };
import { Color, Vector3 } from 'three';
import type { BakeLight } from './zone-bake-scene.ts';

interface Socket {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface StreetFixture {
  readonly model: string;
  readonly steam: boolean;
  readonly color?: string;
  readonly intensity?: number;
  readonly sources: readonly Socket[];
}

interface FixturePose extends Socket {
  readonly model: string;
  readonly yaw: number;
  readonly scale: number;
}

const LIGHT = {
  reach: 8,
  decay: 2,
  axis: new Vector3(0, 1, 0),
} as const;

const MODELS: ReadonlyMap<string, StreetFixture> = new Map(fixtures.map((row: StreetFixture): [string, StreetFixture] => [row.model, row]));

export function ventsSteam(model: string): boolean {
  return MODELS.get(model)?.steam === true;
}

export function fixtureLights(pose: FixturePose): BakeLight[] {
  const fixture: StreetFixture | undefined = MODELS.get(pose.model);
  if (fixture?.color === undefined || fixture.intensity === undefined) return [];
  const color: Color = new Color(fixture.color);
  const intensity: number = fixture.intensity * pose.scale ** LIGHT.decay;
  return fixture.sources.map((source: Socket): BakeLight => {
    const at: Vector3 = new Vector3(source.x, source.y, source.z).multiplyScalar(pose.scale).applyAxisAngle(LIGHT.axis, pose.yaw);
    return {
      x: pose.x + at.x, y: pose.y + at.y, z: pose.z + at.z,
      color: [color.r, color.g, color.b], intensity, distance: LIGHT.reach * pose.scale, decay: LIGHT.decay,
    };
  });
}
