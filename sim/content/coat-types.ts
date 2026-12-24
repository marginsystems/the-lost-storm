export const COAT_KINDS = ['fur', 'shell', 'fungus', 'bone'] as const;
export type CoatKind = (typeof COAT_KINDS)[number];

export interface CoatEyes {
  readonly color: string;
  readonly part: string | null;
  readonly at: readonly [number, number, number] | null;
  readonly size: number;
}

export interface RigCoat {
  readonly kind: CoatKind;
  readonly dull: number;
  readonly pale: string;
  readonly depth: number;
  readonly marks: number;
  readonly rim: number;
  readonly bare: readonly string[];
  readonly eyes: CoatEyes;
}

export interface BodyGloss {
  readonly cloth: number;
  readonly skin: number;
  readonly raw: number;
  readonly gilt: number;
}
