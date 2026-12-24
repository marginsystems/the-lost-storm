import type { WebGLRenderer } from 'three';
import { BufferGeometry, Float32BufferAttribute, Mesh, Uint16BufferAttribute, Uint32BufferAttribute } from 'three';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { FloorArrays, FloorSource } from './floor-arrays.ts';
import { bakeFloorArrays } from './floor-arrays.ts';
import type { FloorLayerLook, FloorLayout, FloorMaterial } from './floor-material.ts';
import { createFloorMaterial } from './floor-material.ts';
import type { ShapedFloor } from './floor-stack.ts';
import { surfaceLayer } from './floor-stack.ts';
import { floorArraySizeNow, floorRoughness, floorSources } from './surfaces.ts';

export const GROUND_INDEX = { narrowLimit: 65535 } as const;

export function compareFringes(content: Content, a: string, b: string): number {
  const difference: number = (content.surfaces.get(a)?.spill ?? 0) - (content.surfaces.get(b)?.spill ?? 0);
  return difference !== 0 ? difference : a < b ? -1 : a > b ? 1 : 0;
}

function floorLayout(content: Content, zone: ZoneDef, floor: ShapedFloor): FloorLayout | null {
  const layers: FloorLayerLook[] = [];
  for (const id of floor.surfaces) {
    const def: SurfaceDef | undefined = content.surfaces.get(id);
    if (def === undefined) return null;
    layers.push({ tint: def.tint, shade: floor.blends.includes(id) ? floor.blendShade : 1, roughness: floorRoughness(def, zone.weather.wet), normalScale: def.normalScale, scale: 1 / def.metres, glow: def.glow, still: def.still === true });
  }
  const layerOf = (id: string): number => surfaceLayer(floor, id) ?? 0;
  const fringeOrder: number[] = floor.fringeOrder.toSorted((a: number, b: number): number => compareFringes(content, floor.fringes[a] ?? '', floor.fringes[b] ?? ''));
  return { layers, fringes: floor.fringes.map(layerOf), blends: floor.blends.map(layerOf), fringeOrder, blendOrder: floor.blendOrder, wet: zone.weather.wet, tiled: zone.terrain === null };
}

function floorGeometry(floor: ShapedFloor): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(floor.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(floor.normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(floor.uvs, 2));
  geometry.setAttribute('floorShade', new Float32BufferAttribute(floor.shades, 1));
  geometry.setAttribute('floorSolid', new Float32BufferAttribute(floor.solid, 1));
  geometry.setAttribute('floorFringeLow', new Float32BufferAttribute(floor.fringeLow, 4));
  geometry.setAttribute('floorFringeHigh', new Float32BufferAttribute(floor.fringeHigh, 4));
  geometry.setAttribute('floorBlendLow', new Float32BufferAttribute(floor.blendLow, 4));
  geometry.setAttribute('floorBlendHigh', new Float32BufferAttribute(floor.blendHigh, 4));
  let widest: number = 0;
  for (const index of floor.indices) widest = Math.max(widest, index);
  geometry.setIndex(widest >= GROUND_INDEX.narrowLimit ? new Uint32BufferAttribute(floor.indices, 1) : new Uint16BufferAttribute(floor.indices, 1));
  return geometry;
}

export interface LayeredFloor {
  readonly mesh: Mesh;
  prepare(renderer: WebGLRenderer): Promise<void>;
  dispose(): void;
}

export function layeredFloor(content: Content, zone: ZoneDef, floor: ShapedFloor): LayeredFloor | null {
  const layout: FloorLayout | null = floorLayout(content, zone, floor);
  if (layout === null) return null;
  const look: FloorMaterial = createFloorMaterial(layout);
  const mesh: Mesh = new Mesh(floorGeometry(floor), look.material);
  mesh.receiveShadow = true;
  mesh.visible = false;
  const state: { arrays: FloorArrays | null; gone: boolean } = { arrays: null, gone: false };
  const settled = (): boolean => state.arrays !== null || state.gone;
  return {
    mesh,
    async prepare(renderer: WebGLRenderer): Promise<void> {
      if (settled()) return;
      const defs: SurfaceDef[] = floor.surfaces.flatMap((id: string): SurfaceDef[] => {
        const def: SurfaceDef | undefined = content.surfaces.get(id);
        return def === undefined ? [] : [def];
      });
      const sources: FloorSource[] = await floorSources(defs);
      if (settled()) return;
      try {
        const baked: FloorArrays = bakeFloorArrays(renderer, sources, floorArraySizeNow());
        state.arrays = baked;
        look.useArrays(baked.colour, baked.detail);
        mesh.visible = true;
      } catch (error: unknown) {
        warnInConsole(`The floor of ${zone.id} could not be drawn into its texture arrays: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    dispose(): void {
      state.gone = true;
      mesh.geometry.dispose();
      look.material.dispose();
      state.arrays?.dispose();
    },
  };
}
