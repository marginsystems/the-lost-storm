import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { IsoCamera } from './iso-camera.ts';
import type { MomentWeight } from './time-moment.ts';
import { momentousKill } from './time-moment.ts';
import type { VolleyHit } from './volley-kick.ts';
import { volleyKicks } from './volley-kick.ts';

export interface CombatFeel {
  mark(): void;
  note(event: Extract<WorldEvent, { type: 'damage' }>, world: World): void;
  take(): MomentWeight | null;
  kick(events: readonly WorldEvent[], world: World): void;
}

export function createCombatFeel(camera: Pick<IsoCamera, 'punch'>): CombatFeel {
  let momentous: MomentWeight | null = null;
  return {
    mark(): void {
      momentous ??= 'kill';
    },
    note(event: Extract<WorldEvent, { type: 'damage' }>, world: World): void {
      if (!event.killed || event.targetTeam !== 'monster') return;
      const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.targetId);
      if (monster === undefined || !momentousKill(monster.def, { crit: event.crit, amount: event.amount, maxLife: monster.maxLife })) return;
      momentous = monster.def.boss === null ? (momentous ?? 'kill') : 'boss';
    },
    take(): MomentWeight | null {
      const pending: MomentWeight | null = momentous;
      momentous = null;
      return pending;
    },
    kick(events: readonly WorldEvent[], world: World): void {
      const hits: VolleyHit[] = [];
      for (const event of events) if (event.type === 'damage' && !event.burn && event.targetTeam !== 'player' && event.sourceId === world.player.id) hits.push({ key: `${event.sourceId}:${event.skill.id}`, dirX: event.direction.x, dirZ: event.direction.z, crit: event.crit, shake: event.skill.shake });
      for (const kick of volleyKicks(hits)) camera.punch(kick.dirX, kick.dirZ, kick.amount);
    },
  };
}
