import { echoClip } from '../../sim/echo-lines.ts';
import { listenToCompany, COMPANY, type Remark } from './company-mind.ts';
import type { Callout } from './company-voice.ts';
import { t } from '../../sim/text/translate.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { Bubble } from '../hideout/speech.ts';
import { createSpeechBubbles, type BubbleHome, type SpeechBubbles } from '../hideout/speech-bubbles.ts';
import type { WorldTag } from '../render/world-tag.ts';
import { floorUp } from '../render/terrain-lift.ts';

const CAPTION = { height: 2.5, second: 1000 } as const;

export interface Company {
  hear(events: readonly WorldEvent[], world: World): void;
  tags(world: World): readonly WorldTag[];
}

export function createCompany(layer: HTMLElement, speak?: Callout): Company {
  const bubbles: SpeechBubbles = createSpeechBubbles(layer);
  const listen = listenToCompany();
  let active: { readonly fighter: MinionState; readonly bubble: Bubble; readonly end: number } | null = null;
  return {
    hear(events: readonly WorldEvent[], world: World): void {
      if (world.minions.length === 0) return;
      const strikes: Set<number> = new Set<number>();
      for (const event of events) if (event.type === 'minion_strike') strikes.add(event.minionId);
      const idea: Remark | null = listen(world, strikes);
      if (idea === null) return;
      const { fighter, member, cue } = idea;
      const text: string = t('{name} · {words}', { name: t(member.name), words: t(member.words[cue]) });
      const end: number = world.time + COMPANY.read;
      const bubble: Bubble = { key: String(fighter.id), speaker: { kind: 'self' }, text, line: world.time, phase: { kind: 'reading', until: end * CAPTION.second } };
      active = { fighter, bubble, end };
      const recall: number | null = fighter.recalledAt;
      speak?.(echoClip(member, cue), fighter, (): boolean => active?.bubble === bubble && fighter.recalledAt === recall && world.time < end && fighter.timeLeft > 0 && world.minions.includes(fighter));
    },
    tags(world: World): readonly WorldTag[] {
      if (active !== null && (world.time >= active.end || active.fighter.timeLeft <= 0 || !world.minions.includes(active.fighter))) active = null;
      const now: number = world.time * CAPTION.second;
      if (active === null) return bubbles.update([], (): null => null, now);
      const { x, z } = active.fighter.pos;
      return bubbles.update([active.bubble], (): BubbleHome => ({ kind: 'world', x, z, y: floorUp(x, CAPTION.height, z) }), now);
    },
  };
}
