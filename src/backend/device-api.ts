import { isFields } from '../../sim/content/read.ts';
import { errorCodeOf, exchange, headers, readSession, succeeded } from './api.ts';
import type { Answer, FetchFn, Session } from './api.ts';

export interface DeviceCode {
  readonly code: string;
  readonly secret: string;
  readonly expiresInMs: number;
  readonly intervalMs: number;
}

export type DeviceStartAnswer = { readonly kind: 'ok'; readonly device: DeviceCode } | { readonly kind: 'unavailable' };

export type DeviceApproveAnswer = 'approved' | 'expired' | 'sign-in-first' | 'failed';

export type DevicePollAnswer = { readonly kind: 'pending' } | { readonly kind: 'approved'; readonly session: Session } | { readonly kind: 'expired' } | { readonly kind: 'retry' };

export interface DeviceApi {
  start(token: string, signal: AbortSignal): Promise<DeviceStartAnswer>;
  approve(token: string, code: string, signal: AbortSignal): Promise<DeviceApproveAnswer>;
  poll(token: string, secret: string, signal: AbortSignal): Promise<DevicePollAnswer>;
}

export const DEVICE_API: { readonly codePattern: RegExp; readonly minIntervalMs: number; readonly maxIntervalMs: number; readonly maxLifetimeMs: number } = {
  codePattern: /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/,
  minIntervalMs: 1000,
  maxIntervalMs: 10_000,
  maxLifetimeMs: 1_800_000,
};

const MS_PER_SECOND: number = 1000;
function ok(answer: Answer): boolean {
  return answer.status >= 200 && answer.status < 300;
}

const SECRET_PATTERN: RegExp = /^[A-Za-z0-9_-]{16,128}$/;

export function readDeviceCode(value: unknown): DeviceCode | null {
  if (!isFields(value)) return null;
  const { code, secret, expiresInSeconds, intervalSeconds } = value;
  if (typeof code !== 'string' || !DEVICE_API.codePattern.test(code)) return null;
  if (typeof secret !== 'string' || !SECRET_PATTERN.test(secret)) return null;
  if (typeof expiresInSeconds !== 'number' || typeof intervalSeconds !== 'number' || !Number.isFinite(expiresInSeconds) || !Number.isFinite(intervalSeconds)) return null;
  const expiresInMs: number = Math.min(DEVICE_API.maxLifetimeMs, expiresInSeconds * MS_PER_SECOND);
  const intervalMs: number = Math.min(DEVICE_API.maxIntervalMs, Math.max(DEVICE_API.minIntervalMs, intervalSeconds * MS_PER_SECOND));
  return expiresInMs > 0 ? { code, secret, expiresInMs, intervalMs } : null;
}

export function normaliseTypedCode(value: string): string | null {
  const bare: string = value.toUpperCase().replace(/[\s-]/g, '');
  const shown: string = `${bare.slice(0, 4)}-${bare.slice(4)}`;
  return DEVICE_API.codePattern.test(shown) ? shown : null;
}

function readPoll(answer: Answer): DevicePollAnswer {
  const body: unknown = answer.body;
  if (!isFields(body)) return { kind: 'retry' };
  if (body['status'] === 'pending') return { kind: 'pending' };
  if (body['status'] !== 'approved') return { kind: 'retry' };
  const session: Session | null = readSession(body);
  return session === null ? { kind: 'retry' } : { kind: 'approved', session };
}

export function createDeviceApi(baseUrl: string, fetchFn: FetchFn): DeviceApi {
  return {
    async start(token: string, signal: AbortSignal): Promise<DeviceStartAnswer> {
      const answer: Answer | null = await exchange(fetchFn, `${baseUrl}/v1/auth/device/start`, { method: 'POST', headers: headers(token), signal });
      const device: DeviceCode | null = succeeded(answer) ? readDeviceCode(answer.body) : null;
      return device === null ? { kind: 'unavailable' } : { kind: 'ok', device };
    },
    async approve(token: string, code: string, signal: AbortSignal): Promise<DeviceApproveAnswer> {
      const answer: Answer | null = await exchange(fetchFn, `${baseUrl}/v1/auth/device/approve`, { method: 'POST', headers: headers(token), body: JSON.stringify({ code }), signal });
      if (answer === null) return 'failed';
      if (ok(answer)) return 'approved';
      const reason: string = errorCodeOf(answer.body);
      if (reason === 'sign_in_first') return 'sign-in-first';
      if (reason === 'code_expired' || answer.status === 400) return 'expired';
      return 'failed';
    },
    async poll(token: string, secret: string, signal: AbortSignal): Promise<DevicePollAnswer> {
      const answer: Answer | null = await exchange(fetchFn, `${baseUrl}/v1/auth/device/poll`, { method: 'POST', headers: headers(token), body: JSON.stringify({ secret }), signal });
      if (answer === null) return { kind: 'retry' };
      if (ok(answer)) return readPoll(answer);
      if (answer.status === 410 || answer.status === 400 || answer.status === 401 || answer.status === 404) return { kind: 'expired' };
      return { kind: 'retry' };
    },
  };
}
