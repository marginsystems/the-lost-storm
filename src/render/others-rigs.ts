import type { Content } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import type { CharacterNeeds, Look } from '../../sim/wear.ts';
import { frameOf, heroBase, lookOf, wearKey, wornBasesOf } from '../../sim/wear.ts';
import type { Worn } from '../backend/live-protocol.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import { hasWear } from './character-loader.ts';

export const RIG_REQUESTS = {
  retryMs: 3000,
} as const;

export type LoadNeeds = (needs: CharacterNeeds) => Promise<void>;

export interface Dressed {
  readonly rig: string;
  readonly look: Look;
  readonly key: string;
}

export interface RigRequests {
  ready(dressed: Dressed): LoadedRig | null;
  request(dressed: Dressed): void;
}

export interface RigRequestsDeps {
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly load: LoadNeeds;
  readonly clock: () => number;
}

export function dressedFor(content: Content, hero: string | null, worn: Worn): Dressed {
  const rig: string = heroRig(content, hero);
  const look: Look = lookOf(content, rig, heroBase(content, rig), wornBasesOf(worn));
  return { rig, look, key: `${rig}#${look.wearables.join('|')}#${look.held.join('|')}` };
}

export function needsOf(content: Content, dressed: Dressed): CharacterNeeds {
  const frame: string = frameOf(content, dressed.rig);
  return { rigs: new Set<string>([dressed.rig]), wearables: new Set<string>(dressed.look.wearables.map((id: string): string => wearKey(frame, id))), attachments: new Set<string>(dressed.look.held) };
}

export function createRigRequests(deps: RigRequestsDeps): RigRequests {
  const { content, library } = deps;
  const loading: Set<string> = new Set<string>();
  const retryAt: Map<string, number> = new Map();

  const ready = (dressed: Dressed): LoadedRig | null => {
    const loaded: LoadedRig | undefined = library.rigs.get(dressed.rig);
    if (loaded === undefined || !hasWear(library, loaded.def.frame, dressed.look.wearables, dressed.look.held)) return null;
    return loaded;
  };

  return {
    ready,
    request(dressed: Dressed): void {
      if (loading.has(dressed.key) || (retryAt.get(dressed.key) ?? 0) > deps.clock()) return;
      loading.add(dressed.key);
      const fetch = async (): Promise<void> => {
        try {
          await deps.load(needsOf(content, dressed));
          if (ready(dressed) === null) retryAt.set(dressed.key, deps.clock() + RIG_REQUESTS.retryMs);
          else retryAt.delete(dressed.key);
        } catch {
          retryAt.set(dressed.key, deps.clock() + RIG_REQUESTS.retryMs);
        }
        loading.delete(dressed.key);
      };
      void fetch();
    },
  };
}
