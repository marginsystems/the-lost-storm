import type { PackRankDef } from '../content/rank-types.ts';
import { dropOnGround } from './ground.ts';
import { makeItem } from './ledger.ts';
import { hoardHolds } from './run-hoard.ts';
import type { Hoard, OwedSpoils, Spoils } from './run-types.ts';
import type { ItemInstance, World } from './types.ts';

export const HOARD = { hush: 1.2, every: 0.3, piles: 6, patience: 20 } as const;

export function winHoard(world: World): void {
  const hoard: Hoard | undefined = world.run.hoard;
  if (hoard === undefined) return;
  delete world.run.hoard;
  if (!hoardHolds(hoard)) return;
  const { row, ...spoils } = hoard;
  const waiting: OwedSpoils | undefined = world.run.owed;
  world.run.owed = { ...spoils, gold: spoils.gold + (waiting?.gold ?? 0), items: spoils.items + (waiting?.items ?? 0), from: world.time + HOARD.hush };
  world.events.push({ type: 'hoard_won', row, gold: hoard.gold, items: hoard.items });
}

function ticketsRunDry(world: World): boolean {
  return world.ledger.tickets.length === 0 && world.ledger.spent.size > 0;
}

function dropSpoil(world: World, spoils: Spoils): boolean {
  const rank: PackRankDef | undefined = world.content.packRanks.ranks.find((entry: PackRankDef): boolean => entry.id === spoils.rank);
  const item: ItemInstance | null = makeItem(world, spoils.level, null, null, { kind: 'leader', monster: spoils.monster, zone: spoils.zone, rank: spoils.rank }, world.rng, rank?.leader?.floor ?? null);
  if (item === null) return false;
  dropOnGround(world, world.player.pos, { kind: 'item', item });
  return true;
}

export function payOwed(world: World): void {
  const owed: OwedSpoils | undefined = world.run.owed;
  if (owed === undefined || world.zone.kind !== 'town' || !world.player.alive) return;
  const due: number = owed.from ?? world.time + HOARD.hush;
  if (world.time < due) {
    if (owed.from === undefined) world.run.owed = { ...owed, from: due };
    return;
  }
  const waits: boolean = owed.items > 0 && ticketsRunDry(world) && world.time - due < HOARD.patience;
  if (waits) return;
  const pile: number = Math.ceil(owed.gold / Math.max(1, Math.min(HOARD.piles, owed.items)));
  if (pile > 0) dropOnGround(world, world.player.pos, { kind: 'gold', amount: pile });
  const dropped: number = owed.items > 0 && dropSpoil(world, owed) ? 1 : 0;
  const left: OwedSpoils = { ...owed, gold: owed.gold - pile, items: owed.items - dropped, from: world.time + HOARD.every };
  if (hoardHolds(left)) world.run.owed = left;
  else delete world.run.owed;
}
