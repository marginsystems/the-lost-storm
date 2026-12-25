import { Group } from 'three';
import type { ZoneDef } from '../sim/content/types.ts';
import type { RaisedView, ZoneView } from '../src/render/zone-view-types.ts';

export function plainZoneView(zone: ZoneDef, disposed: () => void = (): void => undefined): ZoneView {
  return {
    zone,
    group: new Group(),
    torches: [],
    flames: [],
    lightsVersion: 0,
    ready: Promise.resolve(),
    setGraphics: (): void => undefined,
    withLamps: <T>(_lamps: number, work: () => T): T => work(),
    update: (): void => undefined,
    takeLifeEvents: (): [] => [],
    wayLight: (): null => null,
    dispose: disposed,
  };
}

export function plainRaisedView(zone: ZoneDef, log: string[]): RaisedView {
  return {
    zone,
    group: new Group(),
    ready: Promise.resolve(),
    stand: (): ZoneView => plainZoneView(zone),
    drop: (): void => void log.push(`drop ${zone.id}`),
  };
}

export interface Gate {
  readonly promise: Promise<void>;
  readonly open: () => void;
}

export function gate(): Gate {
  const waiting: (() => void)[] = [];
  const promise: Promise<void> = new Promise<void>((resolve: () => void): void => void waiting.push(resolve));
  return { promise, open: (): void => waiting.forEach((resolve: () => void): void => resolve()) };
}
