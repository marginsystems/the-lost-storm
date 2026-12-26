import { thirdLevel } from './first-steps.ts';
import type { ObjectiveGift, QuestDef, RarityDef } from '../../sim/content/types.ts';
import { t, tn } from '../../sim/text/translate.ts';
import type { GateRoad } from '../../sim/world/gate-road.ts';
import { gateRoad, momentsLeft } from '../../sim/world/gate-road.ts';
import type { World } from '../../sim/world/types.ts';
import { el, setClass, setText } from './dom.ts';

const ROAD_BAR = {
  digits: 3,
  dot: ' · ',
} as const;

export interface RoadBar {
  readonly element: HTMLDivElement;
  update(world: World, quest: QuestDef): void;
}

export function stepGoal(world: World, quest: QuestDef): string {
  const left: number = quest.toward === undefined ? 0 : momentsLeft(quest, world.player);
  const gift: ObjectiveGift | null = quest.objectives[quest.objectives.length - 1]?.gift ?? null;
  const rarity: RarityDef | undefined = world.content.rarities.find((entry: RarityDef): boolean => entry.id === gift?.rarity);
  if (left === 0) return '';
  if (rarity === undefined) return tn('{count} more moment', '{count} more moments', left);
  return tn('{count} more moment · Reward: {rarity} item', '{count} more moments · Reward: {rarity} item', left, { rarity: rarity.name });
}

export function roadLine(road: GateRoad): string {
  return t('{place} · {percent}% of the way', { place: road.gate.name, percent: Math.floor(road.share * 100) });
}

export function setHalves(line: HTMLElement, value: string): void {
  if (!setText(line, value, true)) return;
  const halves: readonly string[] = value.split(ROAD_BAR.dot);
  if (halves.length < 2) return;
  line.textContent = '';
  for (const [index, half] of halves.entries()) {
    if (index > 0) el('span', 'quest-dot', line).textContent = ROAD_BAR.dot;
    el('span', 'quest-half', line).textContent = half;
  }
}

export function createRoadBar(root: HTMLElement): RoadBar {
  const element: HTMLDivElement = el('div', 'quest-road', root);
  const name: HTMLDivElement = el('div', 'quest-road-name', element);
  const near: HTMLDivElement = el('div', 'quest-road-near', el('div', 'quest-road-rail', element));
  let shown: string = '';
  return {
    element,
    update(world: World, quest: QuestDef): void {
      const road: GateRoad | null = gateRoad(world, quest);
      setClass(element, 'visible', road !== null);
      if (road === null) return;
      const milestone = quest.toward === undefined ? null : thirdLevel(world);
      setHalves(name, milestone?.line ?? roadLine(road));
      const share: string = (milestone?.share ?? road.share).toFixed(ROAD_BAR.digits);
      if (share === shown) return;
      shown = share;
      near.style.setProperty('--near', share);
    },
  };
}
