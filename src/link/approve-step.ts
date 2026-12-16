import { normaliseTypedCode } from '../backend/device-api.ts';

export interface ApproveAuth {
  readonly status: 'loading' | 'ready' | 'offline';
  readonly signedIn: boolean;
  readonly displayName: string;
}

export type ApproveOutcome = 'none' | 'approving' | 'approved' | 'expired' | 'failed';

export type ApproveStep =
  | { readonly kind: 'no-code' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'sign-in'; readonly code: string }
  | { readonly kind: 'confirm'; readonly code: string; readonly name: string; readonly busy: boolean; readonly failed: boolean }
  | { readonly kind: 'approved' }
  | { readonly kind: 'expired' };

export function codeFromQuery(search: string): string | null {
  const raw: string | null = new URLSearchParams(search).get('code');
  return raw === null ? null : normaliseTypedCode(raw);
}

export function approveStep(auth: ApproveAuth, code: string | null, outcome: ApproveOutcome): ApproveStep {
  if (outcome === 'approved') return { kind: 'approved' };
  if (outcome === 'expired') return { kind: 'expired' };
  if (code === null) return { kind: 'no-code' };
  if (auth.status === 'loading') return { kind: 'loading' };
  if (auth.status === 'offline') return { kind: 'offline' };
  if (!auth.signedIn) return { kind: 'sign-in', code };
  return { kind: 'confirm', code, name: auth.displayName, busy: outcome === 'approving', failed: outcome === 'failed' };
}
