import type { Condition } from './condition-types.ts';
import type { StoryFlags } from './story-types.ts';

export interface ZoneDrift {
  readonly id: string;
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
  readonly period: number;
  readonly open: number;
  readonly offset: number;
  readonly fade: number;
}

export interface ZoneTrigger {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly when: readonly Condition[];
  readonly sets: StoryFlags;
}

export interface ActEnd {
  readonly when: readonly Condition[];
  readonly line: string;
}

export interface RetiredZones {
  readonly zones: readonly string[];
  readonly to: string;
  readonly flags: StoryFlags;
}

export interface LightningCluster {
  readonly chance: number;
  readonly most: number;
  readonly min: number;
  readonly max: number;
}

export interface LightningKinds {
  readonly sheet: number;
  readonly near: number;
  readonly fork: number;
}

export interface ZoneLightning {
  readonly first: number;
  readonly min: number;
  readonly max: number;
  readonly cluster: LightningCluster;
  readonly kinds: LightningKinds;
}

export interface ZoneMistWall {
  readonly from: { readonly x: number; readonly z: number };
  readonly to: { readonly x: number; readonly z: number };
  readonly height: number;
}

export interface ZoneHeroLight {
  readonly strength: number;
  readonly radius: number;
  readonly height: number;
  readonly falloff: number;
  readonly rim: number;
}

export interface ZoneFires {
  readonly gain: number;
  readonly reach: number;
}

export interface ZoneWeather {
  readonly lightning: ZoneLightning | null;
  readonly rain: number;
  readonly wet: number;
  readonly mistWall: ZoneMistWall | null;
  readonly embers: number;
}
