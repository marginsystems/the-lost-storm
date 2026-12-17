import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { SharedBuild } from './build-share.ts';
import { decodeBuild, encodeBuild } from './build-share.ts';

const content: Content = loadContent();

function withFirewall(): Content {
  const inferno: SkillDef = must(content.skills.get('inferno'), 'inferno');
  return { ...content, skills: new Map<string, SkillDef>([...content.skills, ['firewall', { ...inferno, id: 'firewall' }]]) };
}

void test('a build link shared while Firewall was a skill decodes with Inferno in its slot', (): void => {
  const build: SharedBuild = { name: 'Old Wall', hero: 'man', level: 24, allocated: [], bar: ['fire_burst', 'firewall', null, 'flashover'] };
  const encoded: string = encodeBuild(withFirewall(), build);
  const decoded: SharedBuild | null = decodeBuild(content, encoded);
  assert.ok(decoded !== null);
  assert.deepEqual(decoded.bar, ['fire_burst', 'inferno', null, 'flashover']);
});
