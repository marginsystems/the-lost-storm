import type { PlayerState, WorldEvent } from '../../sim/world/types.ts';

type Unlocked = Extract<WorldEvent, { readonly type: 'skill_unlocked' }>;

export interface SkillArrival {
  pass(events: readonly WorldEvent[], covered: boolean): readonly WorldEvent[];
  release(player: Pick<PlayerState, 'learned' | 'bar'>, covered: boolean): readonly WorldEvent[];
}

export function createSkillArrival(): SkillArrival {
  let waiting: Unlocked[] = [];
  return {
    pass(events: readonly WorldEvent[], covered: boolean): readonly WorldEvent[] {
      if (!covered) return events;
      const through: WorldEvent[] = [];
      for (const event of events) {
        if (event.type === 'skill_unlocked') waiting.push(event);
        else through.push(event);
      }
      return through;
    },
    release(player: Pick<PlayerState, 'learned' | 'bar'>, covered: boolean): readonly WorldEvent[] {
      if (covered || waiting.length === 0) return [];
      const kept: ReadonlyMap<string, Unlocked> = new Map<string, Unlocked>(waiting.filter((event: Unlocked): boolean => player.learned.includes(event.skill)).map((event: Unlocked): [string, Unlocked] => [event.skill, event]));
      waiting = [];
      return [...kept.values()].map((event: Unlocked): Unlocked => {
        const slot: number = player.bar.indexOf(event.skill);
        return { type: 'skill_unlocked', hero: event.hero, skill: event.skill, slot: slot < 0 ? null : slot };
      });
    },
  };
}
