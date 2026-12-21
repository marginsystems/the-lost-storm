import { isFields } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import { parseSupporterTier, SIGNED_OUT } from '../backend/api.ts';
import type { AccountKind, FetchFn, SupporterTier } from '../backend/api.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { SAVE_KEY } from '../backend/local.ts';
import { createBrowserStore } from '../storage.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { parseSyncRecord, serializeSyncRecord, SYNC_KEY } from '../backend/sync-record.ts';
import type { SyncRecord } from '../backend/sync-record.ts';
import { GUEST_AVATAR_SEED } from './pixel-avatar.ts';
import { clearSiteAuthCache, readSiteAuthCache, writeSiteAuthCache } from './site-auth-cache.ts';
import type { CachedSiteAuth } from './site-auth-cache.ts';

export interface SiteCharacter {
  readonly id: string;
  readonly name: string;
  readonly hero: string | null;
  readonly level: number;
  readonly furthest: string;
}

export interface SiteProviders {
  readonly googleClientId: string | null;
  readonly emailSiteKey: string | null;
}

export interface SiteAuthState {
  readonly status: 'loading' | 'ready' | 'offline';
  readonly probing: boolean;
  readonly serverUrl: string | null;
  readonly signedIn: boolean;
  readonly kind: AccountKind;
  readonly accountId: string | null;
  readonly token: string | null;
  readonly displayName: string;
  readonly username: string | null;
  readonly supporterTier: SupporterTier | null;
  readonly pixelSeed: string;
  readonly characters: readonly SiteCharacter[];
  readonly providers: SiteProviders;
}

export type SiteAuthListener = (state: SiteAuthState) => void;

export type SiteEmailStart =
  | { readonly kind: 'sent'; readonly resendAfterMs: number }
  | { readonly kind: 'invalid-email' }
  | { readonly kind: 'bot-check' }
  | { readonly kind: 'wait'; readonly afterMs: number | null }
  | { readonly kind: 'failed' };

export type SiteEmailVerify =
  | { readonly kind: 'ok' }
  | { readonly kind: 'wrong'; readonly attemptsLeft: number }
  | { readonly kind: 'expired' }
  | { readonly kind: 'locked' }
  | { readonly kind: 'wait'; readonly afterMs: number | null }
  | { readonly kind: 'failed' };

export type SiteSignOutOutcome = 'ok' | 'unsynced';

export interface SiteAuthController {
  snapshot(): SiteAuthState;
  subscribe(listener: SiteAuthListener): () => void;
  refresh(): Promise<SiteAuthState>;
  signInWithGoogleToken(accessToken: string): Promise<boolean>;
  startEmail(email: string, turnstileToken: string): Promise<SiteEmailStart>;
  verifyEmail(email: string, code: string): Promise<SiteEmailVerify>;
  signOut(): Promise<SiteSignOutOutcome>;
}

const TIMEOUT_MS: number = 8000;
const SIGN_IN_TIMEOUT_MS: number = 25_000;
const NO_PROVIDERS: SiteProviders = { googleClientId: null, emailSiteKey: null };

function textField(source: Fields, key: string): string | null {
  const value: unknown = source[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function intField(source: Fields, key: string): number | null {
  const value: unknown = source[key];
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function readProviders(raw: unknown): SiteProviders {
  if (!isFields(raw)) return NO_PROVIDERS;
  const google: unknown = raw['google'];
  const email: unknown = raw['email'];
  const googleClientId: string | null = isFields(google) ? textField(google, 'clientId') : null;
  const emailSiteKey: string | null = isFields(email) ? textField(email, 'turnstileSiteKey') : null;
  return { googleClientId, emailSiteKey };
}

function readKind(value: unknown): AccountKind | null {
  if (value === 'guest' || value === 'google' || value === 'email') return value;
  return null;
}

function readCharacters(raw: unknown): { readonly characters: readonly SiteCharacter[]; readonly username: string | null } {
  if (!isFields(raw) || !Array.isArray(raw['characters'])) return { characters: [], username: null };
  const characters: SiteCharacter[] = [];
  for (const item of raw['characters']) {
    if (!isFields(item)) continue;
    const id: string | null = textField(item, 'id');
    const name: string | null = textField(item, 'name');
    const level: number | null = intField(item, 'level');
    if (id === null || name === null || level === null || level < 1) continue;
    characters.push({
      id,
      name,
      hero: textField(item, 'hero'),
      level,
      furthest: textField(item, 'furthest') ?? '',
    });
  }
  return { characters, username: textField(raw, 'username') };
}

async function readJson(fetchFn: FetchFn, url: string, init: RequestInit): Promise<{ readonly status: number; readonly retryAfterMs: number | null; readonly body: unknown } | null> {
  try {
    const response: Response = await fetchFn(url, init);
    const retry: string | null = response.headers.get('retry-after');
    const retrySeconds: number = retry !== null && /^\d+$/.test(retry) ? Number(retry) : -1;
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, retryAfterMs: retrySeconds >= 0 ? retrySeconds * 1000 : null, body };
  } catch {
    return null;
  }
}

function errorCode(body: unknown): string {
  if (!isFields(body)) return '';
  const error: unknown = body['error'];
  return isFields(error) ? (textField(error, 'code') ?? '') : '';
}

function authHeaders(token: string): Readonly<Record<string, string>> {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

export function createSiteAuth(rawServerUrl: string | undefined, store: KeyValueStore = createBrowserStore(), fetchFn: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init)): SiteAuthController {
  const parsed: ServerUrl = readServerUrl(rawServerUrl);
  const serverUrl: string | null = parsed.kind === 'ok' ? parsed.url : null;
  const listeners: Set<SiteAuthListener> = new Set<SiteAuthListener>();
  const initialRecord: SyncRecord | null = serverUrl === null ? null : parseSyncRecord(store.read(SYNC_KEY), serverUrl);
  const initialCache: CachedSiteAuth | null =
    serverUrl !== null && initialRecord !== null ? readSiteAuthCache(store, serverUrl, initialRecord.accountId) : null;
  let state: SiteAuthState =
    initialCache !== null && initialRecord !== null
      ? {
          status: 'loading',
          probing: true,
          serverUrl,
          signedIn: true,
          kind: initialCache.kind,
          accountId: initialCache.accountId,
          token: initialRecord.token,
          displayName: initialCache.displayName,
          username: initialCache.username,
          supporterTier: initialCache.supporterTier,
          pixelSeed: initialCache.pixelSeed,
          characters: initialCache.characters,
          providers: NO_PROVIDERS,
        }
      : {
          status: serverUrl === null ? 'offline' : 'loading',
          probing: initialRecord !== null,
          serverUrl,
          signedIn: false,
          kind: 'guest',
          accountId: initialRecord?.accountId ?? null,
          token: initialRecord?.token ?? null,
          displayName: 'Guest',
          username: null,
          supporterTier: null,
          pixelSeed: initialRecord !== null ? initialRecord.accountId : GUEST_AVATAR_SEED,
          characters: [],
          providers: NO_PROVIDERS,
        };

  const emit = (next: SiteAuthState): SiteAuthState => {
    state = next;
    for (const listener of listeners) listener(state);
    return state;
  };

  const heldRecord = (): SyncRecord | null => (serverUrl === null ? null : parseSyncRecord(store.read(SYNC_KEY), serverUrl));

  let tokenExpired: boolean = false;

  const ensureGuestRecord = async (): Promise<SyncRecord | null> => {
    if (serverUrl === null) return null;
    const existing: SyncRecord | null = heldRecord();
    if (existing !== null && !tokenExpired) return existing;
    const created = await readJson(fetchFn, `${serverUrl}/v1/guest`, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (created === null || created.status < 200 || created.status >= 300 || !isFields(created.body)) return null;
    const accountId: string | null = textField(created.body, 'accountId');
    const token: string | null = textField(created.body, 'token');
    if (accountId === null || token === null) return null;
    const record: SyncRecord = {
      serverUrl,
      accountId,
      token,
      revision: 0,
      updatedAt: null,
      savedAt: existing !== null && existing.pending ? existing.savedAt : null,
      pending: existing?.pending ?? false,
      overwriteCloud: existing?.overwriteCloud ?? false,
    };
    tokenExpired = false;
    store.write(SYNC_KEY, serializeSyncRecord(record));
    return record;
  };

  const adoptSession = (held: SyncRecord, body: unknown): boolean => {
    if (!isFields(body)) return false;
    const accountId: string | null = textField(body, 'accountId');
    const token: string | null = textField(body, 'token');
    if (accountId === null || token === null) return false;
    const next: SyncRecord =
      accountId === held.accountId
        ? { ...held, token }
        : {
            serverUrl: held.serverUrl,
            accountId,
            token,
            revision: 0,
            updatedAt: null,
            savedAt: held.pending ? held.savedAt : null,
            pending: held.pending,
            overwriteCloud: false,
          };
    return store.write(SYNC_KEY, serializeSyncRecord(next));
  };

  let refreshSeq: number = 0;

  const refresh = async (): Promise<SiteAuthState> => {
    const seq: number = ++refreshSeq;
    if (serverUrl === null) return emit({ ...state, status: 'offline', probing: false });
    const providersRes = await readJson(fetchFn, `${serverUrl}/v1/auth/providers`, { method: 'GET', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (seq !== refreshSeq) return state;
    const providers: SiteProviders = providersRes !== null && providersRes.status === 200 ? readProviders(providersRes.body) : NO_PROVIDERS;
    const record: SyncRecord | null = heldRecord();
    if (record === null) {
      clearSiteAuthCache(store);
      return emit({
        status: providersRes === null ? 'offline' : 'ready',
        probing: false,
        serverUrl,
        signedIn: false,
        kind: 'guest',
        accountId: null,
        token: null,
        displayName: 'Guest',
        username: null,
        supporterTier: null,
        pixelSeed: GUEST_AVATAR_SEED,
        characters: [],
        providers,
      });
    }
    const [meRes, charsRes] = await Promise.all([
      readJson(fetchFn, `${serverUrl}/v1/me`, { method: 'GET', headers: { Authorization: `Bearer ${record.token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) }),
      readJson(fetchFn, `${serverUrl}/v1/characters`, { method: 'GET', headers: { Authorization: `Bearer ${record.token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    ]);
    if (seq !== refreshSeq) return state;
    if (meRes !== null && meRes.status === 401) {
      const current: SyncRecord | null = heldRecord();
      if (current !== null && current.token !== record.token) return refresh();
      if (current === null) {
        tokenExpired = false;
      } else if (!current.pending && !current.overwriteCloud) {
        tokenExpired = false;
        store.remove(SYNC_KEY);
        if (errorCode(meRes.body) === SIGNED_OUT) store.remove(SAVE_KEY);
      } else {
        tokenExpired = true;
      }
      clearSiteAuthCache(store);
      return emit({
        status: 'ready',
        probing: false,
        serverUrl,
        signedIn: false,
        kind: 'guest',
        accountId: null,
        token: null,
        displayName: 'Guest',
        username: null,
        supporterTier: null,
        pixelSeed: GUEST_AVATAR_SEED,
        characters: [],
        providers,
      });
    }
    if (meRes === null || meRes.status < 200 || meRes.status >= 300 || !isFields(meRes.body)) {
      return emit({
        ...state,
        status: meRes === null ? 'offline' : state.status === 'loading' ? 'ready' : state.status,
        probing: false,
        providers,
      });
    }
    tokenExpired = false;
    const kind: AccountKind = readKind(meRes.body['kind']) ?? 'guest';
    const accountId: string = textField(meRes.body, 'accountId') ?? record.accountId;
    const profileName: string | null = textField(meRes.body, 'name');
    const meUsername: string | null = textField(meRes.body, 'username');
    const supporterTier: SupporterTier | null = parseSupporterTier(meRes.body['supporterTier']);
    const sameAccount: boolean = state.signedIn && state.accountId === accountId;
    const parsedChars = charsRes !== null && charsRes.status === 200 ? readCharacters(charsRes.body) : null;
    const characters: readonly SiteCharacter[] =
      parsedChars !== null ? parsedChars.characters : sameAccount ? state.characters : [];
    const username: string | null =
      meUsername ?? (parsedChars !== null ? parsedChars.username : sameAccount ? state.username : null);
    const signedIn: boolean = kind !== 'guest';
    const displayName: string = username ?? characters[0]?.name ?? profileName ?? (signedIn ? 'Account' : 'Guest');
    const pixelSeed: string = signedIn ? accountId : GUEST_AVATAR_SEED;
    const resolvedTier: SupporterTier | null = signedIn ? supporterTier : null;
    if (signedIn) {
      writeSiteAuthCache(store, {
        serverUrl,
        accountId,
        kind,
        displayName,
        username,
        supporterTier: resolvedTier,
        pixelSeed,
        characters,
      });
    } else {
      clearSiteAuthCache(store);
    }
    return emit({
      status: 'ready',
      probing: false,
      serverUrl,
      signedIn,
      kind,
      accountId,
      token: record.token,
      displayName,
      username,
      supporterTier: resolvedTier,
      pixelSeed,
      characters,
      providers,
    });
  };

  return {
    snapshot(): SiteAuthState {
      return state;
    },
    subscribe(listener: SiteAuthListener): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    refresh,
    async signInWithGoogleToken(accessToken: string): Promise<boolean> {
      if (serverUrl === null) return false;
      const record: SyncRecord | null = await ensureGuestRecord();
      if (record === null) return false;
      const res = await readJson(fetchFn, `${serverUrl}/v1/auth/google`, {
        method: 'POST',
        headers: authHeaders(record.token),
        body: JSON.stringify({ accessToken }),
        signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
      });
      if (res === null || res.status < 200 || res.status >= 300) return false;
      if (!adoptSession(record, res.body)) return false;
      await refresh();
      return true;
    },
    async startEmail(email: string, turnstileToken: string): Promise<SiteEmailStart> {
      if (serverUrl === null) return { kind: 'failed' };
      const record: SyncRecord | null = await ensureGuestRecord();
      if (record === null) return { kind: 'failed' };
      const res = await readJson(fetchFn, `${serverUrl}/v1/auth/email/start`, {
        method: 'POST',
        headers: authHeaders(record.token),
        body: JSON.stringify({ email, turnstileToken }),
        signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
      });
      if (res === null) return { kind: 'failed' };
      if (res.status >= 200 && res.status < 300) {
        const resendSeconds: number = isFields(res.body) ? (intField(res.body, 'resendAfterSeconds') ?? 30) : 30;
        return { kind: 'sent', resendAfterMs: resendSeconds * 1000 };
      }
      const code: string = errorCode(res.body);
      if (code === 'invalid_email') return { kind: 'invalid-email' };
      if (code === 'bot_check_failed') return { kind: 'bot-check' };
      if (res.status === 429) return { kind: 'wait', afterMs: res.retryAfterMs };
      return { kind: 'failed' };
    },
    async verifyEmail(email: string, code: string): Promise<SiteEmailVerify> {
      if (serverUrl === null) return { kind: 'failed' };
      const record: SyncRecord | null = heldRecord();
      if (record === null) return { kind: 'failed' };
      const res = await readJson(fetchFn, `${serverUrl}/v1/auth/email/verify`, {
        method: 'POST',
        headers: authHeaders(record.token),
        body: JSON.stringify({ email, code }),
        signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
      });
      if (res === null) return { kind: 'failed' };
      if (res.status >= 200 && res.status < 300) {
        if (!adoptSession(record, res.body)) return { kind: 'failed' };
        await refresh();
        return { kind: 'ok' };
      }
      const err: string = errorCode(res.body);
      if (err === 'wrong_code') {
        const left: number = isFields(res.body) ? (intField(res.body, 'attemptsLeft') ?? 0) : 0;
        return { kind: 'wrong', attemptsLeft: left };
      }
      if (err === 'code_expired') return { kind: 'expired' };
      if (err === 'too_many_attempts') return { kind: 'locked' };
      if (res.status === 429) return { kind: 'wait', afterMs: res.retryAfterMs };
      return { kind: 'failed' };
    },
    async signOut(): Promise<SiteSignOutOutcome> {
      const record: SyncRecord | null = heldRecord();
      if (record !== null && (record.pending || record.overwriteCloud)) {
        return 'unsynced';
      }
      if (serverUrl !== null && record !== null) {
        await readJson(fetchFn, `${serverUrl}/v1/signout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${record.token}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      }
      const current: SyncRecord | null = heldRecord();
      if (current !== null && (current.pending || current.overwriteCloud)) {
        await refresh();
        return 'unsynced';
      }
      store.remove(SYNC_KEY);
      if (record !== null) store.remove(SAVE_KEY);
      clearSiteAuthCache(store);
      await refresh();
      return 'ok';
    },
  };
}

let sharedAuth: SiteAuthController | null = null;

export function getSiteAuth(): SiteAuthController {
  sharedAuth ??= createSiteAuth(import.meta.env.VITE_SERVER_URL);
  return sharedAuth;
}
