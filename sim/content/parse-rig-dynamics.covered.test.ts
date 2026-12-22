import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { rigDynamics } from './parse-rig-dynamics.ts';
import { ContentError } from './read.ts';
import type { RigChain } from './rig-types.ts';

const LOCK: Readonly<Record<string, unknown>> = { bones: ['lock'], stiffness: 60, tipStiffness: 4, damping: 3, drag: 1, gravity: 1, wind: 1, radius: 0.04, maxAngleDegrees: 80 };

function read(chain: Readonly<Record<string, unknown>>): RigChain {
  return must(rigDynamics({ chains: [chain] }, 'rig.dynamics').chains[0], 'chain');
}

void test('a chain may ask to hold still under headwear, and says so with true or false only', (): void => {
  assert.equal(read(LOCK).stillWhenCovered, undefined);
  assert.equal(read({ ...LOCK, stillWhenCovered: true }).stillWhenCovered, true);
  assert.throws((): unknown => read({ ...LOCK, stillWhenCovered: 'yes' }), ContentError);
});

void test('the locks that frame her face hold still under a helmet, and only those', (): void => {
  const chains: readonly RigChain[] = must(loadContent().rigs.get('hero_mage'), 'hero_mage').dynamics.chains;
  const held: string[] = chains.filter((chain: RigChain): boolean => chain.stillWhenCovered === true).flatMap((chain: RigChain): readonly string[] => chain.bones);
  assert.deepEqual(held, ['DEF-hair_front.L.001', 'DEF-hair_front.L.002', 'DEF-hair_front.R.001', 'DEF-hair_front.R.002']);
});
