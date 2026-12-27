import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import { must } from '../../test/support.ts';
import { gearOptions } from '../hud/try-on-gear.ts';
import { fitGear, fittingLooks } from './gear-try-on.ts';

const content = loadContent();

for (const hero of ['man', 'woman']) {
  void test(`a ${hero} tries the Millwheel and a helm over the same custom appearance and clothes`, (): void => {
    const world = createWorld(content, { seed: 5, save: null });
    const player = world.player;
    player.hero = hero;
    player.appearance = { ...DEFAULT_APPEARANCE, hairStyle: 1 };
    const item = { level: 1, rarity: 'common', affixes: [], ledger: null };
    player.inventory[0] = { ...item, base: 'the_millwheel', uid: 10 };
    player.inventory[1] = { ...item, base: 'iron_helm', uid: 11 };
    player.equipped.chest = { ...item, base: 'drowned_leathers', uid: 12 };
    player.equipped.weapon = null;
    player.equipped.head = null;
    const options = gearOptions(world);
    const [before, trial] = fittingLooks(content, player, must(options[0], 'weapon'));
    assert.ok(before && trial);
    assert.equal(before.held.includes('millwheel'), false);
    assert.ok(trial.held.includes('millwheel'));
    assert.deepEqual(before.wearables, trial.wearables);
    if (hero === 'man') assert.ok(trial.wearables.includes('hair_cropped'));
    const [, helmet] = fittingLooks(content, player, must(options[1], 'helm'));
    assert.ok(helmet !== undefined);
    assert.ok(helmet.wearables.includes(hero === 'man' ? 'field_iron_helm' : 'mage_iron_helm'));
    assert.ok(helmet.wearables.includes(hero === 'man' ? 'leather_vest' : 'mage_drowned_leathers'));
    assert.equal(player.equipped.weapon, null);
    assert.equal(player.equipped.head, null);
  });
}

void test('both outfits fit at every turn even when one weapon extends past the wearer', (): void => {
  const bounds = new Box3(new Vector3(-0.5, -0.05, -0.4), new Vector3(1.7, 1.95, 1.15));
  const frame = fitGear(bounds);
  const point = new Vector3();
  for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 16) {
    for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) {
      point.set(x, bounds.max.y, z).sub(frame.center).applyAxisAngle(new Vector3(0, 1, 0), angle);
      assert.ok(Math.abs(point.x) < frame.height / 2 * 8 / 9 && Math.abs(point.y) < frame.height / 2);
    }
  }
});
