import type { SupporterMark, SupporterTier } from '../../sim/content/supporter.ts';
import { tierReaches } from '../../sim/content/supporter.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { LivePlayer } from '../backend/live-protocol.ts';

export interface SupporterMarks {
  handle(event: LiveEvent): void;
  own(): SupporterMark | null;
  owns(needed: SupporterTier | null): boolean;
  reaches(id: string, needed: SupporterTier): boolean;
}

export function createSupporterMarks(): SupporterMarks {
  const marks: Map<string, SupporterMark> = new Map<string, SupporterMark>();
  let own: SupporterMark | null = null;
  const set = (id: string, mark: SupporterMark | null): void => {
    if (mark === null) marks.delete(id);
    else marks.set(id, mark);
  };
  const place = (player: LivePlayer): void => set(player.id, player.supporter ?? null);
  return {
    handle(event: LiveEvent): void {
      if (event.type === 'supporter') own = event.supporter;
      else if (event.type === 'joined') place(event.player);
      else if (event.type === 'look') set(event.id, event.supporter ?? null);
      else if (event.type === 'left') marks.delete(event.id);
      else if (event.type === 'present') {
        marks.clear();
        for (const player of event.players) place(player);
      } else if (event.type === 'gone' || event.type === 'away') marks.clear();
    },
    own: (): SupporterMark | null => own,
    owns: (needed: SupporterTier | null): boolean => tierReaches(own?.tier ?? null, needed),
    reaches: (id: string, needed: SupporterTier): boolean => tierReaches(marks.get(id)?.tier ?? null, needed),
  };
}
