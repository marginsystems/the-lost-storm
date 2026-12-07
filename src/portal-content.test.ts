import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, readAppearance, type HeroAppearance } from '../sim/appearance.ts';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import { heroRig } from '../sim/hero.ts';
import { MAGE_RIG } from '../sim/mage-looks.ts';
import { appearanceRig, zoneCharacterNeeds, type CharacterNeeds } from '../sim/wear.ts';
import { must } from '../test/support.ts';
import { contentForMode, CRAZYGAMES_MODE } from './portal-content.ts';

void test('CrazyGames uses the Traveller while retaining the saved Mage look for builds that ship it', (): void => {
  const content: Content = loadContent();
  const portal: Content = contentForMode(content, CRAZYGAMES_MODE);
  const base: string = heroRig(portal, 'woman');
  const appearance: HeroAppearance = { ...DEFAULT_APPEARANCE, mageLook: 'ember', mageMotion: true };
  const zone = must(portal.zones.get(portal.world.opening ?? ''), 'opening zone');
  const needs: CharacterNeeds = zoneCharacterNeeds(portal, zone, null, 'woman', null, appearance);
  assert.equal(portal.rigs.has(MAGE_RIG), false);
  assert.equal(appearanceRig(portal, base, appearance), base);
  assert.equal(needs.rigs.has(MAGE_RIG), false);
  assert.deepEqual(readAppearance(appearance, 'woman'), appearance);
  assert.equal(contentForMode(content, 'production'), content);
  assert.equal(appearanceRig(content, base, appearance), MAGE_RIG);
});
