import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import type { BeamSite, LightBeams } from './light-beam.ts';
import { beamGeometry, beamSites, createLightBeams, LIGHT_BEAM } from './light-beam.ts';
import { liftAt } from './terrain-lift.ts';

const content: Content = loadContent();
const cave: ZoneDef = must(content.zones.get('under_hall'), 'first cave');
const hall: ZoneDef = must(content.zones.get('hall_of_time'), 'hall');

void test('a zone with no beam draws nothing', (): void => {
  assert.equal(createLightBeams(content, hall), null);
});

void test('every beam falls on the floor its prop stands on', (): void => {
  for (const zone of content.zones.values()) {
    for (const site of beamSites(content, zone)) {
      assert.ok(isFloorCell(zone, Math.floor(site.x / zone.cellSize), Math.floor(site.z / zone.cellSize)), zone.id);
      assert.equal(site.y, liftAt(zone, site.x, site.z));
    }
  }
  assert.equal(beamSites(content, cave).length, 1);
});

void test('a beam starts on the floor at its full width and narrows toward the roof', (): void => {
  const site: BeamSite = { x: 10, y: 2, z: 20, radius: 3, color: '#ffffff' };
  const geometry = beamGeometry([site]);
  const position = geometry.getAttribute('position');
  geometry.computeBoundingBox();
  const box = must(geometry.boundingBox, 'beam box');
  assert.equal(position.count, LIGHT_BEAM.shells.length * LIGHT_BEAM.rows.length * (LIGHT_BEAM.sides + 1));
  assert.equal(box.min.y, site.y);
  assert.equal(box.max.y, site.y + LIGHT_BEAM.tall);
  assert.ok(Math.abs(position.getX(0) - site.x - site.radius) < 1e-4);
  assert.ok(LIGHT_BEAM.narrow < 1);
  geometry.dispose();
});

void test('the light moves in the shader from one time value', (): void => {
  const beams: LightBeams = must(createLightBeams(content, cave), 'beams');
  assert.deepEqual(unsafeGlsl(beams.mesh.material.vertexShader), []);
  assert.deepEqual(unsafeGlsl(beams.mesh.material.fragmentShader), []);
  assert.equal(beams.mesh.material.depthWrite, false);
  beams.update(7);
  assert.equal(beams.mesh.material.uniforms['uTime']?.value, 7);
  beams.dispose();
});
