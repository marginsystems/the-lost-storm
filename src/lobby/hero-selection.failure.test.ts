import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { createHeroSelection, type HeroSelection } from './hero-selection.ts';

function selectionWith(failing: boolean): { readonly selection: HeroSelection; readonly restaged: () => number } {
  const content = loadContent();
  const world: World = createWorld(content, { now: 0, seed: 1, save: null, hero: 'man' });
  let restages: number = 0;
  const selection: HeroSelection = createHeroSelection({
    content, chosen: 'man',
    standing: (): PlayerState => world.player,
    entered: (): boolean => false,
    keep: (): void => undefined,
    send: (): void => undefined,
    restage: (): void => { restages += 1; },
    ahead: (): void => undefined,
    settled: (): Promise<void> => Promise.resolve(),
    needs: (): CharacterNeeds => ({ rigs: new Set<string>(), wearables: new Set<string>(), attachments: new Set<string>() }),
    load: (): Promise<void> => (failing ? Promise.reject(new Error('download failed')) : Promise.resolve()),
  });
  return { selection, restaged: (): number => restages };
}

void test('the creator preview reports a failed body download so the creator can say so', async (): Promise<void> => {
  const { selection } = selectionWith(true);
  assert.equal(await selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE }), false);
});

void test('the creator preview restages once the body has loaded', async (): Promise<void> => {
  const { selection, restaged } = selectionWith(false);
  const before: number = restaged();
  assert.equal(await selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE }), true);
  assert.ok(restaged() >= before + 2);
});
