import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSupporterApi, FALLBACK_SUPPORTER_PACKS } from './supporter-api.ts';

function meApi(body: Record<string, unknown>): ReturnType<typeof createSupporterApi> {
  return createSupporterApi('https://theloststorm.com', (): Promise<Response> =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 })),
  );
}

void test('supporter API parses paidCents and upgradePrices on /v1/supporters/me', async (): Promise<void> => {
  const api = meApi({
    highestTier: 'wayfarer',
    showOnWall: false,
    wallName: null,
    canCheckout: true,
    orders: [],
    paidCents: 500,
    upgradePrices: { wayfarer: 0, stormkeeper: 1000, warden: 3000 },
  });
  const res = await api.me('tok');
  assert.equal(res.kind, 'ok');
  assert.equal(res.paidCents, 500);
  assert.deepEqual(res.upgradePrices, { wayfarer: 0, stormkeeper: 1000, warden: 3000 });
});

void test('supporter API stays backwards-compatible when older servers omit paidCents and upgradePrices', async (): Promise<void> => {
  const api = meApi({
    highestTier: 'stormkeeper',
    showOnWall: true,
    wallName: 'Ash',
    canCheckout: true,
    orders: [],
  });
  const res = await api.me('tok');
  assert.equal(res.kind, 'ok');
  assert.equal(res.paidCents, null);
  assert.equal(res.upgradePrices, null);
});

void test('supporter API rejects malformed paidCents and partial or invalid upgradePrices as null', async (): Promise<void> => {
  const badPaidResults = await Promise.all(
    [-1, 5.5, '500', null, {}].map((badPaid: unknown) =>
      meApi({
        highestTier: 'wayfarer',
        showOnWall: false,
        wallName: null,
        canCheckout: true,
        orders: [],
        paidCents: badPaid,
        upgradePrices: { wayfarer: 0, stormkeeper: 1000, warden: 3000 },
      }).me('tok'),
    ),
  );
  for (const res of badPaidResults) {
    assert.equal(res.kind, 'ok');
    assert.equal(res.paidCents, null);
  }

  const badPriceCases: readonly unknown[] = [
    null,
    [],
    {},
    { wayfarer: 0, stormkeeper: 1000 },
    { wayfarer: -1, stormkeeper: 1000, warden: 3000 },
    { wayfarer: 0, stormkeeper: 10.5, warden: 3000 },
    { wayfarer: 0, stormkeeper: '1000', warden: 3000 },
  ];
  const badPriceResults = await Promise.all(
    badPriceCases.map((badPrices: unknown) =>
      meApi({
        highestTier: 'wayfarer',
        showOnWall: false,
        wallName: null,
        canCheckout: true,
        orders: [],
        paidCents: 0,
        upgradePrices: badPrices,
      }).me('tok'),
    ),
  );
  for (const res of badPriceResults) {
    assert.equal(res.kind, 'ok');
    assert.equal(res.paidCents, 0);
    assert.equal(res.upgradePrices, null);
  }
});

void test('fallback supporter pack copy reflects all tiers on the Patrons Stone and gilded Warden names', (): void => {
  const wayfarer = FALLBACK_SUPPORTER_PACKS.find((pack): boolean => pack.id === 'wayfarer');
  const warden = FALLBACK_SUPPORTER_PACKS.find((pack): boolean => pack.id === 'warden');
  assert.equal(wayfarer?.perks.at(-1), "Optional place on the Supporter Wall and Patrons' Stone in the Hideout");
  assert.equal(warden?.perks.at(-1), "Your name gilded at the top of the Patrons' Stone in the Hideout, if you like");
});
