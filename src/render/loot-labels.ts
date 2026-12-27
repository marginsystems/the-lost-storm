import { Vector2 } from 'three';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { itemName, rarityOf } from '../../sim/items.ts';
import { matchLoot } from '../../sim/loot-filter.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import type { IsoCamera } from './iso-camera.ts';
import type { ItemNames } from './item-names.ts';
import { anchorInView, hangsOver, type ItemPoint, LABEL_EDGE, placeTag, squaredDistance, type TagPlace, type ViewSize } from './label-edge.ts';
import { type Folding, type LabelSpot, type RankedBox, type ScreenRect, foldPiles, settleLabels } from './label-stack.ts';
import { type LootTip, type TipCheck, createLootTip } from './loot-tip.ts';
import { ownAge, type TossAge } from './drop-toss.ts';
import { labelRisen, labelTier, lootShown, pilesFold } from './loot-shown.ts';
import type { LootLabel } from './overlay-labels.ts';
import { place } from './overlay-place.ts';
import { headTagRect } from './head-tag.ts';
import { floorUp } from './terrain-lift.ts';
import type { TagSize, TagSizes } from './tag-sizes.ts';

export const LOOT_LABELS = {
  labelLift: 1.35,
  plainLift: 0.8,
  findLift: 3.15,
  itemLift: 0.15,
  labelExit: 0.52,
  labelNear: 9,
  labelGap: 3,
  pileKeep: 3,
  pileReach: 36,
  labelHeight: 24,
  labelWidth: 90,
  labelShownRank: 1,
  arrowFloor: 0.001,
  arrowGap: 1,
} as const;

export interface LootLabelHooks {
  onPickup(groundId: number): void;
  onLootEnter(item: ItemInstance, x: number, y: number): void;
  onLootMove(x: number, y: number): void;
  onLootLeave(): void;
}

export interface LootLabels {
  add(world: World, ground: GroundItem): void;
  aim(groundId: number | null): void;
  take(groundId: number): void;
  update(dt: number, world: World, extraGround: readonly GroundItem[], view: ViewSize, staticHudRects: readonly ScreenRect[], tossAge?: TossAge): void;
  readonly rects: () => readonly ScreenRect[];
}

export function labelLift(content: Content, ground: GroundItem): number {
  if (ground.find !== null) return LOOT_LABELS.findLift;
  if (ground.content.kind !== 'item') return LOOT_LABELS.labelLift;
  return rarityOf(content, ground.content.item).marker === 'none' ? LOOT_LABELS.plainLift : LOOT_LABELS.labelLift;
}

interface HungItem extends ItemPoint {
  readonly anchorY: number;
}

interface TrackedLabel extends LootLabel {
  wanted: boolean;
  picking: boolean;
  away: boolean;
  turnText: string;
  reachText: string;
  midText: string;
  placedX: number;
  placedY: number;
}

interface ProjectedLabel {
  readonly id: number;
  readonly label: TrackedLabel;
  readonly x: number;
  readonly y: number;
  readonly shown: boolean;
  readonly wanted: boolean;
}

function foldLabel(label: TrackedLabel, folded: boolean, more: number): void {
  if (folded !== label.folded) {
    label.folded = folded;
    label.element.classList.toggle('folded', folded);
  }
  if (more === label.more) return;
  label.more = more;
  if (more > 0) label.inner.dataset['more'] = String(more);
  else delete label.inner.dataset['more'];
}

function setLabelStyle(label: TrackedLabel, turnText: string, reachText: string, midText: string): void {
  if (label.turnText !== turnText) {
    label.turnText = turnText;
    label.element.style.setProperty('--tag-turn', turnText);
  }
  if (label.reachText !== reachText) {
    label.reachText = reachText;
    label.element.style.setProperty('--tag-reach', reachText);
  }
  if (label.midText !== midText) {
    label.midText = midText;
    label.element.style.setProperty('--tag-mid', midText);
  }
}

function placeLabel(label: TrackedLabel, point: LabelSpot): void {
  if (label.placedX === point.x && label.placedY === point.y) return;
  label.placedX = point.x;
  label.placedY = point.y;
  place(label.element, point);
}

interface LootLayout {
  readonly folding: Folding;
  readonly spots: ReadonlyMap<number, LabelSpot>;
}

export type ArrangeLoot = (boxes: readonly RankedBox[], foldable: readonly RankedBox[], view: ViewSize, hud: readonly ScreenRect[]) => LootLayout;

function sameBoxes(current: readonly RankedBox[], previous: readonly RankedBox[]): boolean {
  return current.length === previous.length && current.every((box: RankedBox, index: number): boolean => {
    const old = previous[index];
    return old !== undefined && old.id === box.id && old.rank === box.rank && old.x === box.x && old.y === box.y && old.width === box.width && old.height === box.height;
  });
}

function sameHud(current: readonly ScreenRect[], previous: readonly ScreenRect[]): boolean {
  return current.length === previous.length && current.every((rect: ScreenRect, index: number): boolean => {
    const old = previous[index];
    return old !== undefined && old.left === rect.left && old.right === rect.right && old.top === rect.top && old.bottom === rect.bottom;
  });
}

export function createLootLayout(): ArrangeLoot {
  let last: LootLayout | null = null;
  let width: number = 0;
  let height: number = 0;
  let blockers: readonly ScreenRect[] = [];
  let visible: readonly RankedBox[] = [];
  let pile: readonly RankedBox[] = [];
  return (boxes: readonly RankedBox[], foldable: readonly RankedBox[], view: ViewSize, hud: readonly ScreenRect[]): LootLayout => {
    if (last !== null && width === view.width && height === view.height && sameBoxes(boxes, visible) && sameBoxes(foldable, pile) && sameHud(hud, blockers)) return last;
    const folding: Folding = foldPiles(foldable, LOOT_LABELS.pileReach, LOOT_LABELS.pileKeep);
    const spots = settleLabels(boxes.filter((box: RankedBox): boolean => !folding.folded.has(box.id)), LOOT_LABELS.labelGap, view, hud);
    width = view.width;
    height = view.height;
    visible = boxes.slice();
    pile = foldable.slice();
    blockers = hud.map((rect: ScreenRect): ScreenRect => ({ ...rect }));
    last = { spots, folding };
    return last;
  };
}

export function createLootLabels(layer: HTMLElement, camera: Pick<IsoCamera, 'project'>, hooks: LootLabelHooks, itemNames: Pick<ItemNames, 'shown'>, tagSizes: TagSizes<HTMLElement>): LootLabels {
  const labels: Map<number, TrackedLabel> = new Map<number, TrackedLabel>();
  let aimedItem: number | null = null;
  let seenZone: ZoneDef | null = null;
  let tipZone: ZoneDef | null = null;
  const pointer: Vector2 = new Vector2(-1, -1);
  window.addEventListener('pointermove', (event: PointerEvent): void => {
    pointer.set(event.clientX, event.clientY);
  });
  const tip: LootTip = createLootTip((): void => hooks.onLootLeave());
  const point: Vector2 = new Vector2();
  const lying: Vector2 = new Vector2();
  const onGround: Set<GroundItem> = new Set<GroundItem>();
  const arrange: ArrangeLoot = createLootLayout();
  const projected: ProjectedLabel[] = [];
  const boxes: RankedBox[] = [];
  const settled: RankedBox[] = [];
  const taken: ScreenRect[] = [];
  const items: Map<number, HungItem> = new Map<number, HungItem>();
  const moved: Set<number> = new Set<number>();

  const labelFor = (world: World, ground: GroundItem, age: number): void => {
    if (ground.content.kind !== 'item' || labels.has(ground.id) || !labelRisen(age, ground.find !== null)) return;
    const rarityId: string = ground.content.item.rarity;
    const rank: number = world.content.rarities.findIndex((rarity): boolean => rarity.id === rarityId);
    const element: HTMLDivElement = document.createElement('div');
    element.className = ground.find === null ? `loot-label ${labelTier(rank)}` : 'loot-label find';
    const inner: HTMLSpanElement = document.createElement('span');
    const arrow: HTMLElement = document.createElement('i');
    arrow.className = 'loot-arrow';
    inner.textContent = itemName(world.content, ground.content.item);
    if (ground.find === null) element.style.setProperty('--rarity', rarityOf(world.content, ground.content.item).color);
    element.append(inner, arrow);
    element.addEventListener('pointerdown', (event: PointerEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) hooks.onPickup(ground.id);
    });
    const item: ItemInstance = ground.content.item;
    element.addEventListener('pointerenter', (event: PointerEvent): void => {
      const label: TrackedLabel | undefined = labels.get(ground.id);
      pointer.set(event.clientX, event.clientY);
      tipZone = seenZone;
      tip.enter(ground.id, label === undefined || label.leaving >= 0, (): void => hooks.onLootEnter(item, event.clientX, event.clientY));
    });
    element.addEventListener('pointermove', (event: PointerEvent): void => {
      if (tip.owner() === ground.id) hooks.onLootMove(event.clientX, event.clientY);
    });
    element.addEventListener('pointerleave', (): void => {
      tip.leave(ground.id);
    });
    layer.append(element);
    labels.set(ground.id, {
      element,
      inner,
      ground,
      lift: labelLift(world.content, ground),
      folded: false,
      more: 0,
      leaving: -1,
      rank,
      width: LOOT_LABELS.labelWidth,
      height: LOOT_LABELS.labelHeight,
      shown: true,
      wanted: false,
      picking: false,
      away: false,
      turnText: '',
      reachText: '',
      midText: '',
      placedX: Number.NaN,
      placedY: Number.NaN,
    });
  };

  return {
    add: (world: World, ground: GroundItem): void => labelFor(world, ground, ownAge(ground)),
    aim(groundId: number | null): void {
      if (groundId === aimedItem) return;
      aimedItem = groundId;
      for (const [id, label] of labels) label.element.classList.toggle('aimed', id === groundId);
    },
    take(groundId: number): void {
      const label: TrackedLabel | undefined = labels.get(groundId);
      if (label !== undefined) {
        label.leaving = LOOT_LABELS.labelExit;
        label.element.classList.add('taken');
      }
    },
    update(dt: number, world: World, extraGround: readonly GroundItem[], view: ViewSize, staticHudRects: readonly ScreenRect[], tossAge: TossAge = ownAge): void {
      seenZone = world.zone;
      const grounds: readonly GroundItem[] = extraGround.length === 0 ? world.ground : [...world.ground, ...extraGround];
      onGround.clear();
      for (const ground of grounds) onGround.add(ground);
      tip.check((id: number): TipCheck => {
        const label: TrackedLabel | undefined = labels.get(id);
        const under: Element | null = document.elementFromPoint(pointer.x, pointer.y);
        return {
          present: label !== undefined && onGround.has(label.ground),
          leaving: label === undefined || label.leaving >= 0,
          sameZone: tipZone === world.zone,
          underPointer: label !== undefined && under !== null && label.element.contains(under),
        };
      });
      for (const ground of grounds) labelFor(world, ground, tossAge(ground));
      projected.length = 0;
      boxes.length = 0;
      settled.length = 0;
      taken.length = 0;
      items.clear();
      moved.clear();
      const all: boolean = itemNames.shown();
      const nearLimit: number = LOOT_LABELS.labelNear * LOOT_LABELS.labelNear;
      const pickingId: number | null = world.player.intent.type === 'pickup' ? world.player.intent.groundId : null;
      for (const [id, label] of labels) {
        if (label.leaving >= 0) {
          label.leaving -= dt;
          if (label.leaving <= 0) {
            label.element.remove();
            labels.delete(id);
            continue;
          }
        } else if (!onGround.has(label.ground)) {
          label.leaving = LOOT_LABELS.labelExit;
          label.element.classList.add('taken');
        }
        const near: boolean = squaredDistance(label.ground.pos.x - world.player.pos.x, label.ground.pos.z - world.player.pos.z) <= nearLimit;
        camera.project(label.ground.pos.x, floorUp(label.ground.pos.x, label.lift, label.ground.pos.z), label.ground.pos.z, point);
        const match = label.ground.find === null && label.ground.content.kind === 'item' ? matchLoot(world.content, world.lootFilter, label.ground.content.item) : 'essential';
        const wanted: boolean = match === 'wanted';
        if (wanted !== label.wanted) {
          label.wanted = wanted;
          label.element.classList.toggle('wanted', wanted);
        }
        const shown: boolean = wanted || (match !== 'hidden' && lootShown({ all, near, find: label.ground.find !== null, rank: label.rank, shownRank: LOOT_LABELS.labelShownRank, inView: anchorInView(point.x, point.y, view) }));
        if (shown !== label.shown) {
          label.shown = shown;
          label.element.classList.toggle('dim', !shown);
        }
        if (!shown && label.picking) {
          label.picking = false;
          label.element.classList.remove('picking');
        }
        projected.push({ id, label, x: point.x, y: point.y, shown, wanted });
      }
      for (const entry of projected) {
        const inner: Element | null = entry.label.element.firstElementChild;
        const size: TagSize | null = inner instanceof HTMLElement ? tagSizes.size(inner) : null;
        if (size !== null && size.width > 0) {
          entry.label.width = size.width;
          entry.label.height = size.height;
        }
      }
      for (const entry of projected) {
        const { id, label, shown, wanted }: ProjectedLabel = entry;
        if (shown) {
          const first: TagPlace = placeTag(entry.x, entry.y, label.width, label.height, view, staticHudRects);
          camera.project(label.ground.pos.x, floorUp(label.ground.pos.x, LOOT_LABELS.itemLift, label.ground.pos.z), label.ground.pos.z, lying);
          items.set(id, { x: lying.x, y: lying.y, anchorY: entry.y });
          if (first.away) moved.add(id);
          const box: RankedBox = { id, x: first.x, y: first.y, width: label.width, height: label.height, rank: label.rank };
          boxes.push(box);
          if (label.leaving < 0 && !wanted) settled.push(box);
        } else {
          point.set(entry.x, entry.y);
          placeLabel(label, point);
        }
      }
      const { folding, spots } = arrange(boxes, pilesFold(all) ? settled : [], view, staticHudRects);
      for (const [id, label] of labels) foldLabel(label, folding.folded.has(id), folding.more.get(id) ?? 0);
      for (const box of boxes) {
        const label: TrackedLabel | undefined = labels.get(box.id);
        const item: HungItem | undefined = items.get(box.id);
        if (label === undefined || item === undefined) continue;
        const picking: boolean = box.id === pickingId && label.leaving < 0;
        if (picking !== label.picking) {
          label.picking = picking;
          label.element.classList.toggle('picking', picking);
        }
        const target: LabelSpot = spots.get(box.id) ?? box;
        point.set(target.x, target.y);
        placeLabel(label, point);
        if (!label.folded) taken.push(headTagRect(point.x, point.y, box.width, box.height));
        const spot: TagPlace = { x: point.x, y: point.y, away: Math.abs(target.x - box.x) > LABEL_EDGE.awayDistance || target.y - box.y > LABEL_EDGE.awayDistance, turn: Math.atan2(item.y - (point.y - box.height / 2), item.x - point.x) };
        const away: boolean = (spot.away || moved.has(box.id)) && !hangsOver(point.x, point.y, box.width, item.anchorY, item);
        if (away !== label.away) {
          label.away = away;
          label.element.classList.toggle('away', away);
        }
        if (away) {
          const reach: number = Math.min(box.width / 2 / Math.max(LOOT_LABELS.arrowFloor, Math.abs(Math.cos(spot.turn))), box.height / 2 / Math.max(LOOT_LABELS.arrowFloor, Math.abs(Math.sin(spot.turn))));
          setLabelStyle(label, `${spot.turn.toFixed(3)}rad`, `${(reach + LOOT_LABELS.arrowGap).toFixed(1)}px`, `${(-box.height / 2).toFixed(1)}px`);
        }
      }
    },
    rects: (): readonly ScreenRect[] => taken,
  };
}
