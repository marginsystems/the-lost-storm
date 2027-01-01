import { Color, DoubleSide, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import type { BufferGeometry, WebGLProgramParametersWithUniforms } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { floorCells, tileAtCell } from '../../sim/nav/layout.ts';
import { packLamps } from '../three-kit/packed-lamps.ts';
import { contactShadows, CONTACT_SHADOW } from './contact-shadow.ts';
import { propCell } from './prop-cells.ts';
import { vergeBlades } from './verge-blades.ts';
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

const COVER = { limit: 720, mobile: 180, turn: 2 * Math.PI } as const;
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
  cool: 0x8fa3a0,
  warm: 0xe6d3ac,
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
    packLamps(shader);
    shader.vertexShader = 'uniform float vergeTime;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
      float wave = dot(instanceMatrix[3].xz, vec2(${WIND.x}, ${WIND.z})) - vergeTime * ${WIND.speed};
      mvPosition.xz += vec2(${WIND.leanX}, ${WIND.leanZ}) * length(instanceMatrix[1].xyz) * pow(max(position.y, 0.0), 2.0) * (sin(wave) + ${WIND.ripple} * sin(wave * ${WIND.frequency}));
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  };
  const geometry: BufferGeometry = vergeBlades();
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
  const roots: InstancedMesh | null = mobile ? null : contactShadows(plants.length);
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
