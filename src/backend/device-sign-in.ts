import { ACCOUNT_TIMING, recordAfterSignIn } from './account.ts';
import type { KeyValueStore } from './backend.ts';
import type { DeviceApi, DeviceCode, DevicePollAnswer, DeviceStartAnswer } from './device-api.ts';
import { parseSyncRecord, serializeSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

export type DeviceStart = { readonly kind: 'started'; readonly device: DeviceCode } | { readonly kind: 'unavailable' };

export type DeviceClaim = { readonly kind: 'pending' } | { readonly kind: 'expired' } | { readonly kind: 'reload' } | { readonly kind: 'failed' };

export interface DeviceSignIn {
  start(): Promise<DeviceStart>;
  claim(secret: string): Promise<DeviceClaim>;
}

export interface DeviceSignInOptions {
  readonly serverUrl: string;
  readonly api: DeviceApi;
  readonly store: KeyValueStore;
}

function timeout(): AbortSignal {
  return AbortSignal.timeout(ACCOUNT_TIMING.requestMs);
}

export function createDeviceSignIn(options: DeviceSignInOptions): DeviceSignIn {
  const { serverUrl, api, store } = options;
  const held = (): SyncRecord | null => parseSyncRecord(store.read(SYNC_KEY), serverUrl);

  return {
    async start(): Promise<DeviceStart> {
      const record: SyncRecord | null = held();
      if (record === null) return { kind: 'unavailable' };
      const answer: DeviceStartAnswer = await api.start(record.token, timeout());
      return answer.kind === 'ok' ? { kind: 'started', device: answer.device } : { kind: 'unavailable' };
    },
    async claim(secret: string): Promise<DeviceClaim> {
      const asked: SyncRecord | null = held();
      if (asked === null) return { kind: 'failed' };
      const answer: DevicePollAnswer = await api.poll(asked.token, secret, timeout());
      if (answer.kind === 'pending' || answer.kind === 'retry') return { kind: 'pending' };
      if (answer.kind === 'expired') return { kind: 'expired' };
      const current: SyncRecord | null = held();
      if (current?.token !== asked.token) return { kind: 'failed' };
      return store.write(SYNC_KEY, serializeSyncRecord(recordAfterSignIn(current, answer.session))) ? { kind: 'reload' } : { kind: 'failed' };
    },
  };
}
