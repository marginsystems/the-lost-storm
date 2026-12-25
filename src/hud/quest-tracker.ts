import { tagPart } from './hud-gate.ts';
import type { ObjectiveDef, QuestDef } from '../../sim/content/types.ts';
import { questState } from '../../sim/world/conditions.ts';
import { currentObjective } from '../../sim/world/quests.ts';
import type { TargetSource } from '../../sim/world/objective.ts';
import { LIVE_TARGETS, nextAction, pursuedQuests, writtenLine } from '../../sim/world/objective.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { climbGoal, firstSteps, levelGoal } from './first-steps.ts';
import { el, label, retrigger } from './dom.ts';
import { enter, ENTRANCES, type Entrances, type EntranceWrite } from './entrances.ts';
import { easeFrom, foldAway, QUEST_FOLD, wasSeen } from './quest-fold.ts';
import type { RoadBar } from './quest-road.ts';
import { createRoadBar, setHalves, stepGoal } from './quest-road.ts';
import { repeatedSteps } from './shared-steps.ts';

const TRACKER = {
  swapMs: 520,
  restMs: 2400,
} as const;

interface QuestBlock {
  readonly element: HTMLDivElement;
  readonly goal: HTMLDivElement;
  readonly progress: HTMLDivElement;
  readonly road: RoadBar;
  shown: string;
  text: string;
  readonly born: number;
  since: number;
  swapping: boolean;
  leaving: boolean;
}

export interface QuestTracker {
  readonly element: HTMLElement;
  update(world: World): void;
  handle(event: WorldEvent, world: World): void;
}

function actionText(world: World, quest: QuestDef, objective: ObjectiveDef | null, targets: TargetSource): string {
  return objective === null ? '' : firstSteps(world, objective) ?? nextAction(targets.quest(world, quest), writtenLine(world, objective));
}

export function createQuestTracker(root: HTMLElement, targets: TargetSource = LIVE_TARGETS, entrances: Entrances = ENTRANCES): QuestTracker {
  const element: HTMLDivElement = el('div', 'hud-quests', root);
  tagPart(element, 'quests');
  const blocks: Map<string, QuestBlock> = new Map<string, QuestBlock>();

  const add = (world: World, quest: QuestDef): QuestBlock => {
    const block: HTMLDivElement = el('div', 'quest', element);
    label('quest-name', quest.name, block);
    const goal: HTMLDivElement = el('div', 'quest-goal', block);
    const objective: ObjectiveDef | null = currentObjective(world, quest);
    const text: string = actionText(world, quest, objective, targets);
    goal.textContent = text;
    enter(block, entrances);
    const progress: HTMLDivElement = el('div', 'quest-progress', block);
    const road: RoadBar = createRoadBar(block);
    const entry: QuestBlock = { element: block, goal, progress, road, shown: objective?.id ?? '', text, born: world.time, since: performance.now(), swapping: false, leaving: false };
    blocks.set(quest.id, entry);
    return entry;
  };

  const remove = (questId: string, block: QuestBlock): void => {
    block.element.remove();
    if (blocks.get(questId) === block) blocks.delete(questId);
  };

  const leave = (world: World, questId: string, block: QuestBlock): void => {
    if (block.leaving) return;
    block.leaving = true;
    if (!wasSeen(world.time - block.born)) {
      remove(questId, block);
      return;
    }
    if (questState(world, questId) !== 'active') block.goal.classList.add('done');
    block.element.classList.add('complete');
    entrances.add((): EntranceWrite => foldAway(block.element));
    window.setTimeout((): void => remove(questId, block), QUEST_FOLD.leaveMs);
  };

  const swap = (world: World, quest: QuestDef, block: QuestBlock): void => {
    if (block.swapping || block.leaving || performance.now() - block.since < TRACKER.restMs) return;
    block.swapping = true;
    block.goal.classList.add('done');
    window.setTimeout((): void => {
      block.swapping = false;
      const objective: ObjectiveDef | null = currentObjective(world, quest);
      if (objective === null || block.leaving) return;
      block.shown = objective.id;
      block.since = performance.now();
      block.text = actionText(world, quest, objective, LIVE_TARGETS);
      const before: number = block.goal.offsetHeight;
      block.goal.textContent = block.text;
      easeFrom(block.goal, before);
      block.goal.classList.remove('done');
      retrigger(block.goal, 'next');
    }, TRACKER.swapMs);
  };

  return {
    element,
    update(world: World): void {
      const active: readonly QuestDef[] = pursuedQuests(world);
      const objectives: (ObjectiveDef | null)[] = active.map((quest: QuestDef): ObjectiveDef | null => currentObjective(world, quest));
      const texts: string[] = active.map((quest: QuestDef, index: number): string => actionText(world, quest, objectives[index] ?? null, targets));
      const repeated: readonly boolean[] = repeatedSteps(texts);
      active.forEach((quest: QuestDef, index: number): void => {
        const block: QuestBlock = blocks.get(quest.id) ?? add(world, quest);
        const objective: ObjectiveDef | null = objectives[index] ?? null;
        if (objective !== null && (objective.id !== block.shown || texts[index] !== block.text)) swap(world, quest, block);
        const line: string = [levelGoal(world, objective), stepGoal(world, quest), climbGoal(world, objective)].find((text: string): boolean => text !== '') ?? '';
        const progress: string = line === texts[index] ? '' : line;
        setHalves(block.progress, progress);
        block.progress.classList.toggle('visible', progress !== '');
        block.goal.classList.toggle('shared', repeated[index] === true);
        block.road.update(world, quest);
      });
      for (const [questId, block] of blocks) {
        if (!active.some((quest: QuestDef): boolean => quest.id === questId)) leave(world, questId, block);
      }
    },
    handle(event: WorldEvent, world: World): void {
      if (event.type !== 'quest_advanced') return;
      const quest: QuestDef | undefined = world.content.quests.get(event.quest);
      const block: QuestBlock | undefined = blocks.get(event.quest);
      if (quest !== undefined && block !== undefined) swap(world, quest, block);
    },
  };
}
