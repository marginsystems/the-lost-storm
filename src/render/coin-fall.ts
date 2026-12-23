export const COINS = {
  fewest: 4,
  most: 15,
  perDoubling: 1.9,
  radius: 0.125,
  thickness: 0.034,
  spread: 0.4,
  heart: 0.13,
  stacked: 0.3,
  firstRing: 0.4,
  ringLeast: 0.75,
  ringSpread: 0.4,
  flatRest: 0.5,
  stackRest: 1.5,
  stackStep: 1,
  flatLean: 0.18,
  leanLeast: 0.4,
  flight: 0.36,
  flightSpread: 0.16,
  lead: 0.18,
  delay: 0.09,
  grow: 0.06,
  unseen: 0.001,
  height: 1.5,
  heightSpread: 1.1,
  spins: 2.5,
  spinSpread: 2,
  bounceTime: 0.19,
  bounceHeight: 0.24,
  hopTime: 0.12,
  hopHeight: 0.06,
  lean: 0.2,
  wobble: 0.5,
  wobbleRate: 34,
  wobbleFade: 6.5,
  rest: 1.6,
  settle: 0.3,
} as const;

export interface CoinSlot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly way: number;
  readonly lean: number;
  readonly delay: number;
  readonly flight: number;
  readonly height: number;
  readonly spins: number;
}

export interface CoinPose {
  readonly share: number;
  readonly height: number;
  readonly turn: number;
  readonly size: number;
}

const FULL_TURN: number = Math.PI * 2;
const GOLDEN_TURN: number = 2.399963;

function dice(seed: number): () => number {
  let state: number = (Math.imul(seed + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed: number = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function coinCount(amount: number): number {
  return Math.max(COINS.fewest, Math.min(COINS.most, Math.round(COINS.fewest + Math.log2(Math.max(1, amount)) * COINS.perDoubling - 1)));
}

export function coinSlots(seed: number, count: number): readonly CoinSlot[] {
  const roll: () => number = dice(seed);
  const first: number = roll() * FULL_TURN;
  const upper: number = Math.floor(count * COINS.stacked);
  return Array.from({ length: count }, (_: unknown, index: number): CoinSlot => {
    const above: boolean = index >= count - upper;
    const along: number = above ? roll() * COINS.heart : Math.sqrt((index + COINS.firstRing) / Math.max(1, count - upper)) * COINS.spread * (COINS.ringLeast + roll() * COINS.ringSpread);
    const angle: number = first + index * GOLDEN_TURN;
    return {
      x: Math.cos(angle) * along,
      y: COINS.thickness * (above ? COINS.stackRest + (index - (count - upper)) * COINS.stackStep : COINS.flatRest),
      z: Math.sin(angle) * along,
      way: roll() * FULL_TURN,
      lean: (above ? 1 : COINS.flatLean) * COINS.lean * (COINS.leanLeast + roll()),
      delay: COINS.lead + roll() * COINS.delay,
      flight: COINS.flight + roll() * COINS.flightSpread,
      height: COINS.height + roll() * COINS.heightSpread,
      spins: Math.round(COINS.spins + roll() * COINS.spinSpread),
    };
  });
}

function arch(t: number, height: number): number {
  return 4 * height * t * (1 - t);
}

export function coinPose(age: number, slot: CoinSlot): CoinPose {
  if (age >= COINS.rest) return { share: 1, height: 0, turn: slot.lean, size: 1 };
  const since: number = age - slot.delay;
  if (since < slot.flight) {
    const t: number = Math.max(0, since) / slot.flight;
    return { share: t, height: arch(t, slot.height), turn: slot.lean - (1 - t) * slot.spins * FULL_TURN, size: Math.min(1, Math.max(COINS.unseen, since / COINS.grow)) };
  }
  const down: number = since - slot.flight;
  const hop: number = down - COINS.bounceTime;
  const height: number = hop < 0 ? arch(down / COINS.bounceTime, COINS.bounceHeight) : hop < COINS.hopTime ? arch(hop / COINS.hopTime, COINS.hopHeight) : 0;
  const left: number = Math.min(1, Math.max(0, (COINS.rest - age) / COINS.settle));
  return { share: 1, height, turn: slot.lean + COINS.wobble * Math.exp(-COINS.wobbleFade * down) * Math.sin(COINS.wobbleRate * down) * left, size: 1 };
}

export function firstLanding(slots: readonly CoinSlot[]): number {
  return Math.min(...slots.map((slot: CoinSlot): number => slot.delay + slot.flight));
}
