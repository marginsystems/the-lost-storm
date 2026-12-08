import type { CreatorStyle, HeroAppearance } from '../../sim/appearance.ts';
import { CREATOR_BEARD, CREATOR_HAIR, DEFAULT_APPEARANCE, plainHero } from '../../sim/appearance.ts';
import { heroRig } from '../../sim/hero.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import { frameOf, wearKey } from '../../sim/wear.ts';
import type { HeroCommand, PlayerState } from '../../sim/world/types.ts';
import { createHeroPick } from './hero-pick.ts';
import type { HeroPick, HeroPickParts } from './hero-pick.ts';
import type { LobbyCreatorParts } from './lobby-flow.ts';
import type { LobbyLook } from './lobby-stage.ts';
import type { CreatorDraft } from './character-creator-model.ts';

interface HeroSelectionParts extends Omit<HeroPickParts, 'standing' | 'load'> {
  readonly standing: () => PlayerState;
  readonly needs: (id: string, appearance?: HeroAppearance) => CharacterNeeds;
  readonly load: (needs: CharacterNeeds) => Promise<void>;
  readonly send: (command: HeroCommand) => void;
}

export interface HeroSelection {
  readonly pick: HeroPick;
  readonly creator: LobbyCreatorParts;
  readonly look: () => LobbyLook;
  readonly reset: () => void;
}

export function createHeroSelection(parts: HeroSelectionParts): HeroSelection {
  let draft: CreatorDraft | null = null;
  const pick: HeroPick = createHeroPick({
    ...parts,
    keep(id: string, appearance?: HeroAppearance): void {
      parts.keep(id);
      parts.send({ type: 'hero', hero: id, ...(appearance === undefined ? {} : { appearance }) });
    },
    load(id: string): Promise<void> {
      const needs: CharacterNeeds = parts.needs(id);
      if (!plainHero(id)) return parts.load(needs);
      const frame: string = frameOf(parts.content, heroRig(parts.content, id));
      const styles: readonly CreatorStyle[] = id === 'man' ? [...CREATOR_HAIR.man, ...CREATOR_BEARD] : [];
      const wearables: ReadonlySet<string> = new Set([...needs.wearables, ...styles.map((style: CreatorStyle): string => wearKey(frame, style.id))]);
      return parts.load({ ...needs, wearables });
    },
  });
  return {
    pick,
    creator: {
      appearance: (): HeroAppearance => parts.standing().appearance ?? DEFAULT_APPEARANCE,
      preview(next: CreatorDraft | null): Promise<boolean> | null {
        draft = next;
        parts.restage();
        return null;
      },
      confirm: (choice: CreatorDraft): void => {
        void pick.choose(choice.frame, choice.appearance);
      },
    },
    look(): LobbyLook {
      const base: LobbyLook = pick.look();
      const appearance: HeroAppearance | undefined = draft?.appearance ?? parts.standing().appearance;
      return appearance === undefined ? base : { ...base, appearance };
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
