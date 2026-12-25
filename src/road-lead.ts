import type { Vec2 } from '../sim/math.ts';
import type { RoadBolts, RoadSight } from '../sim/world/road-bolts.ts';
import { createRoadBolts, stepRoadBolts } from '../sim/world/road-bolts.ts';
import type { World } from '../sim/world/types.ts';

export const ROAD_LEAD = {
  flash: 0.35,
  trauma: 0.08,
} as const;

export interface RoadLeadDeps {
  readonly sees: RoadSight;
  readonly strike: (x: number, z: number) => void;
  readonly flash: (power: number) => void;
  readonly trauma: (amount: number) => void;
  readonly sound: (at: Vec2) => void;
}

export interface RoadLead {
  update(dt: number, world: World): void;
}

export function createRoadLead(deps: RoadLeadDeps): RoadLead {
  const bolts: RoadBolts = createRoadBolts();
  return {
    update(dt: number, world: World): void {
      const at: Vec2 | null = dt > 0 ? stepRoadBolts(bolts, world, dt, deps.sees) : null;
      if (at === null) return;
      deps.strike(at.x, at.z);
      deps.flash(ROAD_LEAD.flash);
      deps.trauma(ROAD_LEAD.trauma);
      deps.sound(at);
    },
  };
}
