import type { Content, ObjectiveDef, QuestDef } from '../sim/content/types.ts';
import { must } from './support.ts';

export function withGift(quest: QuestDef, rarity: string): QuestDef {
  const last: number = quest.objectives.length - 1;
  return { ...quest, objectives: quest.objectives.map((objective: ObjectiveDef, index: number): ObjectiveDef => (index === last ? { ...objective, gift: { rarity, items: 1 } } : objective)) };
}

export function withRoadGifts(content: Content): Content {
  const quests: Map<string, QuestDef> = new Map<string, QuestDef>(content.quests);
  for (const [id, quest] of content.quests) if (quest.toward !== undefined && quest.toward.quest !== id) quests.set(id, withGift(quest, 'rare'));
  return { ...content, quests };
}

export function progressAt(content: Content, quest: QuestDef, index: number): Record<string, number> {
  const before: Set<string> = new Set<string>();
  const queue: string[] = [...quest.requires];
  while (queue.length > 0) {
    const id: string = must(queue.pop(), 'queued quest');
    if (before.has(id)) continue;
    before.add(id);
    queue.push(...must(content.quests.get(id), `quest ${id}`).requires);
  }
  const progress: Record<string, number> = {};
  for (const other of content.quests.values()) {
    if (before.has(other.id)) progress[other.id] = other.objectives.length;
    else if (other.id === quest.id) progress[other.id] = index;
    else if (other.requires.every((required: string): boolean => before.has(required))) progress[other.id] = 0;
  }
  return progress;
}
