import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { cuesForLife } from '../../sim/audio.ts';
import { loadAudio } from '../../sim/content/audio.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';
import { createWorld } from '../../sim/world/create.ts';
import { lifeSounds } from '../life-audio.ts';
import { gatePoint, gateSite } from './gate-sites.ts';
import { gateMotion } from './road-gates.ts';
import { zoneModels } from './zone-assets.ts';

const content: Content = loadContent();

function road(id: string): ZoneDef {
  const base = content.zones.get('lampbreak_road');
  assert.ok(base);
  return { ...base, id, props: [], exits: [], checkpoints: [], waypoint: null, portalSpot: null, playerStart: { x: 4.5, z: 1.5 }, tiles: Array<string>(18).fill('ddd') };
}

void test('gates require an eligible clear passage between two banks', (): void => {
  const zone: ZoneDef = road('lampbreak_road');
  const site = gateSite(content, zone);
  assert.ok(site);
  assert.deepEqual(gateSite(content, zone), site);
  assert.equal(site.width, 9);
  assert.equal(gateSite(content, { ...zone, tiles: Array<string>(18).fill('dd') }), undefined);
  assert.equal(gateSite(content, road('bleeding_street')), undefined);
  assert.equal(gateSite(content, { ...zone, tiles: Array<string>(9).fill('ddd'), waypoint: { ...site, radius: 2, marker: null } }), undefined);
});

void test('each gate drops once from either approach, clears a dash and stays open on return', (): void => {
  const audio = loadAudio(content);
  for (const [id, style] of [['lampbreak_road', 'thorn'], ['holding_vault', 'sun'], ['expedition_low_water_works', 'lock']] as const) {
    const zone: ZoneDef = road(id);
    const site = gateSite(content, zone);
    assert.ok(site);
    assert.equal(site.style, style);
    assert.ok(zoneModels(content, zone).has('models/boundaries/gate_' + style + '.glb'));
    for (const side of [-1, 1]) {
      const world = createWorld(content, { seed: 58, now: 1, save: null });
      world.zone = zone;
      world.grid = zoneGrid(content, zone);
      const door: Group = new Group();
      const gate = gateMotion(site, door);
      for (const distance of [10, 6, 0, 12]) {
        Object.assign(world.player.pos, gatePoint(site, side * distance, 0));
        gate.update(world, 0.05);
        assert.equal(door.visible, distance === 10 || distance === 6);
        if (distance === 6) assert.ok(door.position.y < 0);
      }
      const sounds = lifeSounds(gate.takeEvents());
      assert.deepEqual(sounds.map((s): string => s.event), ['gate_' + style + '_start', 'gate_' + style + '_stop']);
      for (const sound of sounds) assert.ok(cuesForLife(audio, sound.event, sound.at).length > 0);
      const panel: Group = new Group();
      const revisit = gateMotion(site, panel);
      revisit.update(world, 0.1);
      assert.equal(panel.visible, false);
      assert.deepEqual(revisit.takeEvents(), []);
    }
  }
});
