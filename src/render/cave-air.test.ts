import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import type { CaveAir } from './cave-air.ts';
import { CAVE_AIR, caveAirLook, createCaveAir } from './cave-air.ts';
import { ZONE_LIGHT_UNIFORMS } from './zone-light-bake.ts';

const cave: ZoneDef = must(loadContent().zones.get('under_hall'), 'under_hall');
const hall: ZoneDef = must(loadContent().zones.get('hall_of_time'), 'hall_of_time');

function seeds(air: CaveAir): number {
  return air.points.geometry.getAttribute('seed').count;
}

void test('a zone with no cave air builds nothing', (): void => {
  assert.equal(createCaveAir(hall, false), null);
});

void test('every drip brings its own splash and a phone draws half', (): void => {
  const look = must(caveAirLook(cave), 'cave air');
  const wide: CaveAir = must(createCaveAir(cave, false), 'air');
  const phone: CaveAir = must(createCaveAir(cave, true), 'air');
  assert.equal(seeds(wide), look.drips * (1 + CAVE_AIR.splash) + look.motes);
  assert.ok(seeds(phone) <= Math.ceil(seeds(wide) * CAVE_AIR.phoneShare) + CAVE_AIR.splash);
  wide.dispose();
  phone.dispose();
});

void test('a lower density thins the drips and the dust alike', (): void => {
  const look = must(caveAirLook(cave), 'cave air');
  const air: CaveAir = must(createCaveAir(cave, false), 'air');
  const kinds = air.points.geometry.getAttribute('kind');
  for (const density of [0.2, 0.5, 0.8]) {
    air.setDensity(density);
    let motes: number = 0;
    for (let at: number = 0; at < air.points.geometry.drawRange.count; at += 1) if (kinds.getX(at) === 2) motes += 1;
    assert.ok(Math.abs(motes / look.motes - density) < 0.05, `${motes} of ${look.motes} motes at ${density}`);
  }
  air.dispose();
});

void test('drips land before the next one falls', (): void => {
  const fall: number = Math.sqrt((2 * CAVE_AIR.ceiling) / CAVE_AIR.gravity);
  assert.ok(fall + CAVE_AIR.splashTime < CAVE_AIR.leastWait);
});

void test('the air follows the hero without moving a vertex on the CPU', (): void => {
  const air: CaveAir = must(createCaveAir(cave, false), 'air');
  const material = air.points.material;
  assert.ok(material instanceof ShaderMaterial);
  assert.deepEqual(unsafeGlsl(material.vertexShader), []);
  assert.deepEqual(unsafeGlsl(material.fragmentShader), []);
  air.update(4, 10, 20);
  assert.equal(material.uniforms['uTime']?.value, 4);
  const focus: unknown = material.uniforms['uFocus']?.value;
  assert.ok(focus instanceof Vector3);
  assert.deepEqual(focus.toArray(), [10, cave.floorHeight, 20]);
  air.setDensity(0);
  assert.equal(air.points.geometry.drawRange.count, 0);
  air.dispose();
});

void test('dust takes the baked fire light of its place, so it all but vanishes in the dark', (): void => {
  const air: CaveAir = must(createCaveAir(cave, false), 'air');
  const material = air.points.material;
  assert.ok(material instanceof ShaderMaterial);
  assert.equal(material.uniforms['uZoneLightMap'], ZONE_LIGHT_UNIFORMS.uZoneLightMap);
  assert.equal(material.uniforms['uZoneLightOn'], ZONE_LIGHT_UNIFORMS.uZoneLightOn);
  assert.ok(material.vertexShader.includes('+ fireAt( at.xz )'));
  assert.ok(material.fragmentShader.includes('tint * vLit'));
  assert.ok(CAVE_AIR.moteDark * 8 < CAVE_AIR.fireMost);
  air.dispose();
});
