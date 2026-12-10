import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, RigDef } from './content/types.ts';
import { chooseGait } from './gait.ts';
import type { GaitChoice } from './gait.ts';
import { HERO } from './hero.ts';

const RUN_RATE = { slowest: 0.85, fastest: 1.15 } as const;

const content: Content = loadContent();

void test('at base move speed every hero plays its run clip close to its own speed, never sped up into a scurry', (): void => {
  const speed: number = content.player.baseStats.moveSpeed;
  for (const hero of content.player.heroes) {
    const rig: RigDef = must(content.rigs.get(hero.rig), `rig ${hero.rig}`);
    const choice: GaitChoice = must(chooseGait(rig.gaits, HERO.size, speed, -1), `${hero.id} gait`);
    assert.ok(choice.rate >= RUN_RATE.slowest && choice.rate <= RUN_RATE.fastest, `${hero.id} plays its run at ${choice.rate.toFixed(2)}x`);
  }
});
