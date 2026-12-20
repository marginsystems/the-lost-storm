import assert from 'node:assert/strict';
import { test } from 'node:test';
import audioJson from '../../data/audio.json' with { type: 'json' };
import type { AudioDef } from './audio.ts';
import { knownIdsOf, parseAudio } from './audio.ts';
import { soundProblems } from './audio-coverage.ts';
import { loadContent } from './content.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();

function withoutFade(skill: string): AudioDef {
  const copy: unknown = JSON.parse(JSON.stringify(audioJson));
  if (typeof copy !== 'object' || copy === null) throw new Error('audio.json is not an object');
  const draft: Record<string, unknown> = Object.fromEntries(Object.entries(copy));
  const table: unknown = draft['areaEnd'];
  if (typeof table !== 'object' || table === null) throw new Error('audio.json has no areaEnd');
  draft['areaEnd'] = Object.fromEntries(Object.entries(table).filter(([key]: [string, unknown]): boolean => key !== skill));
  return parseAudio(draft, knownIdsOf(content));
}

void test('a skill that calls minions and has no sound when they fade is reported', (): void => {
  assert.ok(soundProblems(content, withoutFade('echo_company')).includes('echo_company calls shade but has no sound when they fade'));
  assert.ok(!soundProblems(content, withoutFade('umbra')).some((problem: string): boolean => problem.startsWith('echo_company ')));
});
