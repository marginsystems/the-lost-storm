import type { TurnGate } from './paced-work.ts';
import type { ZoneResources } from './zone-assets.ts';

export interface NearLoads {
  readonly gate: TurnGate;
  live(): boolean;
  readonly model: (path: string) => Promise<unknown>;
  readonly surface: (id: string) => Promise<void>;
}

export async function preloadNearby(resources: ZoneResources, loads: NearLoads): Promise<void> {
  const models: Iterator<string> = resources.models.values();
  const surfaces: Iterator<string> = resources.surfaces.values();
  const drain = async (items: Iterator<string>, start: (id: string) => Promise<unknown>): Promise<void> => {
    if (!loads.live()) return;
    const item = items.next();
    if (item.done === true) return;
    await loads.gate.turn();
    if (!loads.live()) return;
    await Promise.allSettled([start(item.value)]);
    await drain(items, start);
  };
  await Promise.all([drain(models, loads.model), drain(models, loads.model), drain(surfaces, loads.surface)]);
}
