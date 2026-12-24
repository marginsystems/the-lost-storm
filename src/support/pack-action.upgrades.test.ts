import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_SUPPORTER_PACKS } from '../backend/supporter-api.ts';
import type { SupporterPack, SupporterUpgradePrices } from '../backend/supporter-api.ts';
import { packActionLabel, packPricing, upgradeCreditLine } from './pack-action.ts';

function packById(id: SupporterPack['id']): SupporterPack {
  const found: SupporterPack | undefined = FALLBACK_SUPPORTER_PACKS.find((pack: SupporterPack): boolean => pack.id === id);
  assert.ok(found !== undefined);
  return found;
}

void test('packPricing discounts higher tiers when upgradePrices are lower than full price', (): void => {
  const wayfarerUpgrades: SupporterUpgradePrices = { wayfarer: 0, stormkeeper: 1000, warden: 3000 };
  assert.deepEqual(packPricing(packById('wayfarer'), wayfarerUpgrades), { fullCents: 500, dueCents: 500, upgrade: false });
  assert.deepEqual(packPricing(packById('stormkeeper'), wayfarerUpgrades), { fullCents: 1500, dueCents: 1000, upgrade: true });
  assert.deepEqual(packPricing(packById('warden'), wayfarerUpgrades), { fullCents: 3500, dueCents: 3000, upgrade: true });

  const stormkeeperUpgrades: SupporterUpgradePrices = { wayfarer: 0, stormkeeper: 0, warden: 2000 };
  assert.deepEqual(packPricing(packById('stormkeeper'), stormkeeperUpgrades), { fullCents: 1500, dueCents: 1500, upgrade: false });
  assert.deepEqual(packPricing(packById('warden'), stormkeeperUpgrades), { fullCents: 3500, dueCents: 2000, upgrade: true });
});

void test('packPricing keeps normal full prices for guests, older servers, and non-discounted accounts', (): void => {
  const fullPrices: SupporterUpgradePrices = { wayfarer: 500, stormkeeper: 1500, warden: 3500 };
  for (const pack of FALLBACK_SUPPORTER_PACKS) {
    assert.deepEqual(packPricing(pack, null), { fullCents: pack.priceCents, dueCents: pack.priceCents, upgrade: false });
    assert.deepEqual(packPricing(pack, fullPrices), { fullCents: pack.priceCents, dueCents: pack.priceCents, upgrade: false });
  }
});

void test('packActionLabel shows upgrade wording with discounted price while preserving status labels', (): void => {
  const offer = { cents: 1000, currency: 'usd' } as const;
  assert.equal(packActionLabel('open', 'Stormkeeper', offer), 'Upgrade to Stormkeeper · $10');
  assert.equal(packActionLabel('loading', 'Stormkeeper', offer), 'Upgrade to Stormkeeper · $10');
  assert.equal(packActionLabel('waiting', 'Stormkeeper', offer), 'Upgrade to Stormkeeper · $10');
  assert.equal(packActionLabel('busy', 'Stormkeeper', offer), 'Opening Stripe…');
  assert.equal(packActionLabel('owned', 'Stormkeeper', offer), 'Yours, thank you');
  assert.equal(packActionLabel('soon', 'Stormkeeper', offer), 'Opening soon');
  assert.equal(packActionLabel('open', 'Stormkeeper', null), 'Support as Stormkeeper');
});

void test('upgradeCreditLine appears only when an upgrade discount is available', (): void => {
  assert.equal(upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, null, null), null);
  assert.equal(upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, 0, { wayfarer: 500, stormkeeper: 1500, warden: 3500 }), null);
  assert.equal(upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, 3500, { wayfarer: 0, stormkeeper: 0, warden: 0 }), null);
  assert.equal(
    upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, 500, { wayfarer: 0, stormkeeper: 1000, warden: 3000 }),
    'Your $5 already counts toward upgrading, so you only pay the difference.',
  );
  assert.equal(
    upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, 1500, { wayfarer: 0, stormkeeper: 0, warden: 2000 }),
    'Your $15 already counts toward upgrading, so you only pay the difference.',
  );
  assert.equal(
    upgradeCreditLine(FALLBACK_SUPPORTER_PACKS, null, { wayfarer: 0, stormkeeper: 1000, warden: 3000 }),
    'Your current pack counts toward upgrading, so you only pay the difference.',
  );
});
