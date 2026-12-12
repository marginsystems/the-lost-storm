import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { floorCells, tileAtCell } from '../../sim/nav/layout.ts';
import { contactShadow, CONTACT_SHADOW } from './contact-shadow.ts';
import { propCell } from './prop-cells.ts';
import { edgeNoise } from './zone-edge.ts';
import { liftAt } from './terrain-lift.ts';

interface Clump {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly rank: number;
}

interface Patch {
  readonly mesh: InstancedMesh;
  readonly roots: InstancedMesh | null;
  readonly capacity: number;
}

interface Verges {
  readonly patches: readonly Patch[];
  setDensity(value: number): void;
  update(time: number): void;
  dispose(): void;
}

const MARGINS: ReadonlySet<string> = new Set(['lichen_stone', 'silt']);
const STONE: ReadonlySet<string> = new Set(['cobble', 'pale_flagstone', 'worn_path', 'dirt', 'ruined_road', 'crag_ground', 'cave_pebbles']);

const COVER = { limit: 720, mobile: 180, leaves: 17, lowLeaves: 9, turn: 2 * Math.PI } as const;
const BLADE = {
  root: 0x18221c,
  angle: 2.39996,
  seedSpacing: 8,
  lowReach: 0.35,
  lowSpread: 0.38,
  seedReach: 0.16,
  reach: 0.19,
  spread: 0.32,
  lowHeight: 0.07,
  lowLift: 0.12,
  seedHeight: 0.57,
  seedLift: 0.18,
  height: 0.58,
  droop: 0.66,
  lift: 0.12,
  moss: 0x263e32,
  copper: 0x876136,
  sage: 0x45624c,
  straw: 0xafad5a,
  lowWidth: 0.083,
  seedStem: 0.012,
  width: 0.034,
  flare: 0.032,
  base: 0.06,
  sink: 0.03,
  fold: 0.54,
  ridge: 1.28,
  highlight: 1.35,
  farFold: 0.56,
  tipHeight: 0.043,
  tipCurl: 0.35,
  rootReach: 0.18,
  depth: 0.075,
  bend: 0.5,
  arch: 0.74,
  tipLight: 1.7,
  gold: 0xecc37b,
  seedBase: 0.8,
  seedDrop: 0.07,
  seedWidth: 0.033,
  seedLean: 0.04,
  seedTip: 0.065,
  cream: 0xffefbe,
} as const;
const PATCH = {
  step: 0.18,
  margin: 0.55,
  centre: 1.13,
  taper: 0.105,
  siltScale: 0.72,
  scale: 0.94,
  scaleRange: 0.43,
  jitter: 0.78,
  chance: 0.94,
  count: 6,
  satelliteChance: 0.78,
  satelliteScale: 0.68,
  satelliteCount: 5,
  anchors: 3,
  radius: 0.63,
  anchorScale: 0.76,
  anchorCount: 4,
  shadowsAbove: 0.5,
  height: 0.63,
  heightRange: 0.58,
  length: 0.6,
  lengthRange: 0.55,
  cool: 0x85a49a,
  warm: 0xffe7aa,
  shadowScale: 0.85,
  windMargin: 0.4,
} as const;
const WIND = {
  x: 0.78,
  z: 0.35,
  speed: 1.65,
  leanX: 0.17,
  leanZ: 0.08,
  ripple: 0.4,
  frequency: 2.3,
} as const;

function shoots(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const root = new Color(BLADE.root);
  for (let i = 0; i < COVER.leaves + COVER.lowLeaves; i += 1) {
    const angle: number = i * BLADE.angle;
    const dx: number = Math.cos(angle);
    const dz: number = Math.sin(angle);
    const low: boolean = i >= COVER.leaves;
    const seed: boolean = !low && i % BLADE.seedSpacing === 0;
    const reach: number = low ? BLADE.lowReach + edgeNoise(i, 7, 3) * BLADE.lowSpread : seed ? BLADE.seedReach : BLADE.reach + edgeNoise(i, 2, 7) * BLADE.spread;
    const height: number = low ? BLADE.lowHeight + BLADE.lowLift * edgeNoise(i, 5, 9) : seed ? BLADE.seedHeight + BLADE.seedLift * edgeNoise(i, 3, 1) : BLADE.height - reach * BLADE.droop + edgeNoise(i, 7, 4) * BLADE.lift;
    const tint = low ? new Color(BLADE.moss).lerp(new Color(BLADE.copper), edgeNoise(i, 4, 8) ** 3) : new Color(BLADE.sage).lerp(new Color(BLADE.straw), edgeNoise(i, 1, 5));
    const point = (radius: number, y: number, width: number, color: Color): void => {
      positions.push(dx * radius - dz * width, y, dz * radius + dx * width);
      colors.push(color.r, color.g, color.b);
    };
    const k: number = positions.length / 3;
    const width: number = low ? BLADE.lowWidth : seed ? BLADE.seedStem : BLADE.width + edgeNoise(i, 5, 3) * BLADE.flare;
    if (low) {
      point(BLADE.base, -BLADE.sink, 0, root);
      point(reach * BLADE.fold, height, -width, tint);
      point(reach * BLADE.fold, height * BLADE.ridge, 0, tint.clone().multiplyScalar(BLADE.highlight));
      point(reach * BLADE.farFold, height, width, tint);
      point(reach, BLADE.tipHeight, width * BLADE.tipCurl, tint.clone().multiplyScalar(BLADE.highlight));
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 1, k + 4, k + 2, k + 2, k + 4, k + 3);
      continue;
    }
    point(reach * BLADE.rootReach, -BLADE.depth, -width, root);
    point(reach * BLADE.rootReach, -BLADE.depth, width, root);
    point(reach * BLADE.bend, height * BLADE.arch, -width, tint);
    point(reach * BLADE.bend, height * BLADE.arch, width, tint);
    point(reach, height, 0, tint.clone().multiplyScalar(BLADE.tipLight));
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
    if (seed) {
      const gold = new Color(BLADE.gold);
      point(reach * BLADE.seedBase, height - BLADE.seedDrop, -BLADE.seedWidth, gold);
      point(reach * BLADE.seedBase, height - BLADE.seedDrop, BLADE.seedWidth, gold);
      point(reach + BLADE.seedLean, height + BLADE.seedTip, 0, new Color(BLADE.cream));
      indices.push(k + 2, k + 5, k + 6, k + 5, k + 7, k + 6);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function clusters(zone: ZoneDef): Clump[] {
  if (!Object.values(zone.floors).some((id: string): boolean => MARGINS.has(id))) return [];
  const result: Clump[] = [];
  const places = [...zone.exits, ...zone.checkpoints, ...(zone.waypoint === null ? [] : [zone.waypoint])];
  const patch = (cx: number, cz: number, scale: number, count: number): void => {
    for (let n = 0; n < count; n += 1) {
      const a: number = COVER.turn * edgeNoise(cx, cz, n + 5);
      const r: number = scale * PATCH.step * n;
      const x: number = cx + Math.cos(a) * r;
      const z: number = cz + Math.sin(a) * r;
      const tile: string = tileAtCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
      const surface: string = zone.floors[tile] ?? '';
      if (!MARGINS.has(surface) && !STONE.has(surface)) continue;
      if (places.some((p): boolean => Math.hypot(x - p.x, z - p.z) < p.radius + PATCH.margin)) continue;
      result.push({ x, z, size: scale * (PATCH.centre - n * PATCH.taper), rank: edgeNoise(x, z, 46) });
    }
  };
  for (const cell of floorCells(zone)) {
    const id: string | undefined = zone.floors[cell.tile];
    if (id === undefined || !MARGINS.has(id)) continue;
    const scale: number = id === 'silt' ? PATCH.siltScale : PATCH.scale + PATCH.scaleRange * edgeNoise(cell.x, cell.z, 21);
    const offset = (salt: number): number => (edgeNoise(cell.x, cell.z, salt) - 0.5) * zone.cellSize * PATCH.jitter;
    if (edgeNoise(cell.x, cell.z, 11) < PATCH.chance) patch(cell.x + offset(1), cell.z + offset(2), scale, PATCH.count);
    if (edgeNoise(cell.z, cell.x, 17) < PATCH.satelliteChance) patch(cell.x + offset(3), cell.z + offset(4), scale * PATCH.satelliteScale, PATCH.satelliteCount);
  }
  if (result.length === 0) return [];
  for (const p of zone.props) {
    if (p.prop !== 'dry_cairn' && p.prop !== 'wick_lantern_lit') continue;
    for (let i = 0; i < PATCH.anchors; i += 1) {
      const a: number = (i / PATCH.anchors + edgeNoise(p.x, p.z, 8)) * COVER.turn;
      patch(p.x + Math.cos(a) * PATCH.radius, p.z + Math.sin(a) * PATCH.radius, PATCH.anchorScale, PATCH.anchorCount);
    }
  }
  return result.toSorted((a: Clump, b: Clump): number => a.rank - b.rank);
}

export function createVerges(zone: ZoneDef, mobile: boolean): Verges | null {
  const plants: Clump[] = clusters(zone).slice(0, mobile ? COVER.mobile : COVER.limit);
  if (plants.length === 0) return null;
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const clock = { value: 0 };
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    shader.uniforms['vergeTime'] = clock;
    shader.vertexShader = 'uniform float vergeTime;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
      float wave = dot(instanceMatrix[3].xz, vec2(${WIND.x}, ${WIND.z})) - vergeTime * ${WIND.speed};
      mvPosition.xz += vec2(${WIND.leanX}, ${WIND.leanZ}) * length(instanceMatrix[1].xyz) * pow(max(position.y, 0.0), 2.0) * (sin(wave) + ${WIND.ripple} * sin(wave * ${WIND.frequency}));
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  const geometry: BufferGeometry = shoots();
  const cells = new Map<string, Clump[]>();
  for (const plant of plants) {
    const key: string = propCell(plant.x, plant.z);
    const cell: Clump[] = cells.get(key) ?? [];
    cell.push(plant);
    cells.set(key, cell);
  }
  const patches: Patch[] = Array.from(cells.values(), (cell: Clump[]): Patch => buildPatch(zone, cell, geometry, material, mobile));
  return {
    patches,
    setDensity(value: number): void {
      const fraction: number = Math.min(1, Math.max(0, value));
      for (const { mesh, roots, capacity } of patches) {
        mesh.count = Math.round(capacity * fraction);
        if (roots !== null) {
          roots.count = mesh.count;
          roots.visible = fraction > PATCH.shadowsAbove;
        }
      }
    },
    update(time: number): void {
      clock.value = time;
    },
    dispose(): void {
      for (const patch of patches) {
        patch.roots?.dispose();
        patch.mesh.dispose();
      }
      geometry.dispose();
      material.dispose();
    },
  };
}

function buildPatch(zone: ZoneDef, plants: readonly Clump[], geometry: BufferGeometry, material: MeshLambertMaterial, mobile: boolean): Patch {
  const mesh = new InstancedMesh(geometry, material, plants.length);
  const shadow = mobile ? null : contactShadow();
  const roots = shadow === null ? null : new InstancedMesh(shadow.geometry, shadow.material, plants.length);
  if (roots !== null) roots.renderOrder = 1;
  const transform = new Object3D();
  plants.forEach(({ x, z, size }: Clump, index: number): void => {
    transform.position.set(x, zone.floorHeight + liftAt(zone, x, z), z);
    transform.rotation.y = COVER.turn * edgeNoise(x, z, 4);
    transform.scale.set(size, size * (PATCH.height + PATCH.heightRange * edgeNoise(x, z, 7)), size * (PATCH.length + PATCH.lengthRange * edgeNoise(x, z, 14)));
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, new Color(PATCH.cool).lerp(new Color(PATCH.warm), edgeNoise(x, z, 2)));
    if (roots !== null) {
      transform.position.y += CONTACT_SHADOW.lift;
      transform.scale.setScalar(size * PATCH.shadowScale);
      transform.updateMatrix();
      roots.setMatrixAt(index, transform.matrix);
    }
  });
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere !== null) mesh.boundingSphere.radius += PATCH.windMargin;
  roots?.computeBoundingSphere();
  return { mesh, roots, capacity: plants.length };
}
