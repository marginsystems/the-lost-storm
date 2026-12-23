import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, ShaderLib } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ShoreRoom, VoidShore } from '../../sim/content/story-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { fromShore } from '../../sim/world/shore.ts';
import type { GrassPlace, GrassTuft } from './shore-grass.ts';
import { grassTufts, patchGrass, SHORE_GRASS, tuftGeometry } from './shore-grass.ts';
import { SHORE_NOISE, shoreNoisePixels } from './shore-ground.ts';
import { toShore } from './shore-place.ts';
import { inPool } from './shore-pools.ts';
import { roadCentre } from './shore-props.ts';

const content: Content = loadContent();
const shore: VoidShore = must(content.zones.get('between')?.void?.shore, 'shore');
const room: ShoreRoom = must(shore.room, 'room');
const noise: DataTexture = new DataTexture(shoreNoisePixels(), SHORE_NOISE.size, SHORE_NOISE.size);
const place: GrassPlace = { path: shore.path, room, props: shore.props, defs: content.props, centre: roadCentre(shore.path), wet: (x: number, z: number): boolean => inPool(noise, x, z) };

void test('grass grows beside the road and never on it, in the surf or on the way out', (): void => {
  const path = must(shore.path, 'path');
  const tufts: readonly GrassTuft[] = grassTufts(place, SHORE_GRASS.most);
  assert.ok(tufts.length > SHORE_GRASS.phoneMost && tufts.length <= SHORE_GRASS.most, `${tufts.length} tufts`);
  for (const tuft of tufts) {
    assert.ok(tuft.z >= SHORE_GRASS.from && Math.abs(tuft.x) <= room.half);
    assert.ok(tuft.z > path.length || Math.abs(tuft.x - place.centre(tuft.z)) > path.width / 2 - SHORE_GRASS.verge.near, `on the road at ${tuft.x}, ${tuft.z}`);
    assert.ok(!inPool(noise, tuft.x, tuft.z), `in a pool at ${tuft.x}, ${tuft.z}`);
    assert.ok(Math.hypot(tuft.x - SHORE_GRASS.exitClear.x, tuft.z - SHORE_GRASS.exitClear.z) >= SHORE_GRASS.exitClear.radius);
  }
});

void test('the same shore grows the same grass, and a phone grows less', (): void => {
  assert.deepEqual(grassTufts(place, SHORE_GRASS.most), grassTufts(place, SHORE_GRASS.most));
  assert.equal(grassTufts(place, SHORE_GRASS.phoneMost).length, SHORE_GRASS.phoneMost);
  assert.ok((tuftGeometry(SHORE_GRASS.phoneBlades).getIndex()?.count ?? 0) < (tuftGeometry(SHORE_GRASS.blades).getIndex()?.count ?? 0));
});

void test('a blade is rooted: only its root vertices keep still in the wind', (): void => {
  const geometry = tuftGeometry(SHORE_GRASS.blades);
  const shares = geometry.getAttribute('aShare');
  const positions = geometry.getAttribute('position');
  for (let index: number = 0; index < shares.count; index += 1) assert.equal(shares.getX(index) === 0, positions.getY(index) === 0);
});

void test('the wind finds its places in the three.js material', (): void => {
  const shader = { vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
  patchGrass(shader);
  assert.ok(shader.vertexShader.includes('windLean( tuftAt') && shader.vertexShader.includes('uniform float uWindTime'));
  assert.ok(!shader.vertexShader.includes('#include <project_vertex>'));
  assert.ok(!shader.fragmentShader.includes('#include <normal_fragment_begin>'), 'both faces of a blade take the same light');
});

void test('a place in the world read on the shore is the place the shore gives back', (): void => {
  const facing = { x: Math.sin(0.7), z: Math.cos(0.7) };
  const at = { x: 12, z: -7 };
  const back = toShore({ at, facing }, fromShore({ at, facing, returned: false }, { x: 3, z: 9 }));
  assert.ok(Math.abs(back.x - 3) < 1e-9 && Math.abs(back.z - 9) < 1e-9);
});
