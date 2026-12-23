import type { MonsterState, World } from '../../sim/world/types.ts';
import { distance } from '../../sim/math.ts';
import { knockTime } from '../../sim/world/movement.ts';
import type { WakePose } from './wake-pose.ts';

export const KNEEL = {
  sense: 3.2,
  uneven: 0.9,
  span: 0.85,
  hurried: 0.28,
  bow: 0.4,
  breath: 0.045,
  period: 3.3,
  spread: 0.618034,
  watch: 3,
  room: 1.5,
} as const;

interface Kneeler {
  readonly sense: number;
  readonly phase: number;
  share: number;
}

export interface Kneelers {
  poseOf(world: World, monster: MonsterState, dt: number): WakePose | null;
}

function placeInPack(world: World, monster: MonsterState): number {
  return world.monsters.filter((other: MonsterState): boolean => other.packId === monster.packId && other.id < monster.id).length;
}

function hemmedIn(world: World, monster: MonsterState): boolean {
  return world.monsters.some((other: MonsterState): boolean => other.packId === monster.packId && other.alive && other.radius < monster.radius && distance(other.pos, monster.pos) < KNEEL.room * (other.radius + monster.radius));
}

export function kneels(world: World, monster: MonsterState): boolean {
  return monster.def.boss === null && monster.patrol === undefined && monster.summonerId === null && !monster.revived && !monster.aggro && placeInPack(world, monster) % KNEEL.watch !== KNEEL.watch - 1 && !hemmedIn(world, monster);
}

function disturbed(monster: MonsterState): boolean {
  return !monster.alive || monster.yielded || monster.held || monster.returning || monster.action !== null || knockTime(monster) > 0 || monster.life < monster.maxLife || monster.spawnTime > 0;
}

function kneelPose(kneeler: Kneeler, time: number): WakePose {
  const down: number = 1 - kneeler.share;
  const breath: number = KNEEL.breath * Math.sin((time / KNEEL.period + kneeler.phase) * Math.PI * 2) * down;
  return { share: kneeler.share, standing: false, turn: 0, dip: KNEEL.bow * down * down, breath, kneeling: true };
}

export function createKneelers(): Kneelers {
  const known: WeakMap<MonsterState, Kneeler | null> = new WeakMap<MonsterState, Kneeler | null>();
  const met = (world: World, monster: MonsterState): Kneeler | null => {
    const before: Kneeler | null | undefined = known.get(monster);
    if (before !== undefined) return before;
    const own: number = (monster.id * KNEEL.spread) % 1;
    const kneeler: Kneeler | null = kneels(world, monster) ? { sense: KNEEL.sense + (own * 2 - 1) * KNEEL.uneven, phase: own, share: 0 } : null;
    known.set(monster, kneeler);
    return kneeler;
  };
  return {
    poseOf(world: World, monster: MonsterState, dt: number): WakePose | null {
      const gap: number = distance(monster.pos, world.player.pos);
      const kneeler: Kneeler | null = met(world, monster);
      if (kneeler === null) return null;
      if (kneeler.share > 0 || monster.aggro || gap <= monster.def.aggroRadius + kneeler.sense) kneeler.share += dt / (monster.aggro ? KNEEL.hurried : KNEEL.span);
      if (kneeler.share >= 1 || disturbed(monster)) {
        known.set(monster, null);
        return null;
      }
      return kneelPose(kneeler, world.time);
    },
  };
}
