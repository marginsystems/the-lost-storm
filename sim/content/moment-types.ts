import type { Condition } from './condition-types.ts';
import type { StoryFlags } from './story-types.ts';

export interface MomentProp {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly rotationDegrees: number;
  readonly blocks: boolean;
}

export interface EchoPose {
  readonly clip: string;
  readonly at: number;
}

export interface EchoLook {
  readonly rig: string;
  readonly scale: number;
  readonly gear: readonly string[];
  readonly wear: readonly string[];
}

export interface MomentEcho {
  readonly monster: string;
  readonly x: number;
  readonly z: number;
  readonly facingDegrees: number;
  readonly pose: EchoPose;
  readonly turns: boolean;
  readonly look: EchoLook | null;
}

export interface MomentReward {
  readonly goldMin: number;
  readonly goldMax: number;
  readonly items: number;
  readonly itemChance: number;
  readonly rarity: string | null;
  readonly raisesTo?: number;
}

export interface MomentChest {
  readonly x: number;
  readonly z: number;
  readonly rotationDegrees: number;
  readonly goldMin: number;
  readonly goldMax: number;
}

export interface ChestRules {
  readonly prop: string;
  readonly reach: number;
  readonly open: number;
  readonly linger: number;
}

export interface MomentDef {
  readonly id: string;
  readonly name: string;
  readonly tint: string;
  readonly ground: string;
  readonly light: string;
  readonly bright: boolean;
  readonly radius: number;
  readonly lifetime: number;
  readonly awake: number;
  readonly turnChance: number;
  readonly props: readonly MomentProp[];
  readonly echoes: readonly MomentEcho[];
  readonly reward: MomentReward;
  readonly chest: MomentChest | null;
}

export interface MomentJoining {
  readonly from: number;
  readonly to: number;
  readonly perLevel: number;
  readonly max: number;
}

export interface MomentLibrary {
  readonly faction: string;
  readonly hostileTint: string;
  readonly telegraph: number;
  readonly fade: number;
  readonly cleared: StoryFlags;
  readonly playedShare: number;
  readonly rouse: number;
  readonly comeback: number;
  readonly echoKnockback: number;
  readonly stagger: number;
  readonly joining?: MomentJoining;
  readonly chest: ChestRules;
  readonly defs: ReadonlyMap<string, MomentDef>;
}

export interface StrikeArea {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface StrikeClearance {
  readonly hero: number;
  readonly exits: number;
  readonly between: number;
  readonly safe: number;
  readonly waypoint: number;
  readonly packs: number;
}

export interface StrikeInterval {
  readonly min: number;
  readonly max: number;
}

export interface StrikeBearing {
  readonly x: number;
  readonly z: number;
  readonly spreadDegrees: number;
}

export interface StrikeNear extends StrikeInterval {
  readonly bearing: StrikeBearing | null;
}

export interface WeightedMoment {
  readonly moment: string;
  readonly weight: number;
  readonly when?: readonly Condition[];
}

export interface MomentField {
  readonly combat: boolean;
  readonly areas: readonly StrikeArea[];
  readonly clearance: StrikeClearance;
  readonly interval: StrikeInterval;
  readonly start: number;
  readonly max: number;
  readonly table: readonly WeightedMoment[];
  readonly sure: readonly Condition[];
  readonly first: readonly WeightedMoment[];
  readonly grace: number;
  readonly avoid: readonly StrikeArea[];
  readonly near: StrikeNear | null;
}
