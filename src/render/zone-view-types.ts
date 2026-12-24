import type { Group, Vector2, Vector3 } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import type { FigureSize } from './figure-gauge.ts';
import type { LifeEvent } from './life-view.ts';
import type { FlameSite } from './torch-flames.ts';

export interface ViewFocus {
  readonly look: Vec2 | null;
  readonly figure: FigureSize;
  readonly flash: number;
  readonly storm?: number;
  readonly wakeAir?: number;
  readonly wind?: Readonly<Vector2> | null;
}

export interface ZoneView {
  readonly zone: ZoneDef;
  readonly group: Group;
  readonly torches: readonly Vector3[];
  readonly flames: readonly FlameSite[];
  readonly lightsVersion: number;
  readonly ready: Promise<void>;
  setGraphics(preset: GraphicsPreset): void;
  withLamps<T>(lamps: number, work: () => T): T;
  update(time: number, dt: number, world: World, focus: ViewFocus): void;
  takeLifeEvents(): LifeEvent[];
  dispose(): void;
}
