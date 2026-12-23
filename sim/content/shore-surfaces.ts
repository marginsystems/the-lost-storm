import type { ShoreGroundDef, VoidShore } from './story-types.ts';

export function shoreGroundSurfaces(shore: VoidShore | null | undefined): readonly string[] {
  const ground: ShoreGroundDef | null = shore?.ground ?? null;
  return ground === null ? [] : [ground.sand, ground.pebbles, ground.shelf];
}
