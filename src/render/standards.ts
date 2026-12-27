import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4 } from 'three';
import type { MeshStandardMaterial, Vector2 } from 'three';
import { CAUSEWAY_LIMIT, type Drape } from '../../sim/content/causeways.ts';
import type { Content, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { CAUSEWAYS, DRAPE_SURFACE } from './causeway.ts';
import { createFadeSet, type FadeSet, PROP_FADE, withFade } from './prop-fade.ts';
import { surfaceMaterial } from './surfaces.ts';
import { liftAt } from './terrain-lift.ts';
import { patchZoneBounceMaterial } from './zone-bounce.ts';
import { patchZoneLightMaterial } from './zone-light-bake.ts';
import { placeHash } from './zone-placements.ts';

const LOOM = {
  widths: [0.12, 0.048, 0.078, 0.19, 0.048, 0.12],
  centres: [0.136, 0.244, 0.31, 0.5, 0.703, 0.85],
  columns: 10,
  rows: 8,
  ropeColumns: 40,
  rope: 0.037,
  twine: '#835735',
  gold: '#dab37b',
  fold: 0.046,
  step: 1 / 30,
  travel: 0.22,
  wind: 0.03,
  speed: 3.6,
  lift: 0.32,
} as const;

export interface Standards {
  readonly group: Group;
  update(time: number, wind: Readonly<Vector2>, density: number): void;
  dispose(): void;
}

export interface Linen {
  readonly geometry: BufferGeometry;
  update(time: number, wind: Readonly<Vector2>, density: number): void;
}

interface Loose {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly phase: number;
  readonly weight: number;
}

interface Panel {
  readonly mesh: InstancedMesh;
  readonly linen: Linen;
  seen: boolean;
}

export function weave(zone: ZoneDef, span: Drape): Linen {
  const loose: Loose[] = [];
  const vertices: number[] = [];
  const uv: number[] = [];
  const tint: number[] = [];
  const indices: number[] = [];
  const dx: number = span.endX - span.x;
  const dz: number = span.endZ - span.z;
  const length: number = Math.hypot(dx, dz);
  const nx: number = -dz / length;
  const nz: number = dx / length;
  const start: number = zone.floorHeight + span.height + liftAt(zone, span.x, span.z);
  const rise: number = liftAt(zone, span.endX, span.endZ) - liftAt(zone, span.x, span.z);
  const cord: Color = new Color(LOOM.twine);
  const cloth: Color = new Color(span.colour);
  const trim: Color = new Color(LOOM.gold);
  const strip = (centre: number, width: number, cordOnly: boolean): void => {
    const columns: number = cordOnly ? LOOM.ropeColumns : LOOM.columns;
    const rows: number = cordOnly ? 1 : LOOM.rows;
    const drop: number = span.fall * (centre === 0.5 ? 1 : 0.5 + placeHash(span.x, centre, 7) * 0.45);
    for (let col: number = 0; col <= columns; ++col) {
      const side: number = 2 * col / columns - 1;
      const along: number = centre + side * width / 2;
      const distance: number = along * length;
      const top: number = start + rise * along - CAUSEWAY_LIMIT.sag * 4 * along * (1 - along);
      const torn: number = placeHash(distance, span.x, 77);
      const depth: number = cordOnly ? LOOM.rope : drop * (1 - Math.abs(side) * 0.22 - torn ** 5 * 0.39);
      for (let row: number = 0; row <= rows; ++row) {
        const index: number = vertices.length / 3;
        const hang: number = row / rows;
        const fold: number = cordOnly ? 0 : LOOM.fold * hang * Math.sin(distance * 16.5 + hang * 2.5);
        const x: number = span.x + dx * along + nx * fold;
        const y: number = top - depth * hang;
        const z: number = span.z + dz * along + nz * fold;
        const gilt: boolean = row === rows - 1 || col === 0 || col === columns || (centre === 0.5 && row === 5 - Math.abs(col - columns / 2));
        const dye: Color = cordOnly ? cord : gilt ? trim : cloth;
        vertices.push(x, y, z);
        tint.push(dye.r, dye.g, dye.b);
        uv.push(distance, depth * hang);
        if (!cordOnly && hang > 0) loose.push({ index, x, y, z, phase: distance * 3.9 + hang * 1.8, weight: hang * hang * drop / span.fall });
        if (row === 0 || col === 0) continue;
        const prev: number = index - rows - 1;
        indices.push(prev - 1, index - 1, prev, index - 1, index, prev);
      }
    }
  };
  strip(0.5, 1, true);
  LOOM.centres.forEach((centre: number, i: number): void => strip(centre, LOOM.widths[i] ?? 0, false));
  const geometry: BufferGeometry = new BufferGeometry();
  const position: BufferAttribute = new BufferAttribute(Float32Array.from(vertices), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(Float32Array.from(tint), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.boundingBox?.expandByScalar(LOOM.travel);
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere !== null) geometry.boundingSphere.radius += LOOM.travel;
  return {
    geometry,
    update(time: number, wind: Readonly<Vector2>, density: number): void {
      const breeze: number = (nx * wind.x + nz * wind.y) * LOOM.wind;
      const gust: number = Math.min(LOOM.travel, Math.max(-LOOM.travel, breeze)) * density;
      for (const vertex of loose) {
        const offset: number = vertex.weight * gust * (0.55 + 0.45 * Math.sin(time * LOOM.speed - vertex.phase));
        position.setXYZ(vertex.index, vertex.x + offset * nx, vertex.y + Math.abs(offset) * LOOM.lift, vertex.z + offset * nz);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

export function createStandards(content: Content, zone: ZoneDef, fades: FadeSet[]): Standards | null {
  const drapes: readonly Drape[] | undefined = CAUSEWAYS.get(zone.id)?.drapes;
  if (drapes === undefined || drapes.length === 0) return null;
  const def = content.surfaces.get(DRAPE_SURFACE);
  if (def === undefined) return null;
  const material: MeshStandardMaterial = surfaceMaterial(def, 'solid').clone();
  material.vertexColors = true;
  material.roughnessMap = material.aoMap;
  material.side = DoubleSide;
  withFade(patchZoneLightMaterial(patchZoneBounceMaterial(material)));
  const group: Group = new Group();
  const panels: Panel[] = [];
  const tied = (x: number, z: number): boolean => zone.props.some((prop: ZoneProp): boolean => prop.x === x && prop.z === z && prop.when.length === 0);
  const identity: Matrix4 = new Matrix4();
  for (const span of drapes) {
    if (!tied(span.x, span.z) || !tied(span.endX, span.endZ)) continue;
    const linen: Linen = weave(zone, span);
    const geometry: BufferGeometry = linen.geometry;
    const set: FadeSet = createFadeSet([identity], [{ geometry, matrix: identity }]);
    geometry.setAttribute(PROP_FADE.attribute, set.fade);
    fades.push(set);
    const mesh: InstancedMesh = new InstancedMesh(geometry, material, 1);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const panel: Panel = { linen, mesh, seen: true };
    mesh.onAfterRender = (): void => {
      panel.seen = true;
    };
    panels.push(panel);
  }
  let next: number = -Infinity;
  let still: boolean = true;
  return {
    group,
    update(time: number, wind: Readonly<Vector2>, density: number): void {
      const calm: boolean = density <= 0 || (wind.x === 0 && wind.y === 0);
      if (calm ? still : time < next) return;
      next = time + LOOM.step;
      still = calm;
      for (const panel of panels) {
        if (!panel.seen && !calm) continue;
        panel.linen.update(time, wind, density);
        panel.seen = false;
      }
    },
    dispose(): void {
      for (const { mesh } of panels) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
    },
  };
}
