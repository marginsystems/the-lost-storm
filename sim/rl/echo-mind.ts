import { teamScore } from './echo-team.ts';
import { focusedEnemy, tactics } from './echo-experience.ts';
import { personalScore } from './echo-memory.ts';
import { clamp, directionOf, distance, facingOf, type Vec2 } from '../math.ts';
import { lineOfSight, lineWalkable } from '../nav/grid.ts';
import { TECHNIQUES, type Technique } from '../world/company-combat.ts';
import { sameFloor } from '../world/floors.ts';
import { findHero } from '../world/heroes.ts';
import { FORMATION } from '../world/minion-formation.ts';
import type { MinionBrain, MinionOrder, MinionState } from '../world/minion-types.ts';
import { angleBetween } from '../world/movement.ts';
import type { Actor, PlayerState, World } from '../world/types.ts';
import { ECHO_POLICY, echoInput, echoNetFits, type EchoOption } from './echo-contract.ts';
import { SHADE_RL } from './shade-contract.ts';
import { orderFor, shadeFoes } from './shade-mind.ts';
import { shadeLogits, type ShadeNet } from './shade-net.ts';

const DECISION = {
  seconds: SHADE_RL.tick * SHADE_RL.decideTicks,
  halfCircle: 180,
  margin: 0.3,
  protection: 0.8,
} as const;

interface Choice {
  readonly score: number;
  readonly order: MinionOrder;
  readonly target: Actor;
}

interface Thought {
  readonly choice: Choice | null;
  readonly until: number;
  readonly recalled: number | null;
  readonly style: Technique;
  readonly ready: boolean;
}

function bearing(from: Vec2, to: Vec2): number {
  return facingOf({ x: to.x - from.x, z: to.z - from.z });
}

function extras(style: Technique, point: Vec2, target: Actor, foes: readonly Actor[]): number {
  if (style.missile !== undefined) return 0;
  const facing = bearing(point, target.pos);
  const angle = style.arc * Math.PI / (2 * DECISION.halfCircle);
  let count = 0;
  for (const other of foes) {
    if (other !== target && distance(point, other.pos) <= style.reach + other.radius + DECISION.margin && Math.abs(angleBetween(facing, bearing(point, other.pos))) <= angle) count += 1;
  }
  return Math.min(ECHO_POLICY.neighbours, count);
}

function protectInstinct(member: number, learned: number, option: Omit<EchoOption, 'attack'>): number {
  if (learned >= 0) return learned;
  const instinct = member === 0 ? option.heroThreat : member === 1 ? 1 - option.life
    : member === 2 ? Number(option.casting) : option.flank / (1 + option.claimed);
  return learned * (1 - DECISION.protection * clamp(instinct, 0, 1));
}

function choose(net: ShadeNet, world: World, fighter: MinionState, owner: PlayerState, style: Technique): Choice | null {
  const foes = shadeFoes(world, owner, fighter);
  if (foes.length === 0) return null;
  const allies = world.minions.filter((ally: MinionState): boolean => ally !== fighter && ally.ownerId === owner.id && ally.timeLeft > 0);
  const points: Vec2[] = [fighter.pos];
  const step = fighter.def.speed * DECISION.seconds;
  for (let i = 0; i < SHADE_RL.directions; i += 1) {
    const dir = directionOf(i * Math.PI * 2 / SHADE_RL.directions);
    const point = { x: fighter.pos.x + dir.x * step, z: fighter.pos.z + dir.z * step };
    if (distance(owner.pos, point) < FORMATION.recall && sameFloor(world, fighter.pos, point) && lineWalkable(world.grid, fighter.pos, point)) points.push(point);
  }
  const memory = owner.company[fighter.member]?.memory;
  const team = world.setAside === null ? owner.company[fighter.member]?.team : undefined;
  const focus = focusedEnemy(owner, world.time);
  const kind = fighter.technique?.kind;
  let best: Choice | null = null;
  for (const target of foes) {
    const heroGap = distance(owner.pos, target.pos);
    if (heroGap > fighter.def.leash) continue;
    const claimed = allies.filter((ally: MinionState): boolean => ally.targetId === target.id).length;
    for (const point of points) {
      const gap = Math.max(0, distance(point, target.pos) - target.radius);
      const clear = lineOfSight(world.grid, point, target.pos);
      const move = point !== fighter.pos;
      const canStrike = !move && clear && gap <= style.reach && fighter.cooldown <= 0;
      let space: number = ECHO_POLICY.separation;
      for (const ally of allies) space = Math.min(space, distance(ally.pos, point));
      const option = {
        style, gap, clear, move, cooldown: fighter.cooldown,
        life: target.life / Math.max(1, target.maxLife),
        heroThreat: Math.max(0, 1 - heroGap / ECHO_POLICY.threat),
        casting: target.action !== null && target.action.phase !== 'recovery',
        flank: Math.abs(angleBetween(bearing(target.pos, owner.pos), bearing(target.pos, point))) / Math.PI,
        extraHits: extras(style, point, target, foes),
        claimed, space: space / ECHO_POLICY.separation,
        heroDistance: distance(owner.pos, point), held: fighter.targetId === target.id,
      };
      const learned = memory === undefined || kind === undefined ? 0
        : personalScore(memory, kind, tactics(heroGap, option.heroDistance, gap, style.reach, option.flank, target.id === focus));
      const support = team === undefined ? 0 : teamScore(team, world, allies, target, point, option.heroThreat, gap / Math.max(0.01, style.reach));
      const adjustment = protectInstinct(fighter.member, clamp(learned + support, -0.35, 0.35), option);
      for (const attack of canStrike ? [true, false] : [false]) {
        const base = shadeLogits(net, echoInput({ ...option, attack }))[fighter.member];
        if (base === undefined) continue;
        const score = base + adjustment;
        if (best !== null && score <= best.score) continue;
        const order: MinionOrder = attack ? { type: 'strike', targetId: target.id }
          : move ? { type: 'move', to: point, direct: true, targetId: target.id }
          : { type: 'hold', facing: bearing(point, target.pos) };
        best = { score, order, target };
      }
    }
  }
  return best;
}

export function echoBrain(net: ShadeNet): MinionBrain {
  if (!echoNetFits(net)) throw new Error('The bundled Echo model does not match the combat contract');
  const thoughts = new WeakMap<MinionState, Thought>();
  return (world: World, fighter: MinionState): MinionOrder | null => {
    const owner = findHero(world, fighter.ownerId);
    if (owner === null || fighter.technique === undefined) return null;
    const style = TECHNIQUES[fighter.technique.kind];
    const ready = fighter.cooldown <= 0;
    let thought = thoughts.get(fighter);
    const previous = thought?.choice;
    const target = previous?.target;
    const invalid = target !== undefined && (!target.alive || !sameFloor(world, fighter.pos, target.pos) ||
      (previous?.order.type === 'strike' && (distance(target.pos, fighter.pos) > style.reach + target.radius || !lineOfSight(world.grid, fighter.pos, target.pos))));
    if (thought === undefined || invalid || thought.until <= world.time || thought.style !== style || thought.ready !== ready || thought.recalled !== fighter.recalledAt) {
      thought = { style, ready, recalled: fighter.recalledAt, until: world.time + DECISION.seconds, choice: choose(net, world, fighter, owner, style) };
      thoughts.set(fighter, thought);
    }
    const chosen = thought.choice;
    if (chosen?.order.type === 'move' && !lineOfSight(world.grid, chosen.order.to, chosen.target.pos) &&
      !lineOfSight(world.grid, fighter.pos, chosen.target.pos) && !lineWalkable(world.grid, fighter.pos, chosen.target.pos)) {
      return { type: 'move', direct: true, targetId: chosen.target.id, to: chosen.target.pos };
    }
    return chosen?.order ?? orderFor(world, fighter, { type: 'guard' });
  };
}
