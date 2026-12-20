import { engageOrder } from '../world/company-combat.ts';
import type { Vec2 } from '../math.ts';
import { clamp, directionOf, distance, facingOf } from '../math.ts';
import { isWalkable, lineOfSight } from '../nav/grid.ts';
import { findActor, targetsOf } from '../world/combat.ts';
import { sameFloor } from '../world/floors.ts';
import { findHero } from '../world/heroes.ts';
import { FORMATION } from '../world/minion-formation.ts';
import { HUNT, ringSpot } from '../world/minion-pilot.ts';
import type { MinionBrain, MinionOrder, MinionState } from '../world/minion-types.ts';
import type { Actor, PlayerState, World } from '../world/types.ts';
import type { ShadeAction } from './shade-contract.ts';
import { SHADE_ACTIONS, SHADE_FOE, SHADE_OBS, SHADE_RL, SHADE_SELF, SHADE_SENSE, shadeAction } from './shade-contract.ts';

export type ShadeIntent =
  | { readonly type: 'guard' }
  | { readonly type: 'engage'; readonly targetId: number }
  | { readonly type: 'step'; readonly to: Vec2 };

export interface ShadeSight {
  readonly obs: Float32Array;
  readonly mask: Uint8Array;
  readonly foes: readonly Actor[];
}

export type ShadeDecide = (obs: Float32Array, mask: Uint8Array) => number;

function standing(world: World, minion: MinionState): MinionState[] {
  return world.minions.filter((other: MinionState): boolean => other.ownerId === minion.ownerId && other.timeLeft > 0);
}

export function shadeFoes(world: World, owner: PlayerState, minion: MinionState): Actor[] {
  return targetsOf(world, { sourceId: owner.id, faction: null })
    .filter((foe: Actor): boolean => foe.alive && distance(minion.pos, foe.pos) <= SHADE_RL.sight && sameFloor(world, minion.pos, foe.pos))
    .toSorted((one: Actor, other: Actor): number => distance(minion.pos, one.pos) - distance(minion.pos, other.pos))
    .slice(0, SHADE_RL.foes);
}

function stepTo(minion: MinionState, direction: number): Vec2 {
  const toward: Vec2 = directionOf((2 * Math.PI * direction) / SHADE_RL.directions);
  return { x: minion.pos.x + toward.x * SHADE_RL.stepLength, z: minion.pos.z + toward.z * SHADE_RL.stepLength };
}

export function seeShade(world: World, minion: MinionState): ShadeSight {
  const obs: Float32Array = new Float32Array(SHADE_OBS);
  const mask: Uint8Array = new Uint8Array(SHADE_ACTIONS);
  mask[0] = 1;
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (owner === null) return { obs, mask, foes: [] };
  const foes: Actor[] = shadeFoes(world, owner, minion);
  const shades: MinionState[] = standing(world, minion);
  const sight: number = SHADE_RL.sight;
  const technique = minion.technique ?? minion.def;
  const self: Readonly<Record<(typeof SHADE_SELF)[number], number>> = {
    timeLeft: clamp(minion.timeLeft / Math.max(minion.lifetime, SHADE_RL.tick), 0, 1),
    cooldown: clamp(minion.cooldown / Math.max(technique.attackEvery, SHADE_RL.tick), 0, 1),
    striking: minion.strikeLeft > 0 ? 1 : 0,
    speed: minion.def.speed / SHADE_SENSE.speedScale,
    reach: technique.reach / SHADE_SENSE.reachScale,
    shadesNear: shades.filter((other: MinionState): boolean => other !== minion && distance(other.pos, minion.pos) <= SHADE_SENSE.crowdReach).length / SHADE_RL.crowd,
    heroDx: clamp((owner.pos.x - minion.pos.x) / sight, -1, 1),
    heroDz: clamp((owner.pos.z - minion.pos.z) / sight, -1, 1),
    heroGap: clamp(distance(owner.pos, minion.pos) / sight, 0, 1),
    heroLife: owner.alive ? clamp(owner.life / Math.max(owner.maxLife, 1), 0, 1) : 0,
    heroHurtNear: targetsOf(world, { sourceId: owner.id, faction: null }).filter((foe: Actor): boolean => foe.alive && distance(foe.pos, owner.pos) <= SHADE_SENSE.heroThreatReach && sameFloor(world, owner.pos, foe.pos)).length / SHADE_RL.crowd,
    onTarget: foes.some((foe: Actor): boolean => foe.id === minion.targetId) ? 1 : 0,
  };
  SHADE_SELF.forEach((field: (typeof SHADE_SELF)[number], index: number): void => {
    obs[index] = self[field];
  });
  foes.forEach((foe: Actor, slot: number): void => {
    const gap: number = Math.max(0, distance(foe.pos, minion.pos) - foe.radius);
    const row: Readonly<Record<(typeof SHADE_FOE)[number], number>> = {
      present: 1,
      dx: clamp((foe.pos.x - minion.pos.x) / sight, -1, 1),
      dz: clamp((foe.pos.z - minion.pos.z) / sight, -1, 1),
      gap: clamp(gap / sight, 0, 1),
      life: clamp(foe.life / Math.max(foe.maxLife, 1), 0, 1),
      maxLife: clamp(foe.maxLife / Math.max(owner.maxLife, 1) / SHADE_SENSE.bulkScale, 0, 1),
      inReach: gap <= technique.reach && (minion.attack.delivery.type !== 'projectile' || lineOfSight(world.grid, minion.pos, foe.pos)) ? 1 : 0,
      hunted: shades.filter((other: MinionState): boolean => other !== minion && other.targetId === foe.id).length / SHADE_RL.crowd,
      heroGap: clamp(distance(foe.pos, owner.pos) / sight, 0, 1),
      windingUp: foe.action === null ? 0 : 1,
      held: minion.targetId === foe.id ? 1 : 0,
    };
    const start: number = SHADE_SELF.length + slot * SHADE_FOE.length;
    SHADE_FOE.forEach((field: (typeof SHADE_FOE)[number], index: number): void => {
      obs[start + index] = row[field];
    });
    mask[1 + slot] = 1;
  });
  for (let direction: number = 0; direction < SHADE_RL.directions; direction += 1) {
    const to: Vec2 = stepTo(minion, direction);
    mask[1 + SHADE_RL.foes + direction] = isWalkable(world.grid, to.x, to.z) ? 1 : 0;
  }
  return { obs, mask, foes };
}

export function intentOf(minion: MinionState, sight: ShadeSight, index: number): ShadeIntent {
  const action: ShadeAction = sight.mask[index] === 1 ? shadeAction(index) : { type: 'guard' };
  switch (action.type) {
    case 'guard':
      return { type: 'guard' };
    case 'engage': {
      const foe: Actor | undefined = sight.foes[action.foe];
      return foe === undefined ? { type: 'guard' } : { type: 'engage', targetId: foe.id };
    }
    case 'step':
      return { type: 'step', to: stepTo(minion, action.direction) };
  }
  return { type: 'guard' };
}

function guardOrder(world: World, minion: MinionState): MinionOrder {
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (owner === null) return { type: 'hold', facing: null };
  const spot: Vec2 = ringSpot(owner, minion.slot);
  if (distance(minion.pos, spot) > HUNT.settle) return { type: 'move', to: spot, targetId: null };
  return { type: 'hold', facing: facingOf({ x: minion.pos.x - owner.pos.x, z: minion.pos.z - owner.pos.z }) };
}

function engageable(world: World, minion: MinionState, targetId: number): Actor | null {
  const target: Actor | null = findActor(world, targetId);
  return target !== null && target.alive && sameFloor(world, minion.pos, target.pos) ? target : null;
}

export function orderFor(world: World, minion: MinionState, intent: ShadeIntent): MinionOrder {
  switch (intent.type) {
    case 'guard':
      return guardOrder(world, minion);
    case 'engage': {
      const target: Actor | null = engageable(world, minion, intent.targetId);
      if (target === null) return guardOrder(world, minion);
      return engageOrder(world, minion, target);
    }
    case 'step':
      return distance(minion.pos, intent.to) <= SHADE_SENSE.arrived ? { type: 'hold', facing: null } : { type: 'move', to: intent.to, targetId: null };
  }
  return guardOrder(world, minion);
}

export function mindBrain(mind: ReadonlyMap<number, ShadeIntent>): MinionBrain {
  return (world: World, minion: MinionState): MinionOrder => orderFor(world, minion, mind.get(minion.id) ?? { type: 'guard' });
}

interface Thought {
  readonly reach: number;
  readonly recalledAt: number | null;
  intent: ShadeIntent;
  until: number;
}

function spent(world: World, minion: MinionState, intent: ShadeIntent): boolean {
  return intent.type === 'engage' && engageable(world, minion, intent.targetId) === null;
}

function guardActions(world: World, minion: MinionState, sight: ShadeSight): void {
  const owner: PlayerState | null = findHero(world, minion.ownerId);
  if (owner === null) return;
  const guarding: boolean = minion.recalledAt !== null && world.time - minion.recalledAt < FORMATION.guardTime;
  const reach: number = guarding ? FORMATION.guardRange : Math.min(minion.def.leash, FORMATION.recall);
  const close = (foe: Actor): boolean => distance(owner.pos, foe.pos) <= SHADE_SENSE.heroThreatReach + foe.radius;
  const danger: boolean = sight.foes.some(close);
  sight.foes.forEach((foe: Actor, slot: number): void => {
    if (distance(owner.pos, foe.pos) > reach || (danger && !close(foe))) sight.mask[1 + slot] = 0;
  });
}

export function shadeBrain(decide: ShadeDecide): MinionBrain {
  const thoughts: Map<number, Thought> = new Map<number, Thought>();
  return (world: World, minion: MinionState): MinionOrder => {
    const technique = minion.technique ?? minion.def;
    let thought: Thought | undefined = thoughts.get(minion.id);
    if (thought === undefined || thought.reach !== technique.reach || thought.recalledAt !== minion.recalledAt || world.time >= thought.until || spent(world, minion, thought.intent)) {
      if (thoughts.size > world.minions.length * 2) for (const id of thoughts.keys()) if (!world.minions.some((other: MinionState): boolean => other.id === id)) thoughts.delete(id);
      const sight: ShadeSight = seeShade(world, minion);
      guardActions(world, minion, sight);
      thought = { reach: technique.reach, recalledAt: minion.recalledAt, intent: intentOf(minion, sight, decide(sight.obs, sight.mask)), until: world.time + SHADE_RL.decideTicks * SHADE_RL.tick };
      thoughts.set(minion.id, thought);
    }
    return orderFor(world, minion, thought.intent);
  };
}
