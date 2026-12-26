import type { GateEnding } from './motion.ts';
import type { GateWindowName } from './frame.ts';

export type GatePictureName = 'plate' | 'shares' | 'depth' | 'sky' | 'far' | 'posts' | 'doors' | 'relief' | 'bars' | 'passage';

export type GateUrls = Readonly<Record<GatePictureName, string>>;

export type GateColour = readonly [number, number, number];

export interface GateStart {
  readonly kind: 'start';
  readonly canvas: OffscreenCanvas;
  readonly width: number;
  readonly height: number;
  readonly plate: GateWindowName;
  readonly urls: GateUrls;
}

export type GateOrder =
  | { readonly kind: 'size'; readonly width: number; readonly height: number }
  | { readonly kind: 'attend'; readonly held: boolean }
  | { readonly kind: 'load'; readonly share: number; readonly restored?: boolean }
  | { readonly kind: 'press'; readonly ending: GateEnding; readonly colour: GateColour }
  | { readonly kind: 'part' }
  | { readonly kind: 'thin' }
  | { readonly kind: 'back' }
  | { readonly kind: 'rest' };

export type GateMessage = GateStart | GateOrder;

export type GateBeat = 'drawn' | 'turned' | 'strained' | 'passing' | 'passed' | 'settled' | 'failed';

const BEATS: readonly GateBeat[] = ['drawn', 'turned', 'strained', 'passing', 'passed', 'settled', 'failed'];

export function readBeat(said: unknown): GateBeat | null {
  return BEATS.find((beat: GateBeat): boolean => beat === said) ?? null;
}
