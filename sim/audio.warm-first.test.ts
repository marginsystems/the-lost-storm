import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { skillSoundIds } from './audio.ts';
import type { AudioDef, CueTable } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef } from './content/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);

function skill(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

function soundsOf(table: CueTable, key: string): readonly string[] {
  return (table.get(key) ?? []).map((cue: { readonly sound: string }): string => cue.sound);
}

void test('a held Firewall warms its own cast and every sound of the wall it lays', (): void => {
  const ids: readonly string[] = skillSoundIds(audio, content.skills, [skill('firewall')]);
  const wanted: readonly string[] = [...soundsOf(audio.skillStart, 'firewall'), ...soundsOf(audio.areaStart, 'firewall_segment'), ...soundsOf(audio.areaPulse, 'firewall_segment'), ...soundsOf(audio.areaEnd, 'firewall_segment')];
  assert.ok(wanted.length > 0);
  for (const sound of wanted) assert.ok(ids.includes(sound), sound);
});

void test('every skill on a fire bar has its start sound warmed', (): void => {
  const bar: readonly SkillDef[] = ['ember_swift', 'fire_burst', 'firewall', 'flashover'].map(skill);
  const ids: readonly string[] = skillSoundIds(audio, content.skills, bar);
  for (const held of bar) {
    for (const sound of soundsOf(audio.skillStart, held.id)) assert.ok(ids.includes(sound), `${held.id} ${sound}`);
  }
});

void test('an empty bar warms nothing, and one skill never pulls in the sounds of every skill', (): void => {
  assert.deepEqual(skillSoundIds(audio, content.skills, []), []);
  const one: readonly string[] = skillSoundIds(audio, content.skills, [skill('firewall')]);
  const everything: Set<string> = new Set<string>();
  for (const table of [audio.skillStart, audio.skillHit, audio.skillImpact, audio.areaStart, audio.areaPulse, audio.areaEnd]) {
    for (const list of table.values()) for (const cue of list) everything.add(cue.sound);
  }
  assert.ok(one.length < everything.size / 2, `${one.length} of ${everything.size}`);
});

void test('a variant on the bar warms what its own data names, even where its base entry names something else', (): void => {
  const base: SkillDef = skill('fire_burst');
  const variant: SkillDef = { ...base, trail: { skill: 'firewall_segment', every: 1, limit: 1, stopAtLimit: true, from: 'aim', range: 1, span: 0 } };
  const ids: readonly string[] = skillSoundIds(audio, content.skills, [variant]);
  for (const sound of soundsOf(audio.areaStart, 'firewall_segment')) assert.ok(ids.includes(sound), sound);
});
