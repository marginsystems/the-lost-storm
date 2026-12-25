import type { Condition, Content, ObjectiveDef, QuestDef } from '../content/types.ts';
import { xpToReach } from '../progression.ts';
import type { PlayerState, World } from './types.ts';

export interface GateRoad {
  readonly gate: QuestDef;
  readonly share: number;
}

export function gateLevel(content: Content, quest: string): number | null {
  const first: ObjectiveDef | undefined = content.quests.get(quest)?.objectives[0];
  const level: Condition | undefined = first?.when.find((entry: Condition): boolean => entry.type === 'level' && !entry.not);
  return level?.type === 'level' ? level.atLeast : null;
}

export function gateRoad(world: World, quest: QuestDef, hero: PlayerState = world.player): GateRoad | null {
  if (quest.toward === undefined) return null;
  const gate: QuestDef | undefined = world.content.quests.get(quest.toward.quest);
  const opens: number | null = gateLevel(world.content, quest.toward.quest);
  if (gate === undefined || opens === null || hero.level >= opens) return null;
  const whole: number = xpToReach(world.content.player.xp, quest.toward.from, 0, opens);
  const ahead: number = xpToReach(world.content.player.xp, hero.level, hero.xp, opens);
  return whole <= 0 ? null : { gate, share: Math.min(1, Math.max(0, 1 - ahead / whole)) };
}

export function momentsLeft(quest: QuestDef, hero: PlayerState): number {
  const index: number | undefined = hero.quests[quest.id];
  return index === undefined ? 0 : quest.objectives.slice(index).filter((objective: ObjectiveDef): boolean => objective.type === 'moment').length;
}
