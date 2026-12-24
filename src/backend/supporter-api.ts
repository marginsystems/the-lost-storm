import { isFields } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import { parseSupporterTier } from './api.ts';
import type { FetchFn, SupporterTier } from './api.ts';

export type SupporterOrderStatus = 'pending' | 'paid' | 'expired' | 'failed' | 'refunded';

export interface SupporterPack {
  readonly id: SupporterTier;
  readonly name: string;
  readonly priceCents: number;
  readonly currency: string;
  readonly summary: string;
  readonly perks: readonly string[];
}

export interface SupporterPacksPayload {
  readonly enabled: boolean;
  readonly testMode: boolean;
  readonly supporterCount: number;
  readonly packs: readonly SupporterPack[];
  readonly live: boolean;
}

export interface SupporterWallEntry {
  readonly displayName: string;
  readonly tier: SupporterTier;
  readonly avatarSeed: string;
  readonly since: string;
}

export interface SupporterWallPayload {
  readonly supporters: readonly SupporterWallEntry[];
  readonly totalSupporters: number;
  readonly live: boolean;
}

export interface SupporterOrderView {
  readonly id: string;
  readonly packId: SupporterTier;
  readonly status: SupporterOrderStatus;
  readonly amountCents: number;
  readonly currency: string;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

export type SupporterUpgradePrices = Readonly<Record<SupporterTier, number>>;

export interface SupporterMePayload {
  readonly kind: 'ok';
  readonly highestTier: SupporterTier | null;
  readonly showOnWall: boolean;
  readonly wallName: string | null;
  readonly canCheckout: boolean;
  readonly orders: readonly SupporterOrderView[];
  readonly paidCents: number | null;
  readonly upgradePrices: SupporterUpgradePrices | null;
}

export interface SupporterErrorResult {
  readonly kind: 'error';
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

export interface SupporterCheckoutOk {
  readonly kind: 'ok';
  readonly orderId: string;
  readonly sessionId: string;
  readonly url: string;
}

export interface SupporterConfirmOk {
  readonly kind: 'ok';
  readonly order: SupporterOrderView;
  readonly highestTier: SupporterTier | null;
}

export interface SupporterPrefsOk {
  readonly kind: 'ok';
  readonly highestTier: SupporterTier | null;
  readonly showOnWall: boolean;
  readonly wallName: string | null;
}

export interface SupporterPrefsInput {
  readonly token: string;
  readonly showOnWall: boolean;
  readonly wallName: string | null;
}

export interface SupporterCheckoutInput {
  readonly token: string;
  readonly packId: SupporterTier;
}

export interface SupporterConfirmInput {
  readonly token: string;
  readonly sessionId: string;
}

export interface SupporterApi {
  packs(signal?: AbortSignal): Promise<SupporterPacksPayload>;
  wall(limit?: number, signal?: AbortSignal): Promise<SupporterWallPayload>;
  me(token: string, signal?: AbortSignal): Promise<SupporterMePayload | SupporterErrorResult>;
  updatePreferences(input: SupporterPrefsInput): Promise<SupporterPrefsOk | SupporterErrorResult>;
  startCheckout(input: SupporterCheckoutInput): Promise<SupporterCheckoutOk | SupporterErrorResult>;
  confirmSession(input: SupporterConfirmInput): Promise<SupporterConfirmOk | SupporterErrorResult>;
}

export const FALLBACK_SUPPORTER_PACKS: readonly SupporterPack[] = [
  {
    id: 'wayfarer',
    name: 'Wayfarer',
    priceCents: 500,
    currency: 'usd',
    summary: 'Be seen as someone who keeps the servers running.',
    perks: [
      'Wayfarer crest beside your name in the Hideout and in chat',
      'Beta mark on your crest for good, never sold after the beta',
      'Crest on your hero profile and forum posts',
      "Optional place on the Supporter Wall and Patrons' Stone in the Hideout",
    ],
  },
  {
    id: 'stormkeeper',
    name: 'Stormkeeper',
    priceCents: 1500,
    currency: 'usd',
    summary: 'Bring the storm with you into the Hideout.',
    perks: [
      'Everything in Wayfarer, with the Stormkeeper crest',
      'Call the storm: an emote that brings lightning down beside you',
      'Storm-blue town portal, for you and for everyone who sees you arrive',
    ],
  },
  {
    id: 'warden',
    name: 'Warden Patron',
    priceCents: 3500,
    currency: 'usd',
    summary: 'Leave your name in the Hideout itself.',
    perks: [
      'Everything in Stormkeeper, with the Warden Patron crest',
      'Storm aura around your hero in the Hideout',
      "Your name gilded at the top of the Patrons' Stone in the Hideout, if you like",
    ],
  },
];

export const OFFLINE_PACKS_PAYLOAD: SupporterPacksPayload = {
  enabled: false,
  testMode: false,
  supporterCount: 0,
  packs: FALLBACK_SUPPORTER_PACKS,
  live: false,
};

const TIMEOUT_MS: number = 10_000;

function str(source: Fields, key: string): string | null {
  const value: unknown = source[key];
  return typeof value === 'string' ? value : null;
}

function optionalInt(source: Fields, key: string): number | null {
  const value: unknown = source[key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function int(source: Fields, key: string): number {
  return optionalInt(source, key) ?? 0;
}

function readUpgradePrices(raw: unknown): SupporterUpgradePrices | null {
  if (!isFields(raw)) return null;
  const wayfarer: number | null = optionalInt(raw, 'wayfarer');
  const stormkeeper: number | null = optionalInt(raw, 'stormkeeper');
  const warden: number | null = optionalInt(raw, 'warden');
  if (wayfarer === null || stormkeeper === null || warden === null) return null;
  return { wayfarer, stormkeeper, warden };
}

function readOrderStatus(raw: string | null): SupporterOrderStatus {
  if (raw === 'pending' || raw === 'paid' || raw === 'expired' || raw === 'failed' || raw === 'refunded') return raw;
  return 'pending';
}

const ISO_CURRENCY_RE: RegExp = /^[A-Za-z]{3}$/;

function readCurrency(raw: Record<string, unknown>): string | null {
  const value: string | null = str(raw, 'currency');
  if (value === null || !ISO_CURRENCY_RE.test(value)) return null;
  return value.toLowerCase();
}

function readPack(raw: unknown): SupporterPack | null {
  if (!isFields(raw)) return null;
  const id: SupporterTier | null = parseSupporterTier(raw['id']);
  const name: string | null = str(raw, 'name');
  const currency: string | null = readCurrency(raw);
  const summary: string | null = str(raw, 'summary');
  const priceCents: number = int(raw, 'priceCents');
  const rawPerks: unknown = raw['perks'];
  if (id === null || name === null || currency === null || summary === null || priceCents <= 0 || !Array.isArray(rawPerks)) return null;
  const perks: readonly string[] = rawPerks.filter((item: unknown): item is string => typeof item === 'string');
  return { id, name, priceCents, currency, summary, perks };
}

function readWallEntry(raw: unknown): SupporterWallEntry | null {
  if (!isFields(raw)) return null;
  const displayName: string | null = str(raw, 'displayName');
  const tier: SupporterTier | null = parseSupporterTier(raw['tier']);
  const avatarSeed: string | null = str(raw, 'avatarSeed');
  const since: string | null = str(raw, 'since');
  if (displayName === null || tier === null || avatarSeed === null || since === null) return null;
  return { displayName, tier, avatarSeed, since };
}

function readOrder(raw: unknown): SupporterOrderView | null {
  if (!isFields(raw)) return null;
  const id: string | null = str(raw, 'id');
  const packId: SupporterTier | null = parseSupporterTier(raw['packId']);
  const currency: string | null = readCurrency(raw);
  const createdAt: string | null = str(raw, 'createdAt');
  if (id === null || packId === null || currency === null || createdAt === null) return null;
  return {
    id,
    packId,
    status: readOrderStatus(str(raw, 'status')),
    amountCents: int(raw, 'amountCents'),
    currency,
    createdAt,
    paidAt: str(raw, 'paidAt'),
  };
}

function readError(status: number, body: unknown): SupporterErrorResult {
  if (isFields(body) && isFields(body['error'])) {
    return {
      kind: 'error',
      status,
      code: str(body['error'], 'code') ?? 'request_failed',
      message: str(body['error'], 'message') ?? 'Request could not be completed.',
    };
  }
  return {
    kind: 'error',
    status,
    code: 'request_failed',
    message: status === 0 ? 'Could not reach the supporter server right now.' : `Server answered ${status}.`,
  };
}

export function isSafeCheckoutUrl(url: string): boolean {
  try {
    const parsed: URL = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com' && parsed.username === '' && parsed.password === '';
  } catch {
    return false;
  }
}

async function callJson(fetchFn: FetchFn, url: string, init: RequestInit): Promise<{ readonly status: number; readonly body: unknown }> {
  try {
    const response: Response = await fetchFn(url, init);
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

export function formatPackPrice(cents: number, currency: string = 'usd'): string {
  const digits: number = cents % 100 === 0 ? 0 : 2;
  const code: string = ISO_CURRENCY_RE.test(currency) ? currency.toUpperCase() : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: digits,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(digits)}`;
  }
}

export function createSupporterApi(
  baseUrl: string,
  fetchFn: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
): SupporterApi {
  return {
    async packs(signal?: AbortSignal): Promise<SupporterPacksPayload> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/packs`, {
        method: 'GET',
        signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return OFFLINE_PACKS_PAYLOAD;
      const rawPacks: unknown = res.body['packs'];
      const packs: readonly SupporterPack[] = Array.isArray(rawPacks)
        ? rawPacks.map(readPack).filter((item: SupporterPack | null): item is SupporterPack => item !== null)
        : [];
      if (packs.length === 0) return OFFLINE_PACKS_PAYLOAD;
      return {
        enabled: res.body['enabled'] === true,
        testMode: res.body['testMode'] === true,
        supporterCount: int(res.body, 'supporterCount'),
        packs,
        live: true,
      };
    },

    async wall(limit: number = 100, signal?: AbortSignal): Promise<SupporterWallPayload> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/wall?limit=${encodeURIComponent(String(limit))}`, {
        method: 'GET',
        signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return { supporters: [], totalSupporters: 0, live: false };
      const raw: unknown = res.body['supporters'];
      const supporters: readonly SupporterWallEntry[] = Array.isArray(raw)
        ? raw.map(readWallEntry).filter((item: SupporterWallEntry | null): item is SupporterWallEntry => item !== null)
        : [];
      return { supporters, totalSupporters: int(res.body, 'totalSupporters'), live: true };
    },

    async me(token: string, signal?: AbortSignal): Promise<SupporterMePayload | SupporterErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return readError(res.status, res.body);
      const rawOrders: unknown = res.body['orders'];
      const orders: readonly SupporterOrderView[] = Array.isArray(rawOrders)
        ? rawOrders.map(readOrder).filter((item: SupporterOrderView | null): item is SupporterOrderView => item !== null)
        : [];
      return {
        kind: 'ok',
        highestTier: parseSupporterTier(res.body['highestTier']),
        showOnWall: res.body['showOnWall'] === true,
        wallName: str(res.body, 'wallName'),
        canCheckout: res.body['canCheckout'] === true,
        orders,
        paidCents: optionalInt(res.body, 'paidCents'),
        upgradePrices: readUpgradePrices(res.body['upgradePrices']),
      };
    },

    async updatePreferences(input: SupporterPrefsInput): Promise<SupporterPrefsOk | SupporterErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/me`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${input.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ showOnWall: input.showOnWall, wallName: input.wallName }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return readError(res.status, res.body);
      return {
        kind: 'ok',
        highestTier: parseSupporterTier(res.body['highestTier']),
        showOnWall: res.body['showOnWall'] === true,
        wallName: str(res.body, 'wallName'),
      };
    },

    async startCheckout(input: SupporterCheckoutInput): Promise<SupporterCheckoutOk | SupporterErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${input.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId: input.packId }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 201 || !isFields(res.body)) return readError(res.status, res.body);
      const orderId: string | null = str(res.body, 'orderId');
      const sessionId: string | null = str(res.body, 'sessionId');
      const url: string | null = str(res.body, 'url');
      if (orderId === null || sessionId === null || url === null || !isSafeCheckoutUrl(url)) {
        return { kind: 'error', status: res.status, code: 'invalid_checkout', message: 'Stripe returned an invalid checkout link.' };
      }
      return { kind: 'ok', orderId, sessionId, url };
    },

    async confirmSession(input: SupporterConfirmInput): Promise<SupporterConfirmOk | SupporterErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/supporters/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${input.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: input.sessionId }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return readError(res.status, res.body);
      const order: SupporterOrderView | null = readOrder(res.body['order']);
      if (order === null) {
        return { kind: 'error', status: res.status, code: 'invalid_confirm', message: 'Could not read the confirmed supporter order.' };
      }
      return {
        kind: 'ok',
        order,
        highestTier: parseSupporterTier(res.body['highestTier']),
      };
    },
  };
}
