export const STORM_SKY = {
  url: new URL('./scene/sky.webp', import.meta.url).href,
  pitch: 11.14275024,
  centre: 0.5126994556,
  width: 4096,
  height: 2048,
  drift: 0.006,
} as const;

export interface SkyCrop {
  readonly width: number;
  readonly height: number;
}

export const GATE_SKY_CROP: SkyCrop = { width: 1280, height: 1536 };
