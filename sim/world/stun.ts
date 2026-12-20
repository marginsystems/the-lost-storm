import type { RecoveryDef } from '../content/combat-types.ts';
import { afterHold, afterInterrupt, controlRank } from './poise.ts';
import { settleTurn } from './momentum.ts';
import type { MonsterState, World } from './types.ts';

function elite(monster: MonsterState): boolean {
  return monster.def.rank !== null || monster.def.mods.length > 0;
}

export function stunScale(recovery: RecoveryDef, monster: MonsterState): number {
  if (monster.def.boss !== null) return recovery.stunBoss;
  return elite(monster) ? recovery.stunElite : 1;
}

export function leechScale(recovery: RecoveryDef, monster: MonsterState, wardenId?: number | null): number {
  if (monster.def.boss !== null || monster.id === wardenId) return recovery.leechBoss;
  return elite(monster) ? recovery.leechElite : 1;
}

export function stunned(monster: MonsterState): boolean {
  return monster.alive && monster.tempo <= 0 && monster.tempoTime > 0;
}

export function hasStaggerBar(world: World, monster: MonsterState): boolean {
  return monster.def.boss !== null || world.runTrial?.wardenId === monster.id;
}

export function stunMonster(world: World, target: MonsterState, seconds: number, light: number = 0): number {
  if (!target.alive || target.life <= 0 || target.recovery.stunned > 0 || stunned(target)) return 0;
  const recovery = world.content.world.recovery;
  const state = target.recovery;
  const boss = hasStaggerBar(world, target);
  let time: number;
  if (boss) {
    const gain = Math.min(recovery.maxGain, light * recovery.lightGain + seconds * recovery.stunBoss);
    if (gain <= 0 || target.stagger > 0) return 0;
    state.buildup += gain * (state.resistance > 0 ? recovery.resistantGain : 1);
    if (state.buildup < 1) return 0;
    state.buildup = 0;
    time = recovery.breakDuration;
    state.resistance = time + recovery.breakRest;
  } else {
    const rank = controlRank(target);
    const cap = rank === 'rare' ? recovery.rareCap : rank === 'magic' ? recovery.magicCap : recovery.stunCap;
    time = Math.min(cap, seconds * stunScale(recovery, target));
    if (time <= 0) return 0;
  }
  target.tempo = 0;
  target.tempoTime = time;
  if (target.action !== null && (target.action.phase === 'windup' || boss)) {
    target.interrupts += 1;
    settleTurn(target, target.action);
    afterInterrupt(recovery, target);
    target.action = null;
    world.events.push({ type: 'skill_interrupt', actorId: target.id });
  }
  state.stunned = time + recovery.stunRest;
  if (!boss) {
    afterHold(recovery, target, time);
    state.guard = Math.max(state.guard, state.stunned);
  }
  world.events.push({ type: 'stun', monsterId: target.id, pos: { x: target.pos.x, z: target.pos.z }, duration: time });
  return time;
}
