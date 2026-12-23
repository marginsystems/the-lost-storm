import type { ItemInstance } from '../../sim/world/types.ts';
import { el, replay } from './dom.ts';
import type { ItemStop, ItemTrip, TripSpot, TripStep } from './item-trip.ts';
import { ITEM_TRIP, planTrips, spotIn, tripSteps } from './item-trip.ts';

const ITEM_TRAVEL = {
  layer: 'item-trips',
  panel: '.hud-panel.open',
  scroller: '.stash-scroll',
  bag: 'inventory-panel',
  dragged: '.bag-drag-ghost',
  landed: 'trip-landed',
  sliding: 'sliding',
  still: '(prefers-reduced-motion: reduce)',
} as const;

export const CARRIED_MARKS: readonly string[] = ['cell-count', 'cell-unread', 'cell-new', 'cell-better'];

const UNSEEN: Keyframe[] = [{ opacity: 0 }, { opacity: 0 }];
const AFTER_LANDING: Keyframe[] = [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 1 / ITEM_TRIP.settling }];

type Stop = ItemStop<HTMLElement, HTMLElement>;
type Trip = ItemTrip<HTMLElement, HTMLElement>;

interface Offer {
  readonly stop: Stop;
  readonly until: number;
}

interface Route {
  readonly trip: Trip;
  readonly from: TripSpot;
  readonly to: TripSpot;
  readonly tab: HTMLElement | null;
}

let left: Stop[] = [];
let came: Stop[] = [];
let grew: Stop[] = [];
let offers: Offer[] = [];
let waiting: boolean = false;

function stopOf(cell: HTMLElement, item: Pick<ItemInstance, 'uid' | 'base'>): Stop | null {
  const panel: HTMLElement | null = cell.closest<HTMLElement>(ITEM_TRAVEL.panel);
  return panel === null ? null : { cell, panel, uid: item.uid, base: item.base };
}

function itemIn(cell: HTMLElement): HTMLElement | null {
  return cell.querySelector<HTMLElement>(':scope > .cell-item');
}

function tabOver(hud: HTMLElement, panel: HTMLElement): HTMLElement | null {
  const bag: boolean = panel.classList.contains(ITEM_TRAVEL.bag);
  if (!hud.classList.contains(bag ? 'tc-trade' : 'tc-bag')) return null;
  return hud.querySelector<HTMLElement>(`[data-tab-of='${bag ? 'bag' : 'trade'}']`);
}

function spotOf(stop: Stop): TripSpot {
  const clip: HTMLElement = stop.cell.closest<HTMLElement>(ITEM_TRAVEL.scroller) ?? stop.panel;
  return spotIn(stop.cell.getBoundingClientRect(), clip.getBoundingClientRect());
}

function routeOf(hud: HTMLElement, trip: Trip): Route | null {
  const from: TripSpot = spotOf(trip.from);
  if (from.size === 0) return null;
  const tab: HTMLElement | null = trip.from.panel === trip.to.panel ? null : tabOver(hud, trip.to.panel);
  if (tab === null) {
    const to: TripSpot = spotOf(trip.to);
    return to.size === 0 ? null : { trip, from, to, tab };
  }
  const box: DOMRect = tab.getBoundingClientRect();
  return { trip, from, to: { x: box.left + box.width / 2, y: box.top + box.height / 2, size: from.size * ITEM_TRIP.tabScale }, tab };
}

function calm(item: HTMLElement): void {
  item.classList.remove('pop');
  item.querySelector('.item-picture')?.classList.remove('tick');
}

function leaveBare(cell: HTMLElement, ms: number): void {
  const item: HTMLElement | null = itemIn(cell);
  if (item !== null && !item.classList.contains('filled')) item.animate(UNSEEN, { duration: ms });
}

function slide({ trip, from, to }: Route): void {
  const item: HTMLElement | null = itemIn(trip.to.cell);
  if (item === null) return;
  calm(item);
  item.classList.add(ITEM_TRAVEL.sliding);
  const frames: Keyframe[] = tripSteps({ ...from, size: 1 }, { ...to, size: 1 }, false).map((step: TripStep): Keyframe => ({ translate: `${(step.x - to.x).toFixed(1)}px ${(step.y - to.y).toFixed(1)}px` }));
  leaveBare(trip.from.cell, ITEM_TRIP.slideMs);
  for (const mark of trip.to.cell.children) if (CARRIED_MARKS.some((name: string): boolean => mark.classList.contains(name))) mark.animate(AFTER_LANDING, { duration: ITEM_TRIP.slideMs * ITEM_TRIP.settling, easing: 'linear' });
  const motion: Animation = item.animate(frames, { duration: ITEM_TRIP.slideMs, easing: 'linear' });
  const settle = (): void => item.classList.remove(ITEM_TRAVEL.sliding);
  motion.addEventListener('finish', settle);
  motion.addEventListener('cancel', settle);
}

function fly(layer: HTMLElement, { trip, from, to, tab }: Route, order: number): void {
  const item: HTMLElement | null = itemIn(trip.to.cell);
  if (item === null) return;
  const timing: KeyframeAnimationOptions = { duration: ITEM_TRIP.ms, delay: order * ITEM_TRIP.stagger, easing: 'linear', fill: 'backwards' };
  const size: number = tab === null ? to.size : from.size;
  const body: HTMLDivElement = el('div', 'item-trip', layer);
  body.style.width = `${size}px`;
  body.style.height = `${size}px`;
  calm(item);
  body.appendChild(item.cloneNode(true));
  const frames: Keyframe[] = tripSteps(from, to, tab !== null).map((step: TripStep): Keyframe => ({ transform: `translate(${(step.x - size / 2).toFixed(1)}px, ${(step.y - size / 2).toFixed(1)}px) scale(${(step.size / size).toFixed(3)})`, opacity: step.opacity }));
  leaveBare(trip.from.cell, ITEM_TRIP.ms);
  if (tab === null && !trip.joins) {
    item.animate(UNSEEN, timing);
    for (const mark of trip.to.cell.children) if (CARRIED_MARKS.some((name: string): boolean => mark.classList.contains(name))) mark.animate(AFTER_LANDING, { ...timing, duration: ITEM_TRIP.ms * ITEM_TRIP.settling });
  }
  const motion: Animation = body.animate(frames, { ...timing, fill: 'both' });
  motion.addEventListener('finish', (): void => {
    body.remove();
    replay(tab ?? item, ITEM_TRAVEL.landed);
  });
}

function flush(): void {
  waiting = false;
  const now: number = performance.now();
  offers = offers.filter((offer: Offer): boolean => offer.until > now);
  const hud: HTMLElement | null = document.getElementById('hud');
  const seen: readonly Stop[] = hud === null ? [] : left.filter((stop: Stop): boolean => tabOver(hud, stop.panel) === null);
  const trips: readonly Trip[] = planTrips({ left: [...seen, ...offers.map((offer: Offer): Stop => offer.stop)], came, grew });
  left = [];
  came = [];
  grew = [];
  if (hud === null || trips.length === 0 || window.matchMedia(ITEM_TRAVEL.still).matches || document.querySelector(ITEM_TRAVEL.dragged) !== null) return;
  offers = offers.filter((offer: Offer): boolean => !trips.some((trip: Trip): boolean => trip.from === offer.stop));
  const inside: readonly Trip[] = trips.filter((trip: Trip): boolean => trip.from.panel === trip.to.panel);
  const across: readonly Trip[] = trips.filter((trip: Trip): boolean => trip.from.panel !== trip.to.panel).slice(0, ITEM_TRIP.mostTrips);
  const wanted: readonly Trip[] = inside.length > ITEM_TRIP.mostSlides ? across : [...inside, ...across];
  const routes: readonly Route[] = wanted.flatMap((trip: Trip): Route[] => {
    const route: Route | null = routeOf(hud, trip);
    return route === null ? [] : [route];
  });
  let order: number = 0;
  for (const route of routes) {
    if (route.trip.from.panel === route.trip.to.panel) {
      slide(route);
      continue;
    }
    fly(hud.querySelector<HTMLElement>(`:scope > .${ITEM_TRAVEL.layer}`) ?? el('div', ITEM_TRAVEL.layer, hud), route, order);
    order += 1;
  }
}

function note(list: Stop[], cell: HTMLElement, item: ItemInstance): void {
  const stop: Stop | null = stopOf(cell, item);
  if (stop === null) return;
  list.push(stop);
  if (waiting) return;
  waiting = true;
  queueMicrotask(flush);
}

export function noteItem(cell: HTMLElement, before: ItemInstance | null, after: ItemInstance | null): void {
  if (before !== null && before.uid !== after?.uid) note(left, cell, before);
  if (after !== null && after.uid !== before?.uid) note(came, cell, after);
}

export function noteGrown(cell: HTMLElement, item: ItemInstance): void {
  note(grew, cell, item);
}

export function offerItem(cell: HTMLElement, item: ItemInstance): void {
  const stop: Stop | null = stopOf(cell, item);
  if (stop !== null) offers.push({ stop, until: performance.now() + ITEM_TRIP.offerMs });
}
