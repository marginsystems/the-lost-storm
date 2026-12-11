import type { KeyValueStore } from '../backend/backend.ts';
import type { OutboundLink } from './links.ts';
import { key } from '../../sim/text/translate.ts';

export type NudgeId = 'hideout' | 'act_clear';

export interface NudgeCopy {
  readonly title: string;
  readonly body: string;
}

export const COMMUNITY_NUDGE = {
  storageKey: 'the-lost-storm.community-nudge.v1',
  styleId: 'community-nudge-style',
  hideoutZone: 'hideout',
  hideoutMinLevel: 2,
  calmDelay: 2.5,
  holdSeconds: 24,
  on: 'on',
  off: 'off',
} as const;

export const NUDGE_COPY: Readonly<Record<NudgeId, NudgeCopy>> = {
  hideout: {
    title: key('Welcome to the Hideout'),
    body: key('Bring a friend straight into co-op with one link, or find party mates and builds on Discord.'),
  },
  act_clear: {
    title: key('Act cleared'),
    body: key('Nice work. Share your build from the Skill Tree or invite a friend for the next act.'),
  },
};

export interface NudgeSnapshot {
  readonly zone: string;
  readonly level: number;
  readonly endedActs: number;
  readonly onScreen: boolean;
  readonly calm: boolean;
  readonly dt: number;
}

export interface NudgeState {
  readonly seen: readonly NudgeId[];
  readonly active: NudgeId | null;
  readonly waiting: NudgeId | null;
  readonly calmFor: number;
  readonly shownFor: number;
}

export const IDLE_NUDGE: NudgeState = { seen: [], active: null, waiting: null, calmFor: 0, shownFor: 0 };

const KNOWN_NUDGES: readonly NudgeId[] = ['hideout', 'act_clear'];

export function readSeenNudges(store: KeyValueStore): readonly NudgeId[] {
  const raw: string | null = store.read(COMMUNITY_NUDGE.storageKey);
  if (raw === null || raw === '') return [];
  return raw.split(',').filter((part: string): part is NudgeId => KNOWN_NUDGES.some((id: NudgeId): boolean => id === part));
}

export function writeSeenNudges(store: KeyValueStore, seen: readonly NudgeId[]): void {
  store.write(COMMUNITY_NUDGE.storageKey, seen.join(','));
}

export function eligibleNudge(snapshot: Pick<NudgeSnapshot, 'zone' | 'level' | 'endedActs'>, seen: readonly NudgeId[]): NudgeId | null {
  if (snapshot.endedActs > 0 && !seen.includes('act_clear')) return 'act_clear';
  if (snapshot.zone === COMMUNITY_NUDGE.hideoutZone && snapshot.level >= COMMUNITY_NUDGE.hideoutMinLevel && !seen.includes('hideout')) return 'hideout';
  return null;
}

export function dismissNudge(state: NudgeState): NudgeState {
  if (state.active === null) return state;
  const seen: readonly NudgeId[] = state.seen.includes(state.active) ? state.seen : [...state.seen, state.active];
  return { seen, active: null, waiting: null, calmFor: 0, shownFor: 0 };
}

export function stepNudge(state: NudgeState, snapshot: NudgeSnapshot): NudgeState {
  if (state.active !== null) {
    if (!snapshot.onScreen) return state;
    const shownFor: number = state.shownFor + snapshot.dt;
    if (shownFor >= COMMUNITY_NUDGE.holdSeconds) return dismissNudge(state);
    return { ...state, shownFor };
  }
  const wanted: NudgeId | null = eligibleNudge(snapshot, state.seen);
  if (wanted === null || !snapshot.onScreen || !snapshot.calm) {
    return state.waiting === null && state.calmFor === 0 ? state : { ...state, waiting: wanted, calmFor: 0 };
  }
  const calmFor: number = state.waiting === wanted ? state.calmFor + snapshot.dt : snapshot.dt;
  if (calmFor < COMMUNITY_NUDGE.calmDelay) return { ...state, waiting: wanted, calmFor };
  const seen: readonly NudgeId[] = state.seen.includes(wanted) ? state.seen : [...state.seen, wanted];
  return { seen, active: wanted, waiting: null, calmFor: 0, shownFor: 0 };
}

export function discordLinkOf(links: readonly OutboundLink[]): string | null {
  return links.find((link: OutboundLink): boolean => link.id === 'discord')?.href ?? null;
}
