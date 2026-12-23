import type { WardenKind } from '../content/run-table-types.ts';
import type { SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance, facingOf } from '../math.ts';
import { lineOfSight } from '../nav/grid.ts';
import { attacksHeld } from './glitch-hold.ts';
import type { RunTrialState } from './run-types.ts';
import { startSkill } from './skills.ts';
import { stunned } from './stun.ts';
import type { MonsterState, PlayerState, World } from './types.ts';
import { wardenKindOf } from './warden-kind.ts';

function standing(world: World, warden: MonsterState): PlayerState[] {
  return world.heroes.filter((hero: PlayerState): boolean => hero.alive && lineOfSight(world.grid, warden.pos, hero.pos))
    .toSorted((a: PlayerState, b: PlayerState): number => distance(warden.pos, a.pos) - distance(warden.pos, b.pos));
}

function shown(world: World, warden: MonsterState, skill: SkillDef): SkillDef {
  const moves = world.content.rigs.get(warden.def.rig)?.clips.actions;
  const own: string | undefined = world.content.skills.get(warden.def.skill)?.animation;
  return own === undefined || moves?.[skill.animation] !== undefined ? skill : { ...skill, animation: own };
}

interface Turn {
  readonly skill: SkillDef;
  readonly after: number;
}

function begin(world: World, warden: MonsterState, skill: SkillDef, at: Vec2): boolean {
  const aim: Vec2 = { x: at.x - warden.pos.x, z: at.z - warden.pos.z };
  if (Math.hypot(aim.x, aim.z) > 0) warden.facing = facingOf(aim);
  warden.path = [];
  startSkill(world, warden, shown(world, warden, skill), aim);
  return warden.action !== null;
}

function nextTurn(world: World, kind: WardenKind, trial: RunTrialState, gap: number): Turn | null {
  const count: number = kind.attacks.length;
  for (let step: number = 0; step < count; step += 1) {
    const at: number = ((trial.attacks ?? 0) + step) % count;
    const skill: SkillDef | undefined = world.content.skills.get(kind.attacks[at] ?? '');
    if (skill !== undefined && gap <= skill.engageRange) return { skill, after: at + 1 };
  }
  return null;
}

export function stepWardenKind(world: World): void {
  const trial: RunTrialState | null = world.runTrial;
  if (trial === null || trial.cleared || trial.wardenId === null) return;
  const warden: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId);
  if (warden === undefined || !warden.alive) return;
  const kind: WardenKind | null = wardenKindOf(world, warden);
  if (kind === null) return;
  trial.nextAttack ??= world.time + kind.every;
  if (!warden.aggro || warden.spawnTime > 0 || warden.action !== null || warden.stagger > 0 || stunned(warden) || attacksHeld(world)) return;
  const target: PlayerState | undefined = standing(world, warden)[0];
  if (target === undefined) return;
  const gap: number = distance(warden.pos, target.pos);
  const big: SkillDef | undefined = world.content.skills.get(kind.big.skill);
  if (trial.bigSpent !== true && big !== undefined && gap <= big.engageRange && warden.life <= warden.maxLife * kind.big.below) {
    if (!begin(world, warden, big, target.pos)) return;
    trial.bigSpent = true;
    trial.nextAttack = world.time + big.windup + kind.every;
    return;
  }
  if (world.time < trial.nextAttack) return;
  const turn: Turn | null = nextTurn(world, kind, trial, gap);
  if (turn === null || !begin(world, warden, turn.skill, target.pos)) return;
  trial.attacks = turn.after;
  trial.nextAttack = world.time + turn.skill.windup + kind.every;
}
