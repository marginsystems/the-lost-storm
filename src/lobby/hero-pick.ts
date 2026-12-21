import { plainHero } from '../../sim/appearance.ts';
import type { Content } from '../../sim/content/types.ts';
import type { HeroAppearance } from '../../sim/appearance.ts';
import { heroRig } from '../../sim/hero.ts';
import type { HeroStanding } from '../../sim/hero.ts';
import { heroChoice, heroLocked, nameBodyOf, shownHero } from './hero-choice.ts';
import type { HeroChoice, HeroSituation } from './hero-choice.ts';
import type { LobbyLook } from './lobby-stage.ts';
import type { NameBody } from './name-pool.ts';

export interface HeroPickParts {
  readonly content: Content;
  readonly chosen: string | null;
  readonly standing: () => HeroStanding;
  readonly entered: () => boolean;
  readonly load: (id: string) => Promise<void>;
  readonly keep: (id: string, appearance?: HeroAppearance) => void;
  readonly restage: () => void;
  readonly settled: () => Promise<void>;
}

export interface HeroPick {
  readonly chosen: string;
  reset(chosen: string | null): void;
  choice(): HeroChoice | null;
  look(): LobbyLook;
  choose(id: string, appearance?: HeroAppearance): Promise<void>;
  preview(id: string | null): Promise<void>;
  body(): NameBody | null;
}

export function createHeroPick(parts: HeroPickParts): HeroPick {
  let picked: string | null = parts.chosen;
  let previewed: string | null = null;
  const current = (): string => {
    const saved: string | undefined = parts.standing().hero;
    return saved !== undefined && !plainHero(saved) ? saved : picked ?? parts.content.player.hero.id;
  };
  const situation = (): HeroSituation => ({ standing: parts.standing(), chosen: current(), entered: parts.entered() });
  const choice = (): HeroChoice | null => heroChoice(parts.content, situation());
  return {
    get chosen(): string {
      return current();
    },
    reset(next: string | null): void {
      picked = next;
      previewed = null;
    },
    choice,
    look(): LobbyLook {
      const shown: string = shownHero(choice(), previewed) ?? current();
      return { equipped: parts.standing().equipped, rig: heroRig(parts.content, shown) };
    },
    async choose(id: string, appearance?: HeroAppearance): Promise<void> {
      const switching: boolean = id !== picked;
      if (!plainHero(id) || (!switching && appearance === undefined) || heroLocked(situation())) return;
      picked = id;
      parts.keep(id, appearance);
      if (!switching) return;
      parts.restage();
      await parts.load(id);
      if (picked !== id) return;
      parts.restage();
      await parts.settled();
    },
    async preview(id: string | null): Promise<void> {
      if (previewed === id || (id !== null && !plainHero(id))) return;
      previewed = id;
      parts.restage();
      if (id === null || heroLocked(situation())) return;
      await parts.load(id);
      if (previewed === id) parts.restage();
    },
    body(): NameBody | null {
      return nameBodyOf(parts.content, picked);
    },
  };
}
