import assert from 'node:assert/strict';
import { test } from 'node:test';
import ids from '../data/sound-ids.json' with { type: 'json' };
import { arena, place } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import { cuesForEvent, type SoundCue } from './audio.ts';
import { loadAudio, type AudioDef, type Score } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import type { MonsterState, World } from './world/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);

void test('every campaign bed has an ordered score of known pads with a bounded working set', (): void => {
  for (const id of content.zones.keys()) {
    const score: Score = must(audio.ambience.get(id)?.score, id);
    assert.ok(score.length >= 90, id);
    assert.ok(new Set(score.notes.map((note): string => note.sound)).size <= 4, id);
    let start: number = -1;
    for (const note of score.notes) {
      assert.ok(ids.includes(note.sound) && note.sound.startsWith('music_'), note.sound);
      assert.ok(note.at > start && note.at < score.length, id);
      start = note.at;
    }
  }
});

void test('phase accents come from the living boss and victory is heard only by participants', (): void => {
  const world: World = arena(14);
  const boss: MonsterState = place(world, 'timekeeper_gatekeeper', { x: 15, z: 15 });
  const phase = (): readonly SoundCue[] => cuesForEvent(audio, world, { type: 'boss_phase', monsterId: boss.id, phase: 1 });
  assert.equal(phase().length, 2);
  for (const cue of phase()) {
    assert.deepEqual(cue.position, boss.pos);
    assert.ok(cue.cooldown > 0 && cue.maxVoices === 1);
  }
  boss.alive = false;
  assert.deepEqual(phase(), []);
  const victory = (heroes: number[]): readonly SoundCue[] => cuesForEvent(audio, world, { type: 'boss_defeated', monsterId: boss.id, monster: boss.def.id, heroes, firstFor: [], yielded: false });
  assert.deepEqual(victory([]), []);
  assert.equal(victory([world.player.id]).length, 2);
});
