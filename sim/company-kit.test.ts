import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made, played, roundTrip } from '../test/save-support.ts';
import { must } from '../test/support.ts';
import { changeCompanyGear, COMPANY_SLOTS, companySlot } from './company.ts';
import { companyOutfit } from './company-kit.ts';

void test('each Echo starts dressed with five common pieces that cannot be taken', (): void => {
  const world = played();
  const before = roundTrip(world);
  const weapons = new Set<string>();
  for (const [member, echo] of world.player.company.entries()) {
    const outfit = companyOutfit(echo);
    assert.equal(Object.values(outfit).filter(Boolean).length, 5);
    weapons.add(must(outfit.weapon, 'weapon').base);
    for (const slot of COMPANY_SLOTS) {
      const item = must(outfit[slot], slot);
      assert.equal(companySlot(world.content, item), slot);
      assert.equal(item.rarity, 'common');
      changeCompanyGear(world, { type: 'company_gear', member, action: 'return', uid: item.uid });
    }
  }
  assert.equal(weapons.size, 4);
  assert.deepEqual(roundTrip(world), before);
});

void test('trousers and boots persist, legacy charms can only return to the bag', (): void => {
  const world = played();
  const echo = must(world.player.company[0], 'Ash');
  const charm = made('gale_charm', 'common', 601);
  echo.gear.charm = charm;
  for (const item of [made('traveller_trousers', 'common', 602), made('strider_boots', 'common', 603)]) {
    world.player.inventory[1] = item;
    changeCompanyGear(world, { type: 'company_gear', member: 0, action: 'wear', uid: item.uid });
    assert.equal(world.player.inventory[1], null);
  }
  assert.deepEqual(roundTrip(world).company[0]?.gear, echo.gear);
  changeCompanyGear(world, { type: 'company_gear', member: 0, action: 'return', uid: charm.uid });
  changeCompanyGear(world, { type: 'company_gear', member: 0, action: 'wear', uid: charm.uid });
  assert.equal(echo.gear.charm, null);
  assert.ok(world.player.inventory.includes(charm));
});
