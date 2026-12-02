import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { cuesForEvent } from './audio.ts';
import type { AudioDef } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef } from './content/types.ts';
import { firePowers } from './powers.ts';
import { createWorld } from './world/create.ts';
import { refreshPlayer } from './world/character.ts';
import type { SoundCue } from './audio.ts';
import type { World, WorldEvent } from './world/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);
const skill = (id: string): SkillDef => must(content.skills.get(id), id);

function veiledHero(): World {
  const world: World = createWorld(content, { seed: 4, save: null, hero: 'woman' });
  world.player.allocated = ['wind_ghost_wave', 'windborne', 'wind_1', 'shadow_veil'];
  world.player.wielding = 'crossbow';
  refreshPlayer(world);
  world.events.length = 0;
  return world;
}

function empowered(world: World): WorldEvent[] {
  return world.events.filter((event: WorldEvent): boolean => event.type === 'empowered');
}

void test('a roll that sets off the Veil announces the empower once, with its key and length', (): void => {
  const world: World = veiledHero();
  assert.ok(firePowers(world, world.player, { on: 'use', skill: skill('dodge_roll'), target: null, at: world.player.pos }));
  const found: WorldEvent[] = empowered(world);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0], { type: 'empowered', hero: world.player.id, key: 'place:shadow_veil:0', duration: 2, pos: { x: world.player.pos.x, z: world.player.pos.z } });
});

void test('a skill that does not set off the Veil announces nothing', (): void => {
  const world: World = veiledHero();
  assert.ok(!firePowers(world, world.player, { on: 'use', skill: skill('cleave'), target: null, at: world.player.pos }));
  assert.equal(empowered(world).length, 0);
});

void test('the empower is heard by the hero who is empowered and by nobody else', (): void => {
  const world: World = veiledHero();
  firePowers(world, world.player, { on: 'use', skill: skill('dodge_roll'), target: null, at: world.player.pos });
  const [event] = empowered(world);
  const heard: readonly SoundCue[] = cuesForEvent(audio, world, must(event, 'empowered event'));
  assert.deepEqual(heard.map((cue: SoundCue): string => cue.sound), ['spell_flick', 'shade_breath']);
  const stranger: WorldEvent = { type: 'empowered', hero: world.player.id + 1, key: 'place:shadow_veil:0', duration: 2, pos: { x: 0, z: 0 } };
  assert.deepEqual(cuesForEvent(audio, world, stranger), []);
});
