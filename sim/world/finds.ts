import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { matchLoot } from '../loot-filter.ts';
import { addToInventory } from './character.ts';
import { removeGround } from './ground.ts';
import { countOf, placeIn } from '../stacks.ts';
import type { GroundItem, ItemInstance, PlayerState, World } from './types.ts';

export function pickUp(world: World, ground: GroundItem, player: PlayerState = world.player): void {
  if (!yoursToTake(ground, player)) return;
  if (ground.content.kind === 'gold') {
    player.gold += ground.content.amount;
  } else if (!addToInventory(world, ground.content.item, player)) {
    takePart(world, ground, ground.content.item, player);
    return;
  }
  removeGround(world, ground.id);
  world.events.push({ type: 'pickup', hero: player.id, ground });
  if (ground.content.kind === 'item') world.events.push({ type: 'character_changed' });
}

export function yoursToTake(ground: GroundItem, player: PlayerState): boolean {
  return ground.owner === undefined || ground.owner === player.id;
}

function tossBack(ground: GroundItem, player: PlayerState): void {
  ground.from = { x: player.pos.x, z: player.pos.z };
  ground.age = 0;
}

function takePart(world: World, ground: GroundItem, item: ItemInstance, player: PlayerState): void {
  world.events.push({ type: 'notice', reason: 'inventory_full', hero: player.id });
  tossBack(ground, player);
  const rest: ItemInstance | null = placeIn(world.content, player.inventory, item);
  if (rest === null || countOf(rest) === countOf(item)) return;
  ground.content = { kind: 'item', item: rest };
  world.events.push({ type: 'character_changed' });
}

export function aimedItem(world: World, at: Vec2): GroundItem | null {
  let best: GroundItem | null = null;
  let bestAway: number = world.content.player.pickupAim;
  for (const ground of world.ground) {
    if (!yoursToTake(ground, world.player)) continue;
    if (ground.find === null && ground.content.kind === 'item' && matchLoot(world.content, world.lootFilter, ground.content.item) === 'hidden') continue;
    const away: number = distance(ground.pos, at);
    if (away <= bestAway) {
      best = ground;
      bestAway = away;
    }
  }
  return best;
}
