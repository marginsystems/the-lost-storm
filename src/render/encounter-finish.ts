import { MONSTER_FINISHES, type MonsterFinish } from '../../sim/content/encounter-looks.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';

export function ownerFinish(world: World | undefined, id: number): MonsterFinish | undefined {
  const owner = world?.monsters.find((monster: MonsterState): boolean => monster.id === id);
  return owner === undefined ? undefined : MONSTER_FINISHES.get(owner.def.id);
}
