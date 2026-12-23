export const ITEM_TRIP = {
  steps: 20,
  ms: 420,
  settling: 1.35,
  slideMs: 320,
  stagger: 40,
  lift: 0.16,
  maxLift: 46,
  swell: 0.14,
  start: 0.8,
  tabScale: 0.45,
  fadeFrom: 0.8,
  mostSlides: 30,
  mostTrips: 12,
  offerMs: 500,
} as const;

export interface ItemStop<C, P> {
  readonly cell: C;
  readonly panel: P;
  readonly uid: number;
  readonly base: string;
}

export interface ItemTrip<C, P> {
  readonly from: ItemStop<C, P>;
  readonly to: ItemStop<C, P>;
  readonly joins: boolean;
}

export interface ItemMoves<C, P> {
  readonly left: readonly ItemStop<C, P>[];
  readonly came: readonly ItemStop<C, P>[];
  readonly grew: readonly ItemStop<C, P>[];
}

interface Unmet<C, P> {
  readonly stop: ItemStop<C, P>;
  readonly joins: boolean;
}

export function planTrips<C, P>({ left, came, grew }: ItemMoves<C, P>): readonly ItemTrip<C, P>[] {
  const trips: ItemTrip<C, P>[] = [];
  const unmet: Unmet<C, P>[] = grew.map((stop: ItemStop<C, P>): Unmet<C, P> => ({ stop, joins: true }));
  const settled: Set<ItemStop<C, P>> = new Set<ItemStop<C, P>>();
  for (const stop of came) {
    const same: readonly ItemStop<C, P>[] = left.filter((from: ItemStop<C, P>): boolean => from.uid === stop.uid && from.cell !== stop.cell);
    const from: ItemStop<C, P> | undefined = same.find((candidate: ItemStop<C, P>): boolean => candidate.panel !== stop.panel) ?? same[0];
    if (from === undefined) {
      unmet.push({ stop, joins: false });
      continue;
    }
    for (const gone of same) settled.add(gone);
    trips.push({ from, to: stop, joins: false });
  }
  for (const { stop, joins } of unmet) {
    const from: ItemStop<C, P> | undefined = left.find((candidate: ItemStop<C, P>): boolean => !settled.has(candidate) && candidate.base === stop.base && candidate.panel !== stop.panel);
    if (from === undefined) continue;
    settled.add(from);
    trips.push({ from, to: stop, joins });
  }
  return trips;
}

export interface TripSpot {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export interface TripStep {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly opacity: number;
}

export function tripEase(time: number): number {
  const rest: number = 1 - time;
  return 1 - rest * rest * rest * (1 + (3 - ITEM_TRIP.start) * time);
}

export function tripSteps(from: TripSpot, to: TripSpot, fades: boolean, count: number = ITEM_TRIP.steps): readonly TripStep[] {
  const lift: number = Math.min(ITEM_TRIP.maxLift, Math.hypot(to.x - from.x, to.y - from.y) * ITEM_TRIP.lift);
  return Array.from({ length: count + 1 }, (_: unknown, index: number): TripStep => {
    const time: number = index / count;
    const along: number = tripEase(time);
    return {
      x: from.x + (to.x - from.x) * along,
      y: from.y + (to.y - from.y) * along - lift * 4 * along * (1 - along),
      size: (from.size + (to.size - from.size) * along) * (1 + ITEM_TRIP.swell * Math.sin(Math.PI * time)),
      opacity: !fades || time <= ITEM_TRIP.fadeFrom ? 1 : (1 - time) / (1 - ITEM_TRIP.fadeFrom),
    };
  });
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export function spotIn(box: Box, clip: Box): TripSpot {
  const x: number = (box.left + box.right) / 2;
  const y: number = (box.top + box.bottom) / 2;
  return { x: Math.min(clip.right, Math.max(clip.left, x)), y: Math.min(clip.bottom, Math.max(clip.top, y)), size: box.right - box.left };
}
