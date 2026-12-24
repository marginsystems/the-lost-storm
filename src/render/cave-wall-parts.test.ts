import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Sphere } from 'three';
import { BufferGeometry, Mesh, MeshStandardMaterial, ShaderLib, Vector3 } from 'three';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { drained } from '../../sim/work.ts';
import { caveViews } from '../../test/cave-view-support.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { WallLists, WallPart, WallSplit } from './cave-wall-parts.ts';
import { bodyFirst, wallPartMeshes, withShadow } from './cave-wall-parts.ts';
import type { WallBatch } from './cave-walls.ts';
import { CAVE_WALLS, caveWallBatches, patchWallShader, wallGeometry } from './cave-walls.ts';
import { GROUND_ORDER } from './ground.ts';
import { patchPropShader, PROP_SURFACE } from './prop-surface.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

interface WallShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

interface Range {
  readonly start: number;
  readonly count: number;
}

interface LevelWalls {
  readonly id: string;
  readonly body: number;
  readonly foot: number;
  readonly drawn: number;
  readonly draws: number;
}

const LOOK: CaveWallLook = { id: 'cave', surface: 'cave_wall', tall: 5, low: 1, ragged: 1, shade: '#ffffff', gain: 1 };
const LEVELS: readonly LevelWalls[] = [
  { id: 'under_hall', body: 178272, foot: 19808, drawn: 20400, draws: 9.95 },
  { id: 'under_hall_2', body: 193536, foot: 21504, drawn: 27700, draws: 14 },
  { id: 'under_hall_3', body: 209664, foot: 23296, drawn: 26600, draws: 13.1 },
];
const CONTENT: Content = loadContent();
const NOISE: RegExp = /propNoise\(/g;

function levelBatches(id: string): readonly WallBatch[] {
  const zone: ZoneDef = must(CONTENT.zones.get(id), id);
  return drained(caveWallBatches(zone, must(caveWallLook(zone), 'cave walls')));
}

const BATCHES: ReadonlyMap<string, readonly WallBatch[]> = new Map<string, readonly WallBatch[]>(LEVELS.map(({ id }: LevelWalls): [string, readonly WallBatch[]] => [id, levelBatches(id)]));

function batchesOf(id: string): readonly WallBatch[] {
  return must(BATCHES.get(id), id);
}

function walled(part: WallPart): WallShader {
  const shader: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 3, wet: 0.5, ground: CAVE_WALLS.noGround });
  patchZoneLightShader(shader);
  patchWallShader(shader, LOOK, part);
  return shader;
}

function sortedTriangles(indices: readonly number[]): readonly string[] {
  return Array.from({ length: indices.length / 3 }, (_: unknown, at: number): string => indices.slice(at * 3, at * 3 + 3).join(',')).toSorted();
}

function noises(part: WallPart): number {
  const { fragmentShader }: WallShader = walled(part);
  return (fragmentShader.slice(fragmentShader.indexOf('void main() {')).match(NOISE) ?? []).length;
}

void test('every wall triangle of the three levels lands in one part, and nine in ten in the plain body', (): void => {
  for (const { id, body, foot } of LEVELS) {
    let solid: number = 0;
    let broken: number = 0;
    for (const batch of batchesOf(id)) {
      const split: WallSplit = bodyFirst(batch.indices, batch.covers);
      assert.deepEqual(sortedTriangles(split.indices), sortedTriangles(batch.indices));
      solid += split.body / 3;
      broken += (split.indices.length - split.body) / 3;
    }
    assert.deepEqual({ id, body: solid, foot: broken }, { id, body, foot });
  }
});

void test('no point of the body is on the broken edge, and every foot triangle has one that is', (): void => {
  for (const { id } of LEVELS) {
    for (const batch of batchesOf(id)) {
      const split: WallSplit = bodyFirst(batch.indices, batch.covers);
      const cover = (vertex: number): number => must(batch.covers[vertex], 'cover');
      assert.ok(split.indices.slice(0, split.body).every((vertex: number): boolean => cover(vertex) === 1));
      for (let at: number = split.body; at < split.indices.length; at += 3) assert.ok(split.indices.slice(at, at + 3).some((vertex: number): boolean => cover(vertex) < 1));
    }
  }
});

void test('the break the body leaves out would have cut and shaded nothing on solid rock', (): void => {
  const lowestEdge: number = 1 - CAVE_WALLS.breakHigh;
  assert.ok(lowestEdge > 0);
  assert.ok(lowestEdge >= CAVE_WALLS.breakThick);
  assert.match(walled('foot').fragmentShader, /wallEdge/);
  assert.doesNotMatch(walled('body').fragmentShader, /wallEdge|vWallCover/);
  assert.doesNotMatch(walled('body').vertexShader, /wallCover|vWallCover/);
});

void test('the damp skirt both parts leave out never reached the lowest wall', (): void => {
  const lowest: number = Math.min(...LEVELS.flatMap(({ id }: LevelWalls): number[] => batchesOf(id).map((batch: WallBatch): number => batch.positions.reduce((low: number, value: number, at: number): number => (at % 3 === 1 ? Math.min(low, value) : low), Infinity))));
  const above: number = lowest - CAVE_WALLS.noGround;
  assert.ok(above - PROP_SURFACE.skirtNoiseAmp > PROP_SURFACE.skirtHeight);
  assert.ok(above > PROP_SURFACE.contactHeight);
});

void test('the body works out fewer noises for each pixel than the foot, and the foot fewer than before', (): void => {
  const plain: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(plain, { tileMetres: 3, wet: 0.5, ground: CAVE_WALLS.noGround });
  const prop: number = (plain.fragmentShader.slice(plain.fragmentShader.indexOf('void main() {')).match(NOISE) ?? []).length;
  assert.equal(noises('body'), prop - 1);
  assert.equal(noises('foot'), prop + 1);
  assert.match(walled('body').fragmentShader, /\( propUp > 0\.0 \? propNoise\( [^?:]+ \) : 0\.0 \)/);
});

void test('both parts place a shared corner on the same spot, and add no unsafe step', (): void => {
  for (const part of ['body', 'foot'] as const) {
    const { vertexShader, fragmentShader }: WallShader = walled(part);
    assert.equal(vertexShader.split('invariant gl_Position;').length, 2);
    assert.ok(vertexShader.indexOf('invariant gl_Position;') < vertexShader.indexOf('void main() {'));
    assert.equal(fragmentShader.split('float propSkirtNoise = 0.0;').length, 2);
    assert.ok(fragmentShader.indexOf('float propUp =') < fragmentShader.indexOf('propUp > 0.0 ?'));
    const main: string = fragmentShader.slice(fragmentShader.indexOf('void main() {'));
    assert.equal(main.split('{').length, main.split('}').length);
    assert.deepEqual(unsafeGlsl(main.split('\n').filter((line: string): boolean => /prop|wall/i.test(line)).join('\n')), []);
  }
});

function partsOf(batch: WallBatch): { readonly meshes: readonly Mesh[]; readonly split: WallSplit; readonly lists: WallLists; readonly geometry: BufferGeometry } {
  const split: WallSplit = bodyFirst(batch.indices, batch.covers);
  const lists: WallLists = withShadow(split, new Uint32Array(batch.indices.slice(0, 3)));
  const geometry: BufferGeometry = wallGeometry({ ...batch, indices: lists.indices });
  return { lists, meshes: wallPartMeshes(geometry, lists, { body: new MeshStandardMaterial(), foot: new MeshStandardMaterial() }), split, geometry };
}

function runHook(mesh: Mesh, name: 'onBeforeShadow' | 'onAfterShadow'): void {
  const hook: unknown = Reflect.get(mesh, name);
  assert.ok(typeof hook === 'function');
  Reflect.apply(hook, mesh, []);
}

function duringShadow(mesh: Mesh): Range {
  runHook(mesh, 'onBeforeShadow');
  const range: Range = { ...mesh.geometry.drawRange };
  runHook(mesh, 'onAfterShadow');
  return range;
}

function inView(mesh: Mesh): Mesh {
  const { start, count }: Range = mesh.geometry.drawRange;
  const drawn: BufferGeometry = new BufferGeometry();
  drawn.setIndex([...must(mesh.geometry.index, 'index').array].slice(start, start + count));
  drawn.boundingSphere = mesh.geometry.boundingSphere;
  return new Mesh(drawn);
}

void test('a cave draws no more rock than before, in a few more draws', (): void => {
  for (const { id, drawn, draws } of LEVELS) {
    const { screen } = caveViews(must(CONTENT.zones.get(id), id), batchesOf(id).flatMap((batch: WallBatch): readonly Mesh[] => partsOf(batch).meshes.map(inView)));
    assert.ok(screen.triangles > 0 && screen.triangles <= drawn, `${id}: ${screen.triangles} triangles`);
    assert.ok(screen.draws <= draws, `${id}: ${screen.draws} draws`);
  }
});

void test('the shadow is thrown once, by its own list, and the screen gets each part with its own look', (): void => {
  const tile: WallBatch = must(batchesOf('under_hall')[0], 'tile');
  const { meshes, split, geometry, lists } = partsOf(tile);
  const [body, foot]: readonly (Mesh | undefined)[] = meshes;
  const solid: Mesh = must(body, 'body');
  const broken: Mesh = must(foot, 'foot');
  assert.equal(meshes.length, 2);
  assert.deepEqual([solid.castShadow, broken.castShadow, solid.receiveShadow, broken.receiveShadow], [true, false, true, true]);
  assert.deepEqual({ ...geometry.drawRange }, { start: 0, count: split.body });
  assert.deepEqual({ ...broken.geometry.drawRange }, { start: split.body, count: split.indices.length - split.body });
  const thrown: Range = duringShadow(solid);
  assert.deepEqual(thrown, { start: split.indices.length, count: 3 });
  assert.deepEqual(lists.indices.slice(thrown.start), tile.indices.slice(0, 3));
  assert.equal(geometry.drawRange.count, split.body);
});

void test('both parts share one set of points on the graphics card, and the foot knows where it is', (): void => {
  const { meshes, split, geometry } = partsOf(must(batchesOf('under_hall')[0], 'tile'));
  const foot: BufferGeometry = must(meshes[1], 'foot').geometry;
  assert.equal(foot.index, geometry.index);
  for (const [name, attribute] of Object.entries(geometry.attributes)) assert.equal(foot.getAttribute(name), attribute, name);
  const around: Sphere = must(foot.boundingSphere, 'foot sphere');
  const point: Vector3 = new Vector3();
  for (const vertex of split.indices.slice(split.body)) assert.ok(point.fromBufferAttribute(geometry.getAttribute('position'), vertex).distanceTo(around.center) <= around.radius + 1e-3);
  assert.ok(around.radius <= must(geometry.boundingSphere, 'wall sphere').radius);
});

void test('the body is drawn before the floor, so the floor behind it is never coloured', (): void => {
  const { meshes } = partsOf(must(batchesOf('under_hall')[0], 'tile'));
  const floor: number = GROUND_ORDER.solid;
  assert.ok(must(meshes[0], 'body').renderOrder < floor);
  assert.equal(must(meshes[1], 'foot').renderOrder, floor);
});

void test('a wall with no broken edge is one mesh', (): void => {
  const batch: WallBatch = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], colors: [1, 1, 1, 1, 1, 1, 1, 1, 1], feet: [0, 0, 1, 0, 0, 0], rises: [0, 0, 1], covers: [1, 1, 1], indices: [0, 1, 2] };
  assert.equal(partsOf(batch).meshes.length, 1);
});
