export interface PortalLook {
  readonly edge: number;
  readonly core: number;
  readonly fill: number;
  readonly deep: number;
  readonly storm: number;
  readonly tint: number;
  readonly vein: number;
  readonly arrival: number;
  readonly bolt: boolean;
}

export const PORTAL_LOOKS = {
  plain: { edge: 0x9a86ff, core: 0xf1ecff, fill: 0x5b4bb8, deep: 0x0d0820, storm: 0x3d2f8a, tint: 0xb9b0ff, vein: 0.5, arrival: 0x9b6cff, bolt: false },
  storm: { edge: 0x5fd8ff, core: 0xf2fdff, fill: 0x2a86b4, deep: 0x02101a, storm: 0x1b678c, tint: 0xb4ecff, vein: 2.2, arrival: 0x6fdcff, bolt: true },
} as const satisfies Readonly<Record<string, PortalLook>>;
