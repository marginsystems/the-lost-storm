import type { CreatorFrame, CreatorStyle, HeroAppearance } from '../../sim/appearance.ts';
import { CREATOR_BEARD, CREATOR_HAIR, DEFAULT_APPEARANCE, plainHero } from '../../sim/appearance.ts';
import { heroRig } from '../../sim/hero.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import { frameOf, wearKey } from '../../sim/wear.ts';
import type { HeroCommand, PlayerState } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { createHeroPick } from './hero-pick.ts';
import type { HeroPick, HeroPickParts } from './hero-pick.ts';
import type { LobbyCreatorParts } from './lobby-flow.ts';
import { loadAgain } from './load-again.ts';
import type { LobbyLook } from './lobby-body.ts';
import type { CreatorDraft } from './character-creator-model.ts';

const OTHER_FRAME: Readonly<Record<CreatorFrame, CreatorFrame>> = { man: 'woman', woman: 'man' };

interface HeroSelectionParts extends Omit<HeroPickParts, 'standing' | 'load'> {
  readonly standing: () => PlayerState;
  readonly needs: (id: string, appearance?: HeroAppearance) => CharacterNeeds;
  readonly load: (needs: CharacterNeeds) => Promise<void>;
  readonly send: (command: HeroCommand) => void;
  readonly ahead: (look: LobbyLook) => void;
  readonly timers?: Timers;
}

export interface HeroSelection {
  readonly pick: HeroPick;
  readonly creator: LobbyCreatorParts;
  readonly look: () => LobbyLook;
  readonly reset: () => void;
}

export function createHeroSelection(parts: HeroSelectionParts): HeroSelection {
  const timers: Timers = parts.timers ?? createBrowserTimers();
  let draft: CreatorDraft | null = null;
  let bothAsked: boolean = false;
  const previewed: Set<CreatorFrame> = new Set<CreatorFrame>();
  const loads: Map<string, Promise<void>> = new Map<string, Promise<void>>();
  const needsOf = (id: string): CharacterNeeds => {
    const needs: CharacterNeeds = parts.needs(id);
    if (!plainHero(id)) return needs;
    const frame: string = frameOf(parts.content, heroRig(parts.content, id));
    const styles: readonly CreatorStyle[] = id === 'man' ? [...CREATOR_HAIR.man, ...CREATOR_BEARD] : [];
    const wearables: ReadonlySet<string> = new Set([...needs.wearables, ...styles.map((style: CreatorStyle): string => wearKey(frame, style.id))]);
    return { ...needs, wearables };
  };
  const loadOnce = async (id: string): Promise<void> => {
    try {
      await parts.load(needsOf(id));
    } finally {
      loads.delete(id);
    }
  };
  const loadHero = (id: string): Promise<void> => {
    const going: Promise<void> | undefined = loads.get(id);
    if (going !== undefined) return going;
    const started: Promise<void> = loadOnce(id);
    loads.set(id, started);
    return started;
  };
  const readyBoth = async (shown: CreatorFrame): Promise<void> => {
    if (bothAsked) return;
    bothAsked = true;
    try {
      await loadHero(shown);
      const other: CreatorFrame = OTHER_FRAME[shown];
      await loadHero(other);
      parts.ahead({ equipped: pick.look().equipped, rig: heroRig(parts.content, other), appearance: DEFAULT_APPEARANCE, live: true });
    } catch {
      bothAsked = false;
    }
  };
  const fetchBoth = async (): Promise<void> => {
    await loadHero('man');
    await loadHero('woman');
  };
  const pick: HeroPick = createHeroPick({
    ...parts,
    keep(id: string, appearance?: HeroAppearance): void {
      parts.keep(id);
      parts.send({ type: 'hero', hero: id, ...(appearance === undefined ? {} : { appearance }) });
    },
    load: loadHero,
  });
  return {
    pick,
    creator: {
      appearance: (): HeroAppearance => parts.standing().appearance ?? DEFAULT_APPEARANCE,
      expect: (): void => void fetchBoth().catch((): void => undefined),
      preview(next: CreatorDraft | null): Promise<boolean> | null {
        draft = next;
        parts.restage();
        if (next === null) {
          bothAsked = false;
          return null;
        }
        void readyBoth(next.frame);
        if (previewed.has(next.frame)) return Promise.resolve(true);
        const frame: CreatorFrame = next.frame;
        return loadAgain((): Promise<void> => loadHero(frame), (): boolean => draft?.frame === frame, timers).then((): boolean => {
          previewed.add(frame);
          if (draft !== null) parts.restage();
          return true;
        }, (): boolean => false);
      },
      confirm: (choice: CreatorDraft): void => {
        void pick.choose(choice.frame, choice.appearance);
      },
    },
    look(): LobbyLook {
      const base: LobbyLook = pick.look();
      const appearance: HeroAppearance | undefined = draft?.appearance ?? parts.standing().appearance;
      const drafted: LobbyLook = draft === null ? base : { ...base, live: true };
      return appearance === undefined ? drafted : { ...drafted, appearance };
    },
    reset(): void {
      draft = null;
    },
  };
}

interface StartOverParts {
  readonly reset: HTMLButtonElement;
  readonly enter: HTMLButtonElement;
  readonly watching: boolean;
  prepare(): void;
  erase(): Promise<void>;
  fade(): Promise<void>;
  reload(): void;
}

export function wireStartOver(parts: StartOverParts): () => Promise<void> {
  const startOver = async (): Promise<void> => {
    if (parts.watching) return;
    parts.prepare();
    parts.reset.disabled = true;
    parts.enter.disabled = true;
    await Promise.all([parts.erase(), parts.fade()]);
    parts.reload();
  };
  parts.reset.addEventListener('click', (): void => void startOver());
  return startOver;
}
