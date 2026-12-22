import { echoLook } from './appearance.ts';
import { COMPANY_CAST, echoClip } from '../../sim/echo-lines.ts';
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

const SILENCE_KEY = 'lost-storm.echo-quiet-until';
let fallback = 0;

function storedSilence(): number {
  try {
    return Number(window.sessionStorage.getItem(SILENCE_KEY));
  } catch {
    return fallback;
  }
}

function silence(until: number): void {
  fallback = until;
  try {
    window.sessionStorage.setItem(SILENCE_KEY, String(until));
  } catch {
    return;
  }
}

export function createCompany(layer: HTMLElement, speak?: Callout, clock: () => number = Date.now): Company {
  const start = clock();
  const saved = storedSilence();
  let until = Math.max(start + COMPANY.opening * CAPTION.second, saved > start && saved <= start + COMPANY.quiet * CAPTION.second ? saved : start);
  const bubbles: SpeechBubbles = createSpeechBubbles(layer);
  const listen = listenToCompany();
  const strikes = new Set<number>();
  const names: Map<number, HTMLElement> = new Map<number, HTMLElement>();
  const visitors = (world: World): WorldTag[] => {
    const tags: WorldTag[] = [];
    for (const fighter of world.minions) {
      if (fighter.ownerId !== world.player.id || fighter.companyHome !== world.zone.id || fighter.timeLeft <= 0 || fighter.age < fighter.def.rise) continue;
      const look = echoLook(fighter);
      const member = COMPANY_CAST[fighter.member];
      if (look === undefined || member === undefined) continue;
      let element: HTMLElement | undefined = names.get(fighter.member);
      if (element === undefined) {
        element = document.createElement('div');
        element.className = 'company-name';
        const plate: HTMLElement = document.createElement('span');
        plate.textContent = t(member.name);
        plate.style.color = look.color;
        element.appendChild(plate);
        layer.appendChild(element);
        names.set(fighter.member, element);
      }
      const { x, z } = fighter.pos;
      tags.push({ element, x, z, y: floorUp(x, CAPTION.height * look.stature, z), shown: active?.fighter !== fighter });
    }
    for (const [key, element] of names) {
      if (tags.some((tag: WorldTag): boolean => tag.element === element)) continue;
      element.remove();
      names.delete(key);
    }
    return tags;
  };
  let active: { readonly fighter: MinionState; readonly bubble: Bubble; readonly end: number } | null = null;
  return {
    hear(events: readonly WorldEvent[], world: World): void {
      if (world.minions.length === 0) return;
      const time = clock();
      if (time < until) return;
      strikes.clear();
      for (const event of events) if (event.type === 'minion_strike') strikes.add(event.minionId);
      const idea: Remark | null = listen(world, strikes);
      if (idea === null) return;
      until = time + COMPANY.quiet * CAPTION.second;
      silence(until);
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
      const labels: WorldTag[] = visitors(world);
      if (active === null) {
        bubbles.update([], (): null => null, now);
        return labels;
      }
      const { x, z } = active.fighter.pos;
      return [...labels, ...bubbles.update([active.bubble], (): BubbleHome => ({ kind: 'world', x, z, y: floorUp(x, CAPTION.height, z) }), now)];
    },
  };
}
