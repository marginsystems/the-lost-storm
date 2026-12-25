import type { GroundItem, WorldEvent } from '../sim/world/types.ts';

type DropEvent = Extract<WorldEvent, { type: 'drop' }>;

export interface DropCues {
  heard(events: readonly WorldEvent[]): readonly WorldEvent[];
  clear(): void;
}

export function createDropCues(unseen: (ground: GroundItem) => boolean, lying: () => readonly GroundItem[]): DropCues {
  let held: DropEvent[] = [];
  const lies = (ground: GroundItem): boolean => lying().some((one: GroundItem): boolean => one.id === ground.id);
  return {
    heard(events: readonly WorldEvent[]): readonly WorldEvent[] {
      if (held.length === 0 && !events.some((event: WorldEvent): boolean => event.type === 'drop')) return events;
      const heard: WorldEvent[] = [];
      const waiting: DropEvent[] = [];
      for (const event of [...held, ...events]) {
        if (event.type !== 'drop') heard.push(event);
        else if (lies(event.ground)) (unseen(event.ground) ? waiting : heard).push(event);
      }
      held = waiting;
      return heard;
    },
    clear(): void {
      held = [];
    },
  };
}
