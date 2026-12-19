import type { BlockResult, BlocksResult, HideoutApi } from '../backend/hideout-api.ts';
import type { OnlineApi, OnlineList, OnlineResult, PrivacyResult } from '../backend/online-api.ts';
import { dueOnline } from './social-model.ts';

export interface SocialState {
  readonly online: OnlineList | null;
  readonly onlineAvailable: boolean;
  readonly onlineFailed: boolean;
  readonly appearOffline: boolean | null;
  readonly privacyAvailable: boolean;
  readonly privacyFailed: boolean;
  readonly blocked: readonly string[] | null;
  readonly blockNote: string;
}

export interface SocialFlowDeps {
  readonly api: OnlineApi;
  readonly blocks: Pick<HideoutApi, 'blocks' | 'unblock'>;
  readonly token: () => string | null;
  readonly now: () => number;
  readonly signal: () => AbortSignal;
  readonly unblocked: (result: BlockResult, name: string) => string;
}

export interface SocialFlow {
  state(): SocialState;
  subscribe(listener: (state: SocialState) => void): void;
  frame(playing: boolean, open: boolean): void;
  refresh(): void;
  readPrivacy(): void;
  setAppearOffline(hidden: boolean): void;
  unblock(name: string): void;
}

export const NO_SOCIAL: SocialState = { online: null, onlineAvailable: true, onlineFailed: false, appearOffline: null, privacyAvailable: true, privacyFailed: false, blocked: null, blockNote: '' };

export function createSocialFlow(deps: SocialFlowDeps): SocialFlow {
  let state: SocialState = NO_SOCIAL;
  let askedAt: number | null = null;
  let asking: boolean = false;
  let again: boolean = false;
  let changes: number = 0;
  let saved: boolean = false;
  const listeners: ((state: SocialState) => void)[] = [];

  const show = (next: Partial<SocialState>): void => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };

  const askOnline = async (token: string): Promise<void> => {
    asking = true;
    const result: OnlineResult = await deps.api.online(token, deps.signal());
    asking = false;
    switch (result.kind) {
      case 'ok':
        show({ online: result.list, onlineFailed: false });
        break;
      case 'unsupported':
        show({ online: null, onlineAvailable: false, onlineFailed: false });
        return;
      case 'failed':
        show({ onlineFailed: true });
        break;
    }
    if (!again) return;
    again = false;
    refresh();
  };

  const refresh = (): void => {
    if (!state.onlineAvailable) return;
    if (asking) {
      again = true;
      return;
    }
    const token: string | null = deps.token();
    if (token === null) return;
    askedAt = deps.now();
    void askOnline(token);
  };

  const askPrivacy = async (token: string): Promise<void> => {
    const before: number = changes;
    const result: PrivacyResult = await deps.api.privacy(token, deps.signal());
    if (before !== changes) return;
    if (result.kind === 'unsupported') show({ privacyAvailable: false, appearOffline: null });
    if (result.kind !== 'ok') return;
    saved = result.appearOffline;
    show({ appearOffline: result.appearOffline, privacyFailed: false });
  };

  const askBlocked = async (token: string): Promise<void> => {
    const result: BlocksResult = await deps.blocks.blocks(token, deps.signal());
    if (result.kind === 'ok') show({ blocked: result.names });
  };

  const savePrivacy = async (token: string | null, hidden: boolean): Promise<void> => {
    changes += 1;
    const mine: number = changes;
    show({ appearOffline: hidden, privacyFailed: false });
    const result: PrivacyResult = token === null ? { kind: 'failed' } : await deps.api.appearOffline(token, hidden, deps.signal());
    if (result.kind === 'ok') saved = result.appearOffline;
    if (mine !== changes) return;
    if (result.kind === 'ok') {
      show({ appearOffline: result.appearOffline });
      refresh();
      return;
    }
    show({ appearOffline: saved, privacyFailed: true });
  };

  const releaseBlock = async (token: string, name: string): Promise<void> => {
    const result: BlockResult = await deps.blocks.unblock(token, name, deps.signal());
    const blockNote: string = deps.unblocked(result, name);
    if (result.kind === 'ok') show({ blocked: (state.blocked ?? []).filter((other: string): boolean => other !== name), blockNote });
    else show({ blockNote });
  };

  return {
    state: (): SocialState => state,
    subscribe(listener: (next: SocialState) => void): void {
      listeners.push(listener);
      listener(state);
    },
    frame(playing: boolean, open: boolean): void {
      if (!playing || asking || !dueOnline(deps.now(), askedAt, open)) return;
      refresh();
      if (state.appearOffline === null) readPrivacy();
    },
    refresh,
    readPrivacy,
    setAppearOffline(hidden: boolean): void {
      if (state.privacyAvailable) void savePrivacy(deps.token(), hidden);
    },
    unblock(name: string): void {
      const token: string | null = deps.token();
      if (token !== null) void releaseBlock(token, name);
    },
  };

  function readPrivacy(): void {
    const token: string | null = deps.token();
    if (state.blockNote !== '') show({ blockNote: '' });
    if (token === null || !state.privacyAvailable) return;
    void askPrivacy(token);
    void askBlocked(token);
  }
}
