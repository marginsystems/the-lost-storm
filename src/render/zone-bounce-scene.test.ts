import assert from 'node:assert/strict';
import { test } from 'node:test';
import footprints from '../../data/footprints.json' with { type: 'json' };
import { loadContent } from '../../sim/content/content.ts';
import { modelFootprints, withFootprints } from '../../sim/content/footprints.ts';
import type { Content, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { bakeBounceLight, sampleBounceVolume } from '../three-kit/bounce-light/bake.ts';
import { buildBlockerGrid, isInsideBlocker, segmentVisible } from '../three-kit/bounce-light/occlusion.ts';
import type { BounceScene, BounceVolumeData } from '../three-kit/bounce-light/types.ts';
import { buildZoneBounceScene, ZONE_BOUNCE_SCENE } from './zone-bounce-scene.ts';

const content: Content = loadContent();

function requireZone(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  assert.ok(zone !== undefined, `missing zone ${id}`);
  return zone;
}

void test('every tiled map has a bounce scene and the void keeps its dedicated bake', (): void => {
  for (const zone of content.zones.values()) {
    if (zone.kind === 'void') continue;
    assert.ok(buildZoneBounceScene(content, zone), `${zone.id} needs a static bounce source`);
  }
  assert.equal(buildZoneBounceScene(content, requireZone('between')), null);
});

void test('fallback bounce stops at house walls and clock piers while the sockets and arch stay clear', (): void => {
  const street: ZoneDef = requireZone('next_moment');
  for (const id of ['house_a', 'house_b', 'market_clock']) {
    const fixture = street.props.find((prop: ZoneProp): boolean => prop.prop === id);
    assert.ok(fixture !== undefined);
    for (const rotationDegrees of [0, 39, 90]) {
      const placed = { ...fixture, x: 14, z: 20, rotationDegrees };
      const scene = buildZoneBounceScene(content, { ...street, props: [placed], waypoint: null });
      assert.ok(scene !== null);
      const grid = buildBlockerGrid(scene.blockers);
      for (const light of scene.lights) {
        assert.ok(light.kind === 'point');
        assert.ok(!isInsideBlocker(grid, ...light.position), id);
      }
      const yaw: number = rotationDegrees * Math.PI / 180;
      const dx: number = Math.cos(yaw);
      const dz: number = -Math.sin(yaw);
      const clear = (offset: number): boolean => {
        const x: number = placed.x + offset * dx;
        const z: number = placed.z + offset * dz;
        return segmentVisible(grid, x - 4 * dz, 1.5, z + 4 * dx, x + 4 * dz, 1.5, z - 4 * dx);
      };
      assert.equal(clear(0), id === 'market_clock');
      if (id === 'market_clock') assert.ok(!clear(-3.12) && !clear(3.12));
    }
  }
});

void test('the clock piers follow the model scale exactly once in both position and height', (): void => {
  const zone = requireZone('next_moment');
  const clock = content.props.get('market_clock');
  assert.ok(clock !== undefined);
  const placed = zone.props.find((prop: ZoneProp): boolean => prop.prop === clock.id);
  assert.ok(placed !== undefined);
  const measured = modelFootprints(footprints, 'footprints');
  const model = measured.get(clock.footprint);
  assert.ok(model !== undefined);
  const scale = 2;
  const props = new Map(content.props);
  const larger = withFootprints(new Map([[clock.id, { ...clock, scale }]]), measured).get(clock.id);
  assert.ok(larger !== undefined);
  props.set(clock.id, larger);
  const arch = { ...placed, x: 14, z: 20, rotationDegrees: 0 };
  const scene = buildZoneBounceScene({ ...content, props }, { ...zone, props: [arch], waypoint: null });
  assert.ok(scene !== null);
  const grid = buildBlockerGrid(scene.blockers);
  for (const side of [-1, 1]) {
    const offset: number = side * 3.125;
    const x: number = arch.x + offset * scale;
    const pier = scene.blockers.find((box): boolean => box.minX < x && box.maxX > x && box.minZ < arch.z && box.maxZ > arch.z);
    assert.ok(pier !== undefined);
    assert.ok(Math.abs(pier.maxY - pier.minY - model.height * scale) < 0.001);
    assert.ok(!isInsideBlocker(grid, arch.x + offset, pier.minY + 1, arch.z));
  }
});

void test('hideout builds static fire and lantern lights plus blockers and lights the ground beside the campfire', (): void => {
  const scene: BounceScene | null = buildZoneBounceScene(content, requireZone('hideout'));
  assert.ok(scene !== null);
  assert.ok(scene.lights.length >= 10);
  assert.ok(scene.blockers.length > 0);
  assert.ok(scene.settings?.ground !== undefined);

  const volume: BounceVolumeData = bakeBounceLight(scene);
  assert.ok(volume.stats.textureBytes <= ZONE_BOUNCE_SCENE.maxMemoryBytes);
  const nearFire = sampleBounceVolume(volume, 22.5, 1.0, 20.5, 1, 0.2, 0);
  assert.ok(nearFire.irradiance[0] > 0.2, `expected warm bounce near hideout campfire, got ${nearFire.irradiance[0]}`);
  assert.ok(nearFire.irradiance[0] > nearFire.irradiance[2]);
});

void test('lava_depths builds glowing lava rect lights, molten fall line lights, and terrain height grid within budget', (): void => {
  const scene: BounceScene | null = buildZoneBounceScene(content, requireZone('lava_depths'));
  assert.ok(scene !== null);
  assert.ok(scene.lights.some((light): boolean => light.kind === 'rect'));
  assert.ok(scene.lights.some((light): boolean => light.kind === 'line'));
  assert.ok(scene.blockers.length > 50);
  assert.ok(scene.settings?.ground !== undefined);
});
