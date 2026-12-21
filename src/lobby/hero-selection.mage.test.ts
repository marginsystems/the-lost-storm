import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, type HeroAppearance } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { zoneCharacterNeeds, type CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { createHeroSelection, type HeroSelection } from './hero-selection.ts';

void test('the creator shows the Woman as the Mage from the first frame, with or without a chosen look', async (): Promise<void> => {
  const content = loadContent();
  const world: World = createWorld(content, { now: 0, seed: 1, save: null, hero: 'woman' });
  const loaded: Set<string> = new Set<string>();
  const selection: HeroSelection = createHeroSelection({
    content, chosen: 'woman',
    standing: (): PlayerState => world.player,
    entered: (): boolean => false,
    keep: (): void => undefined,
    send: (): void => undefined,
    restage: (): void => undefined,
    ahead: (): void => undefined,
    settled: (): Promise<void> => Promise.resolve(),
    needs: (id: string, appearance?: HeroAppearance): CharacterNeeds =>
      zoneCharacterNeeds(content, world.zone, world.player.equipped, id, null, appearance),
    load(needs: CharacterNeeds): Promise<void> {
      for (const rig of needs.rigs) loaded.add(rig);
      return Promise.resolve();
    },
  });
  assert.equal(selection.look().rig, MAGE_RIG);
  const first = selection.creator.preview({ frame: 'woman', appearance: { ...DEFAULT_APPEARANCE, mageLook: 'ember' } });
  assert.equal(selection.look().rig, MAGE_RIG);
  const second = selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE });
  assert.equal(selection.look().rig, MAGE_RIG);
  assert.equal([...loaded].every((rig: string): boolean => rig === MAGE_RIG || !content.player.heroes.some((hero): boolean => hero.rig === rig)), true);
  assert.equal(await first, true);
  assert.equal(await second, true);
});
