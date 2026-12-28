import { Color, Vector4 } from 'three';
import type { IUniform } from 'three';
import artwork from '../../data/causeways.json' with { type: 'json' };
import { CAUSEWAY_LIMIT, readCauseways } from '../../sim/content/causeways.ts';
import type { Causeway, PavingLane, SunShaft } from '../../sim/content/causeways.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { liftAt } from './terrain-lift.ts';

export const CAUSEWAYS: ReadonlyMap<string, Causeway> = readCauseways(artwork);
export const DRAPE_SURFACE = 'linen_worn';

export const SHAFT = {
  leanX: -0.52,
  leanZ: 0.32,
  rate: 0.73,
  depth: 0.21,
} as const;

interface CourseUniforms {
  readonly uRoadCount: IUniform<number>;
  readonly uRoadSpan: IUniform<Vector4[]>;
  readonly uRoadDress: IUniform<Vector4[]>;
  readonly uRoadMetal: IUniform<Color>;
}

interface ShaftUniforms {
  readonly uShaft: IUniform<Color>;
  readonly uRelief: IUniform<number>;
  readonly uShaftCount: IUniform<number>;
  readonly uShaftPool: IUniform<Vector4[]>;
}

export const COURSE_UNIFORMS: CourseUniforms = {
  uRoadCount: { value: 0 },
  uRoadSpan: { value: Array.from({ length: CAUSEWAY_LIMIT.lanes }, (): Vector4 => new Vector4()) },
  uRoadDress: { value: Array.from({ length: CAUSEWAY_LIMIT.lanes }, (): Vector4 => new Vector4()) },
  uRoadMetal: { value: new Color() },
};

export const SHAFT_UNIFORMS: ShaftUniforms = {
  uShaft: { value: new Color() },
  uRelief: { value: 0 },
  uShaftCount: { value: 0 },
  uShaftPool: { value: Array.from({ length: CAUSEWAY_LIMIT.shafts }, (): Vector4 => new Vector4()) },
};

export function shaftPower(site: SunShaft, time: number): number {
  return (site.intensity ?? 1) * site.gain * (1 - SHAFT.depth * (1 + Math.sin(time * SHAFT.rate + site.x)));
}

let active: Causeway | undefined;

export function showCauseway(zone: ZoneDef | undefined): void {
  const style: Causeway | undefined = zone === undefined ? undefined : CAUSEWAYS.get(zone.id);
  active = style;
  COURSE_UNIFORMS.uRoadCount.value = style?.lanes.length ?? 0;
  SHAFT_UNIFORMS.uShaftCount.value = style?.shafts.length ?? 0;
  if (style === undefined || zone === undefined) return;
  COURSE_UNIFORMS.uRoadMetal.value.set(style.brass);
  style.lanes.forEach((road: PavingLane, index: number): void => {
    const x: number = road.endX - road.x;
    const z: number = road.endZ - road.z;
    const length: number = Math.hypot(x, z);
    COURSE_UNIFORMS.uRoadSpan.value[index]?.set(road.x, road.z, x / length, z / length);
    COURSE_UNIFORMS.uRoadDress.value[index]?.set(length, road.width / 2, road.bend, Math.PI / length);
  });
  style.shafts.forEach((site: SunShaft, index: number): void => {
    const floor: number = zone.floorHeight + liftAt(zone, site.x, site.z);
    SHAFT_UNIFORMS.uShaftPool.value[index]?.set(site.x - floor * SHAFT.leanX, site.z - floor * SHAFT.leanZ, 1 / (site.radius * site.radius), shaftPower(site, 0));
  });
}

export function tickShafts(style: Causeway, time: number): void {
  if (style !== active) return;
  style.shafts.forEach((site: SunShaft, index: number): void => {
    SHAFT_UNIFORMS.uShaftPool.value[index]?.setW(shaftPower(site, time));
  });
}
