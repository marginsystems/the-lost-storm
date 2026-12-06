import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { DEFAULT_APPEARANCE, type HeroAppearance } from '../../sim/appearance.ts';
import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { HeroStanding } from '../../sim/hero.ts';
import { emptyEquipment } from '../../sim/items.ts';
import { canEnter } from './hero-choice.ts';
import { createHeroPick } from './hero-pick.ts';
import type { HeroPick } from './hero-pick.ts';

const content: Content = loadContent();

interface Probe {
  readonly pick: HeroPick;
  readonly kept: string[];
  readonly appearances: (HeroAppearance | undefined)[];
  readonly loaded: string[];
  restaged: number;
  entered: boolean;
}

function probe(chosen: string | null): Probe {
  const standing: HeroStanding = { level: 1, xp: 0, equipped: emptyEquipment() };
  const made: Probe = {
    kept: [],
    appearances: [],
    loaded: [],
    restaged: 0,
    entered: false,
    pick: createHeroPick({
      content,
      chosen,
      standing: (): HeroStanding => standing,
      entered: (): boolean => made.entered,
      load: (id: string): Promise<void> => {
        made.loaded.push(id);
        return Promise.resolve();
      },
      keep(id: string, appearance?: HeroAppearance): void {
        made.kept.push(id);
        made.appearances.push(appearance);
      },
      restage: (): void => {
        made.restaged += 1;
      },
      settled: (): Promise<void> => Promise.resolve(),
    }),
  };
  return made;
}

void test('a new character stands as the first hero, ready to enter, and names are drawn for either until a hero is picked', async (): Promise<void> => {
  const made: Probe = probe(null);
  const first: string = content.player.hero.id;
  assert.equal(made.pick.chosen, first);
  assert.deepEqual(made.pick.look(), { equipped: emptyEquipment(), rig: heroRig(content, first) });
  assert.equal(canEnter(made.pick.choice()), true);
  assert.equal(made.pick.body(), null);
  assert.deepEqual(made.kept, []);
  await made.pick.preview('woman');
  assert.deepEqual(made.pick.look(), { equipped: emptyEquipment(), rig: heroRig(content, 'woman') });
  await made.pick.preview(null);
  assert.equal(made.pick.look().rig, heroRig(content, first));
  await made.pick.choose('woman');
  assert.equal(made.pick.chosen, 'woman');
  assert.deepEqual(made.kept, ['woman']);
  assert.equal(made.pick.body(), 'woman');
  assert.equal(made.pick.look().rig, heroRig(content, 'woman'));
  await made.pick.choose('man');
  assert.deepEqual(made.kept, ['woman', 'man']);
  assert.ok(made.restaged > 0);
});

void test('after the first entry neither a pick nor a preview changes who woke', async (): Promise<void> => {
  const made: Probe = probe('woman');
  made.entered = true;
  await made.pick.choose('man');
  await made.pick.preview('man');
  assert.equal(made.pick.chosen, 'woman');
  assert.deepEqual(made.kept, []);
  assert.deepEqual(made.loaded, []);
  assert.equal(made.pick.look().rig, heroRig(content, 'woman'));
  assert.deepEqual(made.pick.choice(), { kind: 'fixed', id: 'woman', name: 'Woman' });
});

void test('confirming a fresh appearance keeps the body and appearance together even on the current body', async (): Promise<void> => {
  const made: Probe = probe('woman');
  const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, physique: 78 };
  await made.pick.choose('woman', appearance);
  await made.pick.choose('man', appearance);
  assert.deepEqual(made.kept, ['woman', 'man']);
  assert.deepEqual(made.appearances, [appearance, appearance]);
  assert.deepEqual(made.loaded, ['man']);
  made.entered = true;
  await made.pick.choose('woman', appearance);
  await made.pick.choose('man', DEFAULT_APPEARANCE);
  assert.deepEqual(made.kept, ['woman', 'man']);
});
