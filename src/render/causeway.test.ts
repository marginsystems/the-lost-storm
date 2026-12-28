import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { CAUSEWAY_LIMIT, readCauseways, type SunShaft } from '../../sim/content/causeways.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { must } from '../../test/support.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { groundBatches } from './ground.ts';
import { glowingGround, patchPaving } from './surface-glow.ts';
import { COURSE_FINISH, MOVING_SHAFT_LIGHT, SHAFT_HEAD, SHAFT_LIGHT, shadowShafts } from './causeway-shader.ts';
import { CAUSEWAYS, COURSE_UNIFORMS, SHAFT_UNIFORMS, shaftPower } from './causeway.ts';
import { FACE_LIGHT } from './face-light.ts';
import { HERO_GLINT } from './hero-glint.ts';
import { requestLandscape, patchLandscape } from './landscape.ts';
import { patchPropShader, type ShaderSource } from './prop-surface.ts';
import { createSunBreak } from './sun-break.ts';
import { patchGroundShader } from './wet-ground.ts';
import { patchZoneLightShader, withZoneLightSuspended } from './zone-light-bake.ts';

const content = loadContent();

function physical(): ShaderSource {
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
}

void test('authored approaches guide the player along connected floor to each landmark', (): void => {
  assert.ok(CAUSEWAYS.size >= 3);
  for (const road of CAUSEWAYS.values()) {
    const zone = must(content.zones.get(road.id), road.id);
    const floor = (x: number, z: number): void => assert.ok(isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize)), `${road.id} off floor at ${x},${z}`);
    for (const shaft of road.shafts) floor(shaft.x, shaft.z);
    for (const lane of road.lanes) {
      const x: number = lane.endX - lane.x;
      const z: number = lane.endZ - lane.z;
      const length: number = Math.hypot(x, z);
      for (let i: number = 0; i <= 100; ++i) {
        const t: number = i / 100;
        const bend: number = lane.bend * Math.sin(Math.PI * t) / length;
        floor(lane.x + x * t - z * bend, lane.z + z * t + x * bend);
      }
    }
  }
});

void test('bad spans and uniform overflow are rejected before a map can render', (): void => {
  const road = must(CAUSEWAYS.get('hall_of_time'), 'hall');
  const span = must(road.lanes[0], 'road');
  const drape = must(road.drapes[0], 'drape');
  assert.throws((): void => void readCauseways([{ ...road, lanes: [{ ...span, endX: span.x, endZ: span.z }] }]), /span/);
  assert.throws((): void => void readCauseways([{ ...road, lanes: [{ ...span, width: 0.77 }] }]), /inlays/);
  assert.throws((): void => void readCauseways([{ ...road, drapes: [{ ...drape, height: drape.fall + CAUSEWAY_LIMIT.minClearance }] }]), /cloth/);
  assert.throws((): void => void readCauseways([{ ...road, shafts: Array.from({ length: CAUSEWAY_LIMIT.shafts + 1 }, (): SunShaft | undefined => road.shafts[0]) }]), /too many/);
});

void test('light and local bounce follow the moving cloud without relighting a later zone', (): void => {
  const hall = must(content.zones.get('hall_of_time'), 'hall');
  const road = must(CAUSEWAYS.get(hall.id), 'road');
  const site = must(road.shafts[0], 'opening');
  const sun = must(createSunBreak(hall), 'shafts');
  const first = requestLandscape(hall, false)();
  withZoneLightSuspended((): void => assert.equal(SHAFT_UNIFORMS.uShaftCount.value, 0));
  assert.equal(SHAFT_UNIFORMS.uShaftCount.value, road.shafts.length);
  const pool = must(SHAFT_UNIFORMS.uShaftPool.value[0], 'pool');
  assert.equal(COURSE_UNIFORMS.uRoadCount.value, road.lanes.length);
  assert.equal(pool.w, shaftPower(site, 0));
  sun.update(3, 0);
  assert.equal(pool.w, shaftPower(site, 3));
  assert.notEqual(pool.w, shaftPower(site, 0));
  const dust = must(sun.group.children[1], 'motes');
  assert.equal(dust.visible, false);
  sun.update(4, 1);
  assert.equal(dust.visible, true);
  const next = requestLandscape(must(content.zones.get('hideout'), 'camp'), true)();
  const campPower: number = pool.w;
  first();
  sun.update(30, 1);
  assert.equal(pool.w, campPower);
  assert.ok(SHAFT_UNIFORMS.uShaftCount.value > 0);
  next();
  assert.equal(COURSE_UNIFORMS.uRoadCount.value, 0);
  assert.equal(SHAFT_UNIFORMS.uShaftCount.value, 0);
  assert.equal(createSunBreak(must(content.zones.get('between'), 'shore')), null);
  sun.dispose();
});

void test('a break in the clouds can light the floor without washing out the air', (): void => {
  const road = must(CAUSEWAYS.get('keepers_gate'), 'gate');
  const plain: SunShaft = { x: 2, z: 3, radius: 4, gain: 0.8 };
  const read = (site: SunShaft): SunShaft => {
    const map = readCauseways([{ ...road, shafts: [site] }]);
    return must(must(map.get(road.id), 'gate').shafts[0], 'shaft');
  };
  const beam = read({ ...plain, intensity: 3, mist: 0 });
  assert.equal(beam.mist, 0);
  assert.equal(read(plain).mist, 1);
  assert.equal(shaftPower(read(plain), 2), shaftPower(plain, 2));
  assert.ok(Math.abs(shaftPower(beam, 2) - 3 * shaftPower(plain, 2)) < 1e-6);
  assert.equal(shaftPower({ ...beam, gain: 0 }, 2), 0);
  assert.equal(read({ ...plain, intensity: CAUSEWAY_LIMIT.maxIntensity }).intensity, CAUSEWAY_LIMIT.maxIntensity);
  for (const intensity of [-1, 0, CAUSEWAY_LIMIT.maxIntensity + 0.01, 50]) {
    assert.throws((): SunShaft => read({ ...plain, intensity }), /intensity/);
  }
  assert.throws((): SunShaft => read({ ...plain, mist: 1.1 }), /mist/);
});

void test('the shaft shadow only reuses the sun sample in a full directional loop', (): void => {
  const bare: string = ShaderLib.standard.fragmentShader;
  assert.equal(shadowShafts(bare), bare);
  const partial: string = SHAFT_HEAD + FACE_LIGHT.read + '#pragma unroll_loop_end' + HERO_GLINT.lit;
  assert.equal(shadowShafts(partial), partial);
});

void test('sun shafts light both surfaces while brass seams stay on paving', (): void => {
  const floor = physical();
  patchGroundShader(floor, 0.5);
  patchLandscape(floor, false);
  const prop = physical();
  patchPropShader(prop, { tileMetres: null, wet: 0, ground: 0 });
  const hero = physical();
  for (const shader of [prop, floor, hero]) {
    patchZoneLightShader(shader);
    assert.equal(shader.fragmentShader.split('uniform int uShaftCount;').length, 2);
    assert.equal(shader.fragmentShader.split('float gapOpen = ').length, 2);
    assert.equal(shader.uniforms['uShaftPool'], SHAFT_UNIFORMS.uShaftPool);
    assert.match(shader.fragmentShader, /indirectDiffuse \+= gapLight/);
    assert.match(shader.fragmentShader, /directDiffuse \+= gapLight/);
    const source: string = shader.fragmentShader;
    const sun: number = source.indexOf(FACE_LIGHT.read);
    const shadow: number = source.indexOf('getShadow(', sun);
    const sample: number = source.indexOf('shaftVisibility = clamp(');
    assert.ok(sun >= 0 && shadow > sun && sample > shadow);
    assert.ok(sample < source.indexOf(HERO_GLINT.lit, sun));
    assert.equal(shadowShafts(source), source);
    assert.match(source, /0\.935 \* shaftVisibility/);
  }
  assert.match(floor.fragmentShader, /metalnessFactor = mix\(metalnessFactor, 0.68, metal\)/);
  assert.doesNotMatch(prop.fragmentShader, /uRoadCount/);
  assert.doesNotMatch(hero.fragmentShader, /uRoadCount|landNormal/);
  assert.match(hero.fragmentShader, /vec3 gapPoint = vZoneLightWorld/);
  for (const source of [COURSE_FINISH, MOVING_SHAFT_LIGHT, SHAFT_LIGHT]) assert.deepEqual(unsafeGlsl(source), []);
});

void test('the paved tiled route never inherits a cached plain floor shader', (): void => {
  const plain = new MeshStandardMaterial();
  const paved = new MeshStandardMaterial();
  glowingGround(plain, 0.6, null);
  glowingGround(paved, 0.6, null, false, true);
  assert.notEqual(plain.customProgramCacheKey(), paved.customProgramCacheKey());
  for (const id of ['hall_of_time', 'keepers_gate']) {
    const zone = must(content.zones.get(id), id);
    const floor = groundBatches(content, zone);
    assert.equal(floor.floor, null);
    const tile = physical();
    patchPaving(tile, zone.weather.wet, CAUSEWAYS.has(zone.id));
    patchZoneLightShader(tile);
    assert.equal(tile.uniforms['uRoadCount'], COURSE_UNIFORMS.uRoadCount);
    assert.equal(tile.fragmentShader.split('float gapOpen = ').length, 2);
  }
  plain.dispose();
  paved.dispose();
});
