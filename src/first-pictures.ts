import type { World } from '../sim/world/types.ts';
import type { Timers } from './backend/backend.ts';
import { within } from './bounded-wait.ts';
import { createBrowserTimers } from './browser-timers.ts';
import { surfacesAfter, surfacesWhole } from './render/surfaces.ts';
import { zoneSurfaces } from './render/zone-assets.ts';

export interface FirstPicturesDeps {
  readonly after: Promise<unknown>;
  readonly world: Pick<World, 'content' | 'zone'>;
  readonly waitMs: number;
  readonly hold?: (first: Promise<unknown>) => void;
  readonly whole?: (surfaces: ReadonlySet<string>) => Promise<boolean>;
  readonly timers?: Timers;
}

export function firstPictures({ after, world, waitMs, hold = surfacesAfter, whole = surfacesWhole, timers = createBrowserTimers() }: FirstPicturesDeps): () => Promise<void> {
  hold(after);
  return async (): Promise<void> => {
    await within(whole(zoneSurfaces(world.content, world.zone)), timers, waitMs);
  };
}
