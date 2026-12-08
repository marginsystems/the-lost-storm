import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, type HeroAppearance } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import { heroRig } from '../../sim/hero.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { zoneCharacterNeeds, type CharacterNeeds } from '../../sim/wear.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import type { CreatorDraft } from './character-creator-model.ts';
import { createHeroSelection, type HeroSelection } from './hero-selection.ts';

void test('the creator keeps the base rig visible when the optional Mage download fails and can retry', async (): Promise<void> => {
  const content = loadContent();
  const world: World = createWorld(content, { now: 0, seed: 1, save: null, hero: 'woman' });
  const base: string = heroRig(content, 'woman');
  const available: Set<string> = new Set([base]);
  let attempts: number = 0;
  const selection: HeroSelection = createHeroSelection({
    content, chosen: 'woman',
    standing: (): PlayerState => world.player,
    entered: (): boolean => false,
    keep: (): void => undefined,
    send: (): void => undefined,
    restage: (): void => undefined,
    settled: (): Promise<void> => Promise.resolve(),
    needs: (id: string, appearance?: HeroAppearance): CharacterNeeds =>
      zoneCharacterNeeds(content, world.zone, world.player.equipped, id, null, appearance),
    load(needs: CharacterNeeds): Promise<void> {
      if (needs.rigs.has(MAGE_RIG)) {
        attempts += 1;
        if (attempts > 1) available.add(MAGE_RIG);
      }
      return Promise.resolve();
    },
    hasRig: (rig: string): boolean => available.has(rig),
  });
  const mage: CreatorDraft = { frame: 'woman', appearance: { ...DEFAULT_APPEARANCE, mageLook: 'ember' } };
  const first: Promise<boolean> | null = selection.creator.preview(mage);
  assert.equal(selection.look().rig, base);
  assert.equal(await first, false);
  assert.equal(selection.look().rig, base);

  assert.equal(await selection.creator.preview(mage), true);
  assert.equal(selection.look().rig, MAGE_RIG);
  assert.equal(selection.creator.preview({ frame: 'woman', appearance: DEFAULT_APPEARANCE }), null);
  assert.equal(selection.look().rig, MAGE_RIG);
  assert.equal(attempts, 2);
});
