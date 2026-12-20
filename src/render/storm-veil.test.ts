import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import type { ProjectileState, World } from '../../sim/world/types.ts';
import { armed, must, worldIn } from '../../test/support.ts';
import { createStormVeil, STORM_VEIL, type StormVeil } from './storm-veil.ts';

const content: Content = loadContent();

function shotBy(ownerId: number, id: number, skill: SkillDef): ProjectileState {
  return { id, ownerId, from: { x: 0, z: 0 }, team: 'player', faction: null, skill, damageMin: 1, damageMax: 1, damagePercent: 0, critChance: 0, critMultiplier: 1, pos: { x: 1, z: 1 }, direction: { x: 1, z: 0 }, distanceLeft: 5, pierceLeft: 0, hitIds: [], echo: false };
}

void test('only the hero\'s shots of the empowered skill wear the veil, and a shot that ends gives it back', (): void => {
  const world: World = armed(worldIn(content, 'hall_of_time', 1));
  const skill: SkillDef = must(world.player.skills.find((entry: SkillDef | null): boolean => entry !== null), 'a skill on the bar');
  const sprays: number[] = [];
  const flashes: number[] = [];
  const veil: StormVeil = createStormVeil({
    spray: (_x: number, _y: number, _z: number, _color: Color, count: number): void => void sprays.push(count),
    flashLight: (_x: number, _y: number, _z: number, _color: Color, intensity: number): void => void flashes.push(intensity),
    colorOf: (hex: string): Color => new Color(hex),
  });
  veil.update(0, world);
  veil.shot(shotBy(world.player.id, 1, skill));
  assert.equal(veil.tintOf(1), null);
  assert.equal(sprays.length, 0);

  world.player.powers.empowers.push({ key: 'veil', skillMods: [{ target: { type: 'skill', skill: skill.id }, field: 'pierce', value: 1 }], look: { color: '#5a2fc0', shade: 0.22 }, timeLeft: 2 });
  veil.update(0, world);
  assert.ok(sprays.includes(STORM_VEIL.veilOnsetMotes));
  assert.deepEqual(flashes, [STORM_VEIL.veilOnsetLight]);

  const own: ProjectileState = shotBy(world.player.id, 2, skill);
  veil.shot(own);
  veil.shot(shotBy(world.player.id + 1, 3, skill));
  assert.notEqual(veil.tintOf(2), null);
  assert.equal(veil.tintOf(3), null);

  veil.shotEnd({ type: 'projectile_end', id: 2, pos: own.pos, hit: true, skill });
  assert.equal(veil.tintOf(2), null);
  assert.deepEqual(flashes, [STORM_VEIL.veilOnsetLight, STORM_VEIL.veilLight]);
});
