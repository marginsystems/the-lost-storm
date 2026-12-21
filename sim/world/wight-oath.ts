import { objectiveState } from './conditions.ts';
import { closeDialogue } from './dialogue.ts';
import type { PlayerState, World } from './types.ts';

export const WIGHT = {
  quest: 'three_cold_lamps',
  last: 'oath',
  form: 'wight_man',
  limit: 50,
  lamps: ['east', 'west', 'north'],
} as const;

export function oathExpired(hero: PlayerState): boolean {
  const flags = hero.flags;
  return hero.level >= WIGHT.limit || flags['thread_freed'] !== undefined || flags['loom_defeated'] !== undefined || flags['seeker_defeated'] !== undefined;
}

export function canTakeOath(world: World): boolean {
  const { dialogue, player } = world;
  return dialogue?.npc.id === 'wick' && dialogue.talk.id === 'wick_cold_lamps' && !dialogue.replay && dialogue.index === dialogue.talk.lines.length - 1
    && world.zone.id === 'hideout' && player.hero === 'man' && player.life > 0 && !oathExpired(player)
    && player.flags['wight_lamp'] === 'lit' && player.flags['wick_freed'] !== undefined && player.flags['first_to_stop_defeated'] !== undefined
    && objectiveState(world, WIGHT.quest, WIGHT.last) === 'current';
}

export function lampsMatch(lamps: readonly string[]): boolean {
  return Array.isArray(lamps) && lamps.length === WIGHT.lamps.length && WIGHT.lamps.every((lamp: string, index: number): boolean => lamps[lamps.length - index - 1] === lamp);
}

export function takeOath(world: World, lamps: readonly string[]): void {
  if (!canTakeOath(world) || !lampsMatch(lamps)) return;
  closeDialogue(world, true);
  world.player.hero = WIGHT.form;
  delete world.player.appearance;
  world.events.push({ type: 'character_changed' });
}
