import type { KeyValueStore } from '../backend/backend.ts';
import { PARTY_LIMITS } from './party-protocol.ts';

export const INVITE_LINK = {
  param: 'join',
  sourceParam: 'utm_source',
  sourceValue: 'friend',
  storageKey: 'the-lost-storm.party-join.v1',
  copiedMs: 2000,
} as const;

function stripControlChars(text: string): string {
  let out: string = '';
  for (let index: number = 0; index < text.length; index += 1) {
    const code: number = text.charCodeAt(index);
    if (code >= 32 && code !== 127) out += text[index] ?? '';
  }
  return out;
}

export function sanitizeInviteName(raw: string | null): string | null {
  if (raw === null) return null;
  const cleaned: string = stripControlChars(raw.trim());
  if (cleaned === '' || cleaned.length > PARTY_LIMITS.nameChars) return null;
  return cleaned;
}

export function buildInviteUrl(site: string | null, heroName: string | null): string | null {
  if (site === null) return null;
  const base: string = site.replace(/\/+$/, '');
  const url: URL = new URL(`${base}/play/`);
  const safeName: string | null = sanitizeInviteName(heroName);
  if (safeName !== null) url.searchParams.set(INVITE_LINK.param, safeName);
  url.searchParams.set(INVITE_LINK.sourceParam, INVITE_LINK.sourceValue);
  return url.toString();
}

export function captureInviteFromLocation(search: string, store: KeyValueStore): string | null {
  const params: URLSearchParams = new URLSearchParams(search);
  if (params.has(INVITE_LINK.param)) {
    const fromUrl: string | null = sanitizeInviteName(params.get(INVITE_LINK.param));
    if (fromUrl !== null) {
      store.write(INVITE_LINK.storageKey, fromUrl);
      return fromUrl;
    }
    store.remove(INVITE_LINK.storageKey);
    return null;
  }
  return sanitizeInviteName(store.read(INVITE_LINK.storageKey));
}

export function readStoredInvite(store: KeyValueStore): string | null {
  return sanitizeInviteName(store.read(INVITE_LINK.storageKey));
}

export function clearStoredInvite(store: KeyValueStore): void {
  store.remove(INVITE_LINK.storageKey);
}

const MEMORY_SESSION: Map<string, string | null> = new Map<string, string | null>();

export function createSessionStore(): KeyValueStore {
  return {
    read(key: string): string | null {
      if (MEMORY_SESSION.has(key)) return MEMORY_SESSION.get(key) ?? null;
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write(key: string, value: string): boolean {
      MEMORY_SESSION.set(key, value);
      try {
        window.sessionStorage.setItem(key, value);
        return true;
      } catch {
        try {
          window.sessionStorage.removeItem(key);
        } catch {
          return false;
        }
        return false;
      }
    },
    remove(key: string): void {
      MEMORY_SESSION.set(key, null);
      try {
        window.sessionStorage.removeItem(key);
      } catch {
        return;
      }
    },
  };
}

export function stripSearchParam(param: string): void {
  try {
    const url: URL = new URL(window.location.href);
    if (!url.searchParams.has(param)) return;
    url.searchParams.delete(param);
    window.history.replaceState(null, '', url.toString());
  } catch {
    return;
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
