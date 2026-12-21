import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { cuesForEvent, skillSoundIds } from '../../sim/audio.ts';
import { loadAudio } from '../../sim/content/audio.ts';
import { chooseTake, createVariantBag, type ReadyPath, VARIATION } from './variation.ts';

void test('the signature take opens each cast sequence, then skips the last two banks', (): void => {
  const world = arena(1);
  const audio = loadAudio(world.content);
  for (const id of ['ghost_wave', 'echo_company', 'mist_step', 'dodge_roll_slip', 'storm_bolt', 'cleave', 'fray_blink', 'rift_rush', 'shade_dive']) {
    const skill = must(world.content.skills.get(id), id);
    const cues = cuesForEvent(audio, world, { type: 'skill_start', actorId: world.player.id, skill, direction: { x: 1, z: 0 }, windup: 0, recovery: 0 });
    const banks = new Map(skillSoundIds(audio, world.content.skills, [skill]).map((key: string): [string, string[]] => [key, [key]]));
    const bag = createVariantBag((): number => 0);
    for (const cue of cues) {
      if (cue.alternates === undefined || cue.alternates.length === 0) continue;
      assert.ok(cue.repeat, id);
      const heard: string[] = [];
      for (let i = 0; i < 28; i += 1) {
        const at: number = i < 14 ? i : i + VARIATION.sequencePauseSeconds;
        if (i === 14) heard.length = 0;
        const path: string = must(chooseTake(bag, banks, cue.sound, cue.alternates, (): boolean => true, at), cue.sound).play;
        if (heard.length === 0) assert.equal(path, cue.sound);
        assert.ok(!heard.slice(-2).includes(path), id);
        heard.push(path);
      }
    }
    assert.ok(cues.some((cue): boolean => (cue.alternates?.length ?? 0) > 0), id);
  }
});

void test('a cold alternate warms while the original plays and a missing bank is ignored', (): void => {
  const bag = createVariantBag((): number => 0);
  const banks = new Map([['horn', ['first']], ['hush', ['second']]]);
  const play = (): ReadyPath | null => chooseTake(bag, banks, 'horn', ['missing', 'hush'], (path: string): boolean => path === 'first', 0);
  assert.deepEqual(play(), { play: 'first', warm: null });
  assert.deepEqual(play(), { play: 'first', warm: 'second' });
});
