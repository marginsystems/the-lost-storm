import type { Content } from '../sim/content/types.ts';
import type { Bar } from '../sim/skill-book.ts';
import { chooseAhead } from '../sim/hero.ts';
import type { SaveData } from '../sim/save.ts';
import { adoptWorld } from '../sim/world/adopt.ts';
import type { Command, ItemInstance, World } from '../sim/world/types.ts';
import { warnInConsole } from './backend/console-log.ts';
import type { KeyValueStore } from './backend/backend.ts';
import type { SwitchableBackend } from './backend/switchable.ts';
import type { ArrivalPart } from './cover/load-progress.ts';
import { readHero, startingHero } from './lobby/hero-choice.ts';
import type { HeroPick } from './lobby/hero-pick.ts';
import type { BuiltZone } from './transition.ts';

export interface CharacterSwitchDeps {
  readonly content: Content;
  readonly world: World;
  readonly backend: SwitchableBackend;
  readonly store: KeyValueStore;
  readonly pick: HeroPick;
  readonly queue: Command[];
  readonly titleBar: { current: Bar };
  readonly rereads: readonly (() => void)[];
  forget(known: boolean): void;
  dress(hero: string): Promise<void>;
  rebuild(): Promise<BuiltZone>;
  areaAhead(): void;
  standHero(): Promise<void>;
}

export interface CharacterSwitch {
  readonly carried: () => readonly ArrivalPart[];
  switched(): Promise<void>;
  ready(): Promise<void>;
}

export function createCharacterSwitch(deps: CharacterSwitchDeps): CharacterSwitch {
  const { content, world, queue } = deps;
  let stale: boolean = false;
  let stood: string | null = null;
  const standChosen = async (): Promise<void> => {
    const wanted: string = JSON.stringify([world.player.hero, world.player.appearance ?? null]);
    if (wanted === stood) return;
    stood = wanted;
    await deps.standHero().catch((error: unknown): void => {
      stood = null;
      warnInConsole(`Standing the chosen hero failed: ${String(error)}`);
    });
  };
  const outOfDate = (): boolean => stale;
  return {
    carried: (): readonly ArrivalPart[] => (stale ? [] : ['world']),
    async switched(): Promise<void> {
      const next: SaveData | null = await deps.backend.reopen();
      const kept: string | null = next === null ? readHero(deps.store, content) : null;
      const now: number = Date.now();
      const stash: readonly (ItemInstance | null)[] | null = deps.backend.stash();
      adoptWorld(world, { now, seed: now >>> 0, save: next, opening: true, stash, gold: deps.backend.gold(), ...(kept === null ? {} : { hero: kept }) });
      deps.pick.reset(startingHero(content, next === null ? null : world.player.hero, kept));
      queue.length = 0;
      stale = true;
      stood = null;
      deps.titleBar.current = world.player.bar;
      deps.forget(next !== null);
      for (const reread of deps.rereads) reread();
      await deps.dress(deps.pick.chosen).catch((error: unknown): void => {
        warnInConsole(`Loading the body of the chosen character failed: ${String(error)}`);
      });
      if (outOfDate()) deps.areaAhead();
    },
    async ready(): Promise<void> {
      const chose: boolean = chooseAhead(world, queue);
      if (!stale) {
        if (chose) await standChosen();
        return;
      }
      const chosen: Command[] = queue.splice(0, queue.length);
      let built: BuiltZone;
      try {
        built = await deps.rebuild();
      } finally {
        queue.unshift(...chosen);
      }
      stale = false;
      await built.ready;
    },
  };
}
