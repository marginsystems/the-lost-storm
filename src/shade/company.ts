import { key, t } from '../../sim/text/translate.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { Bubble } from '../hideout/speech.ts';
import { createSpeechBubbles, type BubbleHome, type SpeechBubbles } from '../hideout/speech-bubbles.ts';
import type { WorldTag } from '../render/world-tag.ts';
import { floorUp } from '../render/terrain-lift.ts';

export const COMPANY = {
  height: 2.5,
  second: 1000,
  read: 2.6,
  quiet: 7,
  danger: 0.35,
  rare: 0.025,
  chance: 0.19,
} as const;

const VOICES = [
  { name: key('Ash'), attack: key('I’ll take this one.'), guard: key('Behind me. Breathe.') },
  { name: key('Pip'), attack: key('Race you to the next one!'), guard: key('Hey. Stay with us.') },
  { name: key('Vesper'), attack: key('I remember this fight.'), guard: key('We lose you, we all go.') },
  { name: key('Rook'), attack: key('Leave the flank to me.'), guard: key('Drink. I’ll buy you time.') },
] as const;

export interface Company {
  hear(events: readonly WorldEvent[], world: World): void;
  tags(world: World): readonly WorldTag[];
}

export function companyLine(world: World, fighter: MinionState, roll: number): string | null {
  if (fighter.ownerId !== world.player.id || fighter.timeLeft < COMPANY.read) return null;
  const voice = VOICES[fighter.slot % VOICES.length];
  if (voice === undefined) return null;
  const danger: boolean = world.player.life <= world.player.maxLife * COMPANY.danger;
  if (!danger && roll >= COMPANY.chance) return null;
  const words: string = danger ? t(voice.guard) : roll < COMPANY.rare ? t('Which one of us summoned you?') : t(voice.attack);
  return t('{name} · {words}', { name: t(voice.name), words });
}

export function createCompany(layer: HTMLElement): Company {
  const bubbles: SpeechBubbles = createSpeechBubbles(layer);
  let active: { readonly fighter: MinionState; readonly bubble: Bubble; readonly end: number } | null = null;
  let ready: number = 0;
  let last: number | null = null;
  return {
    hear(events: readonly WorldEvent[], world: World): void {
      if (world.time < ready || world.minions.length === 0) return;
      for (const event of events) {
        if (event.type !== 'minion_strike' || event.minionId === last) continue;
        const fighter: MinionState | undefined = world.minions.find((entry: MinionState): boolean => entry.id === event.minionId);
        if (fighter === undefined) continue;
        const text: string | null = companyLine(world, fighter, Math.random());
        if (text === null) continue;
        const end: number = world.time + COMPANY.read;
        const bubble: Bubble = { key: String(fighter.id), speaker: { kind: 'self' }, text, line: fighter.id, phase: { kind: 'reading', until: end * COMPANY.second } };
        active = { fighter, bubble, end };
        last = fighter.id;
        ready = world.time + COMPANY.quiet;
        return;
      }
    },
    tags(world: World): readonly WorldTag[] {
      if (active !== null && (world.time >= active.end || active.fighter.timeLeft <= 0 || !world.minions.includes(active.fighter))) active = null;
      const now: number = world.time * COMPANY.second;
      if (active === null) return bubbles.update([], (): null => null, now);
      const { x, z } = active.fighter.pos;
      return bubbles.update([active.bubble], (): BubbleHome => ({ kind: 'world', x, z, y: floorUp(x, COMPANY.height, z) }), now);
    },
  };
}
