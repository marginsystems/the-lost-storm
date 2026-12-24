import { MONSTER_FINISHES, type MonsterFinish } from '../../sim/content/encounter-looks.ts';
import type { Delivery } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';

export function ownerFinish(world: World | undefined, id: number, type: Delivery['type']): MonsterFinish | undefined {
  const owner = world?.monsters.find((monster: MonsterState): boolean => monster.id === id);
  const finish: MonsterFinish | undefined = owner === undefined ? undefined : MONSTER_FINISHES.get(owner.def.id);
  return finish?.blowsOnly === true && type !== 'nova' && type !== 'arc' ? undefined : finish;
}
