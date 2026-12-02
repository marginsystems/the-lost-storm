import type { Live, LiveEvent, Stand } from '../backend/live.ts';
import type { LivePlayer } from '../backend/live-protocol.ts';
import type { PartyFrame } from '../party/party-protocol.ts';

const REPORT_MS: number = 200;
const REFRESH_MS: number = 2000;

export type WayfarerInvite = 'unavailable' | 'sent' | 'unsent';

export function inviteWayfarer(live: Pick<Live, 'canInviteWayfarer' | 'party'>): WayfarerInvite {
  const available: boolean | null | undefined = live.canInviteWayfarer?.();
  if (available === null) return 'unsent';
  if (available !== true) return 'unavailable';
  return live.party(JSON.stringify({ type: 'wayfarer_invite' })) ? 'sent' : 'unsent';
}

export interface WayfarerTrip {
  hear(event: LiveEvent): void;
  frame(stand: Stand, now: number, reset: boolean): void;
}

export function createWayfarerTrip(send: (frame: string) => boolean, draw: (event: LiveEvent) => void): WayfarerTrip {
  let reserved: boolean = false;
  let latest: Extract<PartyFrame, { type: 'party_wayfarer_pose' }> | null = null;
  let shown: LivePlayer | null = null;
  let sent: Stand | null = null;
  let sentAt: number = Number.NEGATIVE_INFINITY;
  return {
    hear(event: LiveEvent): void {
      if (event.type === 'present' || event.type === 'away') shown = null;
      if (event.type === 'gone' || (event.type === 'party' && event.frame.type === 'party_wayfarer' && (event.frame.state === 'home' || event.frame.state === 'left'))) {
        reserved = false;
        latest = null;
        sent = null;
      }
      if (event.type !== 'party') return;
      if (event.frame.type === 'party_wayfarer' && event.frame.state === 'reserved') reserved = true;
      if (reserved && event.frame.type === 'party_wayfarer_pose') latest = event.frame;
    },
    frame(stand: Stand, now: number, reset: boolean): void {
      if (reset) shown = null;
      if (reserved && stand.zone !== null && (sent?.zone !== stand.zone || now - sentAt >= REFRESH_MS || (now - sentAt >= REPORT_MS && (sent.x !== stand.x || sent.z !== stand.z || sent.facing !== stand.facing)))) {
        if (send(JSON.stringify({ type: 'wayfarer_where', zone: stand.zone, x: stand.x, z: stand.z, facing: stand.facing }))) {
          sent = stand;
          sentAt = now;
        }
      }
      const next: LivePlayer | null = latest !== null && latest.zone === stand.zone ? latest.player : null;
      if (next === shown) return;
      if (next === null) {
        if (shown !== null) draw({ type: 'left', id: shown.id });
      } else if (shown === null) draw({ type: 'joined', player: next });
      else draw({ type: 'moves', moves: [next], at: now });
      shown = next;
    },
  };
}
