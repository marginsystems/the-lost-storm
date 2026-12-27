import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { createHudEvents } from './hud-events.ts';
import type { HudEvents } from './hud-events.ts';

const content: Content = loadContent();
const STRANGER: number = 9999;

function quiet(): void {}

interface Bench {
  readonly events: HudEvents;
  readonly said: string[];
  readonly hero: number;
}

function bench(): Bench {
  const said: string[] = [];
  const world: World = worldIn(content, content.world.start, 1);
  const events: HudEvents = createHudEvents({
    api: { touch: false, world },
    banners: { show: quiet, passing: quiet },
    notices: { show: quiet, say: quiet },
    globes: { flashLife: quiet, mendLife: quiet },
    tailwind: { spent: quiet },
    fps: { recordDamage: quiet, resetDps: quiet },
    skillBar: { press: quiet, learned: quiet },
    flasks: { refused: quiet },
    xp: { gained: (): void => void said.push('gained') },
    progress: { xp: (amount: number): void => void said.push(`rise ${amount}`), level: (level: number): void => void said.push(`level ${level}`), more: quiet },
    quests: { handle: quiet },
    dialogue: { show: quiet },
    barks: { say: quiet, clear: quiet },
    bagFull: { show: quiet },
    hints: { teaches: (): boolean => false, teachesSkill: (): boolean => false },
    overlays: { send: (): 'shown' => 'shown' },
    now: (): number => 0,
    keyOf: (): string => '',
    refreshOpen: quiet,
    acknowledgeBag: quiet,
    closeDialogue: quiet,
    forgetMap: quiet,
  });
  return { events, said, hero: world.player.id };
}

function kill(hero: number, amount: number): WorldEvent {
  return { type: 'xp', hero, amount, reduced: null };
}

void test('a blow that kills a pack writes the rising experience at most twice, and still counts every kill', (): void => {
  const { events, said, hero } = bench();
  events.handle([kill(hero, 5), kill(hero, 7), kill(STRANGER, 100), kill(hero, 8), kill(hero, 1)]);
  assert.deepEqual(said.filter((line: string): boolean => line === 'gained').length, 4);
  assert.deepEqual(said.filter((line: string): boolean => line !== 'gained'), ['rise 5', 'rise 16']);
});

void test('one kill rises once, and the next frame starts its own count', (): void => {
  const { events, said, hero } = bench();
  events.handle([kill(hero, 5)]);
  events.handle([kill(hero, 6)]);
  assert.deepEqual(said, ['gained', 'rise 5', 'gained', 'rise 6']);
});

void test('experience earned before a level stays ahead of the level, and what follows comes after it', (): void => {
  const { events, said, hero } = bench();
  events.handle([kill(hero, 5), kill(hero, 7), { type: 'level_up', hero, level: 3 }, kill(hero, 2), kill(hero, 4)]);
  assert.deepEqual(said.filter((line: string): boolean => line !== 'gained'), ['rise 5', 'rise 7', 'level 3', 'rise 2', 'rise 4']);
});

void test('a blow that brings two levels writes no more often before its banner, which only the last level shows', (): void => {
  const { events, said, hero } = bench();
  events.handle([kill(hero, 5), kill(hero, 7), { type: 'level_up', hero, level: 3 }, kill(hero, 2), kill(hero, 4), { type: 'level_up', hero, level: 4 }, kill(hero, 1)]);
  assert.deepEqual(said.filter((line: string): boolean => line !== 'gained'), ['rise 5', 'rise 13', 'level 4', 'rise 1']);
});
