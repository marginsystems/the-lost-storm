import type { BodyGloss, RigCoat } from './coat-types.ts';
import type { LooseBone } from './loose-bones.ts';
import type { RigGather } from './rig-gather.ts';
import type { RigLean } from './rig-lean.ts';
import type { RigReel } from './rig-reel.ts';
import type { RigTumble } from './rig-tumble.ts';

export interface RigStrikeClip {
  readonly clip: string;
  readonly impactFraction: number;
}

export interface RigPrivateClip extends RigStrikeClip {
  readonly others?: readonly RigStrikeClip[];
}

export interface RigActionClip extends RigStrikeClip {
  readonly whileLoading?: string;
  readonly private: RigPrivateClip | null;
  readonly others?: readonly RigStrikeClip[];
}

export interface RigPrivateClips {
  readonly idle?: string;
  readonly run?: string;
  readonly hit?: readonly string[];
  readonly death?: readonly string[];
  readonly rise?: string;
  readonly actions: Readonly<Record<string, RigPrivateClip>>;
}

export interface SplitCrown {
  readonly at: Triple;
  readonly reach: number;
  readonly cells: number;
}

export interface InnerLight {
  readonly color: string;
  readonly paint: Triple;
  readonly strength: number;
  readonly core: number;
  readonly coreGain: number;
  readonly from: number;
  readonly full: number;
  readonly low: number;
  readonly high: number;
  readonly facets?: number;
  readonly crown?: SplitCrown;
}

export type RigClothColumn = readonly [x: number, z: number];

export interface RigClothPanel {
  readonly bone: string;
  readonly from: Triple;
  readonly to: Triple;
  readonly rows: number;
  readonly columns?: readonly RigClothColumn[];
  readonly garment?: Triple;
}

export interface RigCloth {
  readonly panels: readonly RigClothPanel[];
  readonly hang: Omit<RigChain, 'bones'>;
  readonly colliders: readonly RigCollider[];
}

export interface RigPrivateBody {
  readonly model: string;
  readonly scale?: number;
  readonly yawOffsetDegrees?: number;
  readonly height?: number;
  readonly lift?: number;
  readonly kneels?: boolean;
  readonly innerLight?: InnerLight;
  readonly gloss?: BodyGloss;
  readonly cloth?: RigCloth;
  readonly gaits?: readonly RigGait[];
  readonly clips: RigPrivateClips;
}

export interface RigRestMoment {
  readonly clip: string;
  readonly free: readonly string[];
}

export interface RigRest {
  readonly enter: string;
  readonly loop: string;
  readonly moments: readonly RigRestMoment[];
}

export interface RigStanceClips {
  readonly idle: string;
  readonly rest?: RigRest;
  readonly run?: string;
  readonly actions: Readonly<Record<string, RigActionClip>>;
  readonly actionClipOverrides?: Readonly<Record<string, string>>;
  readonly sockets: Readonly<Record<string, RigSocket>>;
}

export interface RigClips {
  readonly idle: string;
  readonly rest?: RigRest;
  readonly run: string;
  readonly hit: readonly string[];
  readonly death: readonly string[];
  readonly rise: string | null;
  readonly actions: Readonly<Record<string, RigActionClip>>;
  readonly unarmed: RigStanceClips | null;
  readonly stances: Readonly<Record<string, RigStanceClips>>;
}

export interface RigGait {
  readonly clip: string;
  readonly groundSpeed: number;
  readonly stride: number | null;
}

export type Triple = readonly [number, number, number];

export interface RigSocket {
  readonly bone: string;
  readonly position: Triple;
  readonly rotationDegrees: Triple;
  readonly scale: number;
}

export interface RigContact {
  readonly bone: string;
  readonly radius: number;
}

export interface RigChain {
  readonly bones: readonly string[];
  readonly stiffness: number;
  readonly tipStiffness: number;
  readonly damping: number;
  readonly drag: number;
  readonly gravity: number;
  readonly wind: number;
  readonly radius: number;
  readonly maxAngleDegrees: number;
  readonly stillWhenCovered?: boolean;
  readonly hangs?: boolean;
}

export interface RigCollider {
  readonly from: string;
  readonly to: string;
  readonly radius: number;
}

export interface RigDynamics {
  readonly chains: readonly RigChain[];
  readonly colliders: readonly RigCollider[];
  readonly sharesRest?: boolean;
}

export const PICTURE_VIEWS = ['side', 'above'] as const;
export type PictureView = (typeof PICTURE_VIEWS)[number];

export interface AttachmentDef {
  readonly id: string;
  readonly model: string;
  readonly socket: string;
  readonly stance: string | null;
  readonly view: PictureView;
  readonly surfaces: Readonly<Record<string, string>>;
}

export interface RigDef {
  readonly id: string;
  readonly url: string;
  readonly clipFolder: string;
  readonly gestureSet?: { readonly folder: string; readonly clips: readonly string[] };
  readonly frame: string;
  readonly pictureFrame?: string;
  readonly preloadWear?: boolean;
  readonly scale: number;
  readonly yawOffsetDegrees: number;
  readonly height: number;
  readonly rootMotionBone: string | null;
  readonly gaits: readonly RigGait[];
  readonly gather?: RigGather;
  readonly lean?: RigLean;
  readonly clips: RigClips;
  readonly sockets: Readonly<Record<string, RigSocket>>;
  readonly reel?: RigReel;
  readonly hiddenNodes: readonly string[];
  readonly idleRate: number;
  readonly bodyParts: Readonly<Record<string, readonly string[]>>;
  readonly flex?: Readonly<Record<string, readonly string[]>>;
  readonly coat?: RigCoat;
  readonly loose?: readonly LooseBone[];
  readonly tumble?: RigTumble;
  readonly base: readonly string[];
  readonly contacts: readonly RigContact[];
  readonly dynamics: RigDynamics;
  readonly lift: number;
  readonly kneels?: boolean;
  readonly innerLight?: InnerLight;
  readonly gloss?: BodyGloss;
  readonly cloth?: RigCloth;
  readonly skin: string;
  readonly private?: RigPrivateBody;
}
