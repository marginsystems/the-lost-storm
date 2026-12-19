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
import { gateModels, gatePoint, gateSite } from './gate-sites.ts';
import { mountDrive } from './gate-drive.ts';
import { SWING, swingAngle } from './gate-swing.ts';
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

void test('each gate opens once from either approach, clears a dash and stays open on return', (): void => {
  const audio = loadAudio(content);
  for (const [id, style] of [['lampbreak_road', 'thorn'], ['holding_vault', 'sun'], ['expedition_low_water_works', 'lock'], ['expedition_siftworks', 'sift'], ['expedition_borrowed_parish', 'parish']] as const) {
    const zone: ZoneDef = road(id);
    const site = gateSite(content, zone);
    assert.ok(site);
    assert.equal(site.style, style);
    for (const path of gateModels(style)) assert.ok(zoneModels(content, zone).has(path));
    for (const side of [-1, 1]) {
      const world = createWorld(content, { seed: 58, now: 1, save: null });
      world.zone = zone;
      world.grid = zoneGrid(content, zone);
      let travel: number = 0;
      const gate = gateMotion(site, (t: number): void => { travel = t; });
      for (const distance of [10, 6, 0, 12]) {
        Object.assign(world.player.pos, gatePoint(site, side * distance, 0));
        gate.update(world, 0.05);
        assert.equal(Math.abs(travel) < 1, distance === 10 || distance === 6);
        if (distance === 6) assert.ok(Math.abs(travel) > 0);
      }
      const sounds = lifeSounds(gate.takeEvents());
      assert.deepEqual(sounds.map((s): string => s.event), ['gate_' + style + '_start', 'gate_stop']);
      for (const sound of sounds) if (sound.event !== 'gate_stop') assert.ok(cuesForLife(audio, sound.event, sound.at).length > 0);
      let restored: number = 0;
      const revisit = gateMotion(site, (t: number): void => { restored = t; });
      revisit.update(world, 0.1);
      assert.equal(restored, side);
      assert.deepEqual(revisit.takeEvents(), []);
    }
  }
});

void test('opposed hinges retain a walkable centre while the paired shafts mesh', (): void => {
  for (const span of [9, 10, 12]) {
    const frame: Group = new Group();
    const pose = mountDrive(frame, span, 'sun', Array.from({ length: 6 }, (): Group => new Group()));
    const [left, , crown, pinion, arbor, motor, right] = frame.children;
    assert.ok(left && crown && pinion && arbor && motor && right);
    const turn: number = swingAngle(span);
    for (const sign of [-1, 1]) {
      pose(sign);
      assert.ok(turn < Math.PI / 4 + 0.03);
      assert.equal(left.rotation.y, turn * sign);
      assert.equal(right.rotation.y, Math.PI - turn * sign);
      assert.equal(crown.rotation.y, left.rotation.y);
      assert.ok(Math.abs(pinion.rotation.y - Math.PI / SWING.pinion - arbor.rotation.y - Math.PI / 2) < 1e-10);
      assert.ok(Math.abs(motor.rotation.y - Math.PI / 2 - Math.PI / 12 + 2 * (arbor.rotation.y + Math.PI / 2)) < 1e-10);
      const gap: number = span - 2 * SWING.inset - 2 * Math.cos(turn) * left.scale.x * SWING.stock;
      assert.ok(Math.abs(gap - SWING.gap) < 0.001);
    }
  }
});
