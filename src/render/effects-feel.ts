import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { IsoCamera } from './iso-camera.ts';
import { momentousKill } from './time-moment.ts';
import type { VolleyHit } from './volley-kick.ts';
import { volleyKicks } from './volley-kick.ts';

export interface CombatFeel {
  mark(): void;
  note(event: Extract<WorldEvent, { type: 'damage' }>, world: World): void;
  take(): boolean;
  kick(events: readonly WorldEvent[], world: World): void;
}

export function createCombatFeel(camera: Pick<IsoCamera, 'punch'>): CombatFeel {
  let momentous: boolean = false;
  return {
    mark(): void {
      momentous = true;
    },
    note(event: Extract<WorldEvent, { type: 'damage' }>, world: World): void {
      if (!event.killed || event.targetTeam !== 'monster') return;
      const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.targetId);
      if (monster !== undefined && momentousKill(monster.def, { crit: event.crit, amount: event.amount, maxLife: monster.maxLife })) momentous = true;
    },
    take(): boolean {
      const pending: boolean = momentous;
      momentous = false;
      return pending;
    },
    kick(events: readonly WorldEvent[], world: World): void {
      const hits: VolleyHit[] = [];
      for (const event of events) if (event.type === 'damage' && !event.burn && event.targetTeam !== 'player' && event.sourceId === world.player.id) hits.push({ key: `${event.sourceId}:${event.skill.id}`, dirX: event.direction.x, dirZ: event.direction.z, crit: event.crit, shake: event.skill.shake });
      for (const kick of volleyKicks(hits)) camera.punch(kick.dirX, kick.dirZ, kick.amount);
    },
  };
}
