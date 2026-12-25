import type { Condition, NpcDef, ZoneDef, ZoneNpc } from '../content/types.ts';
import type { SceneDef } from '../content/scene-types.ts';
import { holds } from './conditions.ts';
import type { NpcState, World } from './types.ts';

const LASTING: ReadonlySet<Condition['type']> = new Set<Condition['type']>(['flag', 'heard', 'visited', 'defeated']);

function isOver(world: World, condition: Condition): boolean {
  return condition.not && LASTING.has(condition.type) && !holds(world, condition);
}

function mayStillCome(world: World, when: readonly Condition[]): boolean {
  return !when.some((condition: Condition): boolean => isOver(world, condition));
}

export function awaitedPeople(world: World, zone: ZoneDef = world.zone): NpcDef[] {
  const here: Set<string> = new Set<string>(world.npcs.map((npc: NpcState): string => npc.def.id));
  const placed: string[] = zone.npcs.filter((entry: ZoneNpc): boolean => mayStillCome(world, entry.when)).map((entry: ZoneNpc): string => entry.npc);
  const staged: string[] = zone.scenes.filter((scene: SceneDef): boolean => mayStillCome(world, scene.when)).map((scene: SceneDef): string => scene.npc);
  return [...new Set<string>([...placed, ...staged])].flatMap((id: string): NpcDef[] => {
    const def: NpcDef | undefined = world.content.npcs.get(id);
    return def === undefined || here.has(id) ? [] : [def];
  });
}
