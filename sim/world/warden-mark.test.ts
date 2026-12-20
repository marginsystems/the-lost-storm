import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { cuesForEvent } from '../audio.ts';
import { loadAudio } from '../content/audio.ts';
import { stepHazards, WARDEN_MARK } from './hazards.ts';
import { stepWardenMark } from './warden-mark.ts';
import type { World } from './types.ts';

function trial(depth: number): World {
  const world = arena(42);
  const warden = place(world, 'thunder_horn', { x: 18, z: 14 });
  world.player.invulnerable = 0;
  world.runTrial = { zone: world.zone.id, depth, progress: 1, goal: 1, wardenId: warden.id, wardenName: warden.def.name, cleared: false };
  stepWardenMark(world);
  assert.equal(world.hazards.length, 0);
  world.time += must(world.content.skills.get(WARDEN_MARK), 'mark').cooldown;
  stepWardenMark(world);
  stepWardenMark(world);
  return world;
}

void test('deep Wardens warn once and leave time to escape a fixed mark', (): void => {
  assert.equal(trial(10).hazards.length, 0);
  for (const avoid of ['stay', 'move', 'clear']) {
    const world = trial(32);
    assert.equal(world.hazards.length, 1);
    const mark = must(world.hazards[0], 'warning');
    const hero = world.player;
    const before = hero.life;
    assert.ok(mark.delay >= 1);
    stepHazards(world, mark.delay - 0.1);
    assert.equal(hero.life, before);
    if (avoid === 'move') hero.pos.x -= 4;
    if (avoid === 'clear') must(world.runTrial, 'trial').cleared = true;
    stepHazards(world, 0.2);
    assert.equal(world.hazards.length, 0);
    assert.equal(hero.life, avoid === 'stay' ? before - Math.round(hero.maxLife * 0.35) : before);
  }
});

void test('the Warden mark sounds a warning and a separate impact at the marked position', (): void => {
  const world = trial(32);
  const audio = loadAudio(world.content);
  stepHazards(world, 2);
  const sounds: string[] = [];
  for (const event of world.events) {
    if (event.type !== 'hazard') continue;
    for (const cue of cuesForEvent(audio, world, event)) {
      sounds.push(cue.sound);
      assert.deepEqual(cue.position, world.player.pos);
    }
  }
  assert.deepEqual(sounds, ['storm_rumble', 'thunder_close']);
});
