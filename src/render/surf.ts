import type { Color } from 'three';
import type { AddTransient } from './effects-transients.ts';
import type { GroundLight, GroundLightLook } from './ground-light.ts';
import { createGroundLight, flare, GROUND_LIGHT, spread } from './ground-light.ts';
import { floorUp } from './terrain-lift.ts';

export const SURF = {
  crestWidth: 0.018,
  crestWobble: 0.05,
  crestGrain: 0.5,
  crestGlow: 0.38,
  swellWidth: 0.034,
  swellWobble: 0.06,
  swellGlow: 0.42,
  swellLag: 0.92,
  troughWidth: 0.07,
  troughWobble: 0.08,
  troughShade: 0.5,
  troughLag: 0.82,
  troughTint: 0.12,
  from: 0.12,
  height: 0.04,
  fullRadius: 7,
  smallest: 0.06,
  thinnest: 0.1,
} as const;

interface Front {
  readonly light: GroundLight;
  readonly lag: number;
  readonly strength: number;
}

export function surfFront(t: number): number {
  return SURF.from + (1 - SURF.from) * spread(t);
}

export function surfStrength(radius: number): number {
  return Math.min(1, Math.max(SURF.smallest, (radius / SURF.fullRadius) ** 2));
}

export function surfWave(add: AddTransient, x: number, z: number, radius: number, foam: Color, water: Color, duration: number): void {
  const front = (color: Color, width: number, wobble: number, lag: number, strength: number, tone: 'light' | 'shade'): Front => {
    const look: GroundLightLook = { fill: 0, band: 1, width: Math.max(SURF.thinnest, radius * width), wobble: radius * wobble, grain: SURF.crestGrain };
    const light: GroundLight = createGroundLight(color, { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, look, tone);
    light.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + SURF.height, z), z);
    return { light, lag, strength };
  };
  const fronts: readonly Front[] = [
    front(water.clone().multiplyScalar(SURF.troughTint), SURF.troughWidth, SURF.troughWobble, SURF.troughLag, SURF.troughShade, 'shade'),
    front(water, SURF.swellWidth, SURF.swellWobble, SURF.swellLag, SURF.swellGlow, 'light'),
    front(foam, SURF.crestWidth, SURF.crestWobble, 1, SURF.crestGlow, 'light'),
  ];
  const force: number = surfStrength(radius);
  for (const { light, lag, strength } of fronts) {
    add(
      light.mesh,
      duration,
      (t: number): void => {
        light.front(surfFront(t) * lag);
        light.pose(strength * force * flare(t), t * duration);
      },
      null,
    );
  }
}
