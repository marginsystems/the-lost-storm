import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { cuesForEvent } from './audio.ts';
import type { SoundCue } from './audio.ts';
import type { AudioDef, CueTable, WeaponCue } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant } from './content/types.ts';
import type { Vec2 } from './math.ts';
import { resolveSkill } from './stats.ts';
import type { World } from './world/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);
const AWAY: Vec2 = { x: 3, z: 4 };
const DRONES: ReadonlySet<string> = new Set<string>(['wave_arrival', 'water_swell']);

function variantOf(from: string, becomes: string): SkillDef {
  const base: SkillDef = must(content.skills.get(from), from);
  const node: SkillTreeNodeDef = must(content.skillTree.find((candidate: SkillTreeNodeDef): boolean => candidate.variants.some((entry: SkillVariant): boolean => entry.skill === from && entry.becomes === becomes)), becomes);
  return resolveSkill(content, base, [node.id], [], [], 'blade');
}

function sounds(cues: readonly SoundCue[]): string[] {
  return cues.map((cue: SoundCue): string => cue.sound);
}

void test('the Breaker wave whirls outward with the spin, never the long low wave that hummed under the Millwheel', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const breaker: SkillDef = variantOf('downdraught', 'downdraught_updraught');
  const landed: string[] = sounds(cuesForEvent(audio, world, { type: 'skill_impact', actorId: world.player.id, team: 'player', skill: breaker, origin: world.player.pos, direction: AWAY, hits: 3, echo: false }));
  assert.deepEqual(landed, ['breaker_whirl']);
});

void test('the Millwheel turns on the wind, with no water in its own sound', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const cleave: SkillDef = must(content.skills.get('cleave'), 'cleave');
  const turned: string[] = sounds(cuesForEvent(audio, world, { type: 'skill_start', actorId: world.player.id, skill: { ...cleave, form: 'cleave_millwheel' }, direction: AWAY, windup: 0.1, recovery: 0.1 }));
  assert.deepEqual(turned, ['millwheel_whoosh', 'millwheel_gale']);
  for (const sound of turned) assert.ok(!sound.startsWith('water_'), sound);
});

void test('no skill sound plays a long low drone', (): void => {
  const tables: readonly (readonly [string, CueTable])[] = [
    ['skillStart', audio.skillStart],
    ['skillImpact', audio.skillImpact],
    ['projectileSpawn', audio.projectileSpawn],
    ['projectileExpire', audio.projectileExpire],
    ['skillHit', audio.skillHit],
    ['areaStart', audio.areaStart],
    ['areaPulse', audio.areaPulse],
    ['areaStrike', audio.areaStrike],
    ['areaEnd', audio.areaEnd],
    ['brand', audio.brand],
  ];
  for (const [name, table] of tables) {
    for (const [id, cues] of table) {
      for (const cue of cues) assert.ok(!DRONES.has((cue satisfies WeaponCue).sound), `${name}.${id} plays ${cue.sound}`);
    }
  }
});
