import type { Camera, Color, Object3D, Ray } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { WorldEvent, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { Effects } from './effects.ts';
import type { LootTouch } from './loot-landing.ts';
import type { MomentWeight } from './time-moment.ts';
import type { FlameSite } from './torch-flames.ts';
import type { MomentCompiler } from './moment-warm.ts';
import type { MomentView, MomentViewDeps } from './moment-view.ts';
import { createMomentView } from './moment-view.ts';
import type { PortalLook } from './portal-look.ts';
import type { PortalView } from './portal-view.ts';
import { createPortalView } from './portal-view.ts';
import type { WornPiece } from './worn-light.ts';
import type { WardView } from './ward-view.ts';
import { createWardView } from './ward-view.ts';

export const MOMENT_EFFECTS = {
  missWarning: 3,
} as const;

export interface MomentEffects extends Effects {
  warmMoments(): Promise<void>;
  momentsAhead(zone: ZoneDef): Promise<readonly Object3D[]>;
  showWarm(x: number, z: number): () => void;
  portalHit(ray: Ray): boolean;
  dressPortal(look: PortalLook): void;
  readonly ready: Promise<void>;
}

export function momentEffects(effects: Effects, deps: MomentViewDeps, compiler: MomentCompiler, camera: Camera): MomentEffects {
  const moments: MomentView = createMomentView(deps);
  const wards: WardView = createWardView(deps.scene, deps.tier.name === 'mobile');
  const portals: PortalView = createPortalView(deps.scene, deps.particles);
  const ready: Promise<void> = moments.warm(compiler, camera);
  let warned: number = 0;
  return {
    handle(events: readonly WorldEvent[], world: World): void {
      effects.handle(events, world);
      moments.handle(events);
    },
    update(dt: number, world: World): void {
      effects.update(dt, world);
      moments.update(dt, world);
      wards.update(dt, world);
      portals.update(dt, world);
      if (import.meta.env.DEV && world.strikeMisses >= MOMENT_EFFECTS.missWarning && world.strikeMisses !== warned) {
        warned = world.strikeMisses;
        warnInConsole(`Moment strikes: ${world.strikeMisses} strikes in a row found no clear spot in ${world.zone.id}`);
      }
    },
    lootTouched: (touches: readonly LootTouch[]): void => effects.lootTouched(touches),
    clickMarker(x: number, z: number, hostile: boolean): void {
      effects.clickMarker(x, z, hostile);
    },
    strikeRoad(x: number, z: number): void {
      effects.strikeRoad(x, z);
    },
    showWorn: (pieces: readonly WornPiece[], world: World): Color | null => effects.showWorn(pieces, world),
    takeMoment(): MomentWeight | null {
      return effects.takeMoment();
    },
    setTorches(points: readonly FlameSite[]): void {
      effects.setTorches(points);
    },
    clear(): void {
      effects.clear();
      moments.clear();
      wards.clear();
      portals.clear();
    },
    showKeepers(): () => void {
      return effects.showKeepers();
    },
    portalHit(ray: Ray): boolean {
      return portals.hit(ray);
    },
    dressPortal: (look: PortalLook): void => portals.dress(look),
    warmMoments: (): Promise<void> => moments.warm(compiler, camera),
    async momentsAhead(zone: ZoneDef): Promise<readonly Object3D[]> {
      if (zone.moments === null) return [];
      await moments.dressAhead(compiler, camera);
      return moments.standIns();
    },
    showWarm(x: number, z: number): () => void {
      const hideMoments: () => void = moments.showWarm(x, z);
      const hideKeepers: () => void = effects.showKeepers();
      return (): void => {
        hideMoments();
        hideKeepers();
      };
    },
    ready,
    get hurt(): number {
      return effects.hurt;
    },
  };
}
