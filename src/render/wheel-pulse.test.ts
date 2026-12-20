import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { wheelClap } from './wheel-pulse.ts';

void test('only the triggered Thunderclap during a spin replaces the echo and the full blast', (): void => {
  const skills = loadContent().skills;
  const clap = must(skills.get('thunderclap'), 'clap');
  const spin = must(skills.get('cleave_millwheel'), 'wheel');
  assert.ok(wheelClap(true, clap, true));
  assert.ok(!wheelClap(false, clap, true));
  assert.ok(!wheelClap(true, spin, true));
  assert.ok(!wheelClap(true, clap, undefined));
  assert.ok(!wheelClap(true, clap, false));
});
