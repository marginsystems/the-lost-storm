import type { Scene } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import type { QualityName } from '../mobile/quality.ts';
import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import type { GraphicsPreset } from '../settings/settings.ts';
import { LIFE } from './life-data.ts';
import { placesFor } from './life-kinds.ts';
import type { Hero } from './life-motion.ts';
import type { LifeEvent, LifeView } from './life-view.ts';
import { createLifeView, lifeDensity } from './life-view.ts';
import { createMistLamps } from './mist-lamps.ts';
import type { RuinTide } from './ruin-tide.ts';
import { createRuinTide, ruinFeet } from './ruin-tide.ts';
import type { ShorePlace } from './shore-place.ts';
import type { ShoreProps } from './shore-props.ts';
import { createShoreProps } from './shore-props.ts';
import { useTerrain } from './terrain-lift.ts';
import type { VoidGlimpses } from './void-glimpse.ts';
import { createVoidGlimpses } from './void-glimpse.ts';
import { buildVoidView } from './void-view.ts';
import { wakeFloor } from './wake-ground.ts';
import type { WayLight } from './way-light.ts';
import type { ZoneBounce } from './zone-bounce.ts';
import { createZoneBounce } from './zone-bounce.ts';
import type { ViewFocus, ZoneView } from './zone-view-types.ts';

function flatGround(): number {
  return 0;
}

export function shoreLocal(at: ReadonlyVec2, facing: ReadonlyVec2, point: ReadonlyVec2): Hero {
  const dx: number = point.x - at.x;
  const dz: number = point.z - at.z;
  return { x: dx * facing.z - dz * facing.x, z: dx * facing.x + dz * facing.z };
}

export function buildShoreView(loader: GLTFLoader, content: Content, zone: ZoneDef, scene: Scene, quality: QualityName, commitLandscape: () => () => void): ZoneView {
  useTerrain(zone, content.props);
  const voidBounce: ZoneBounce = createZoneBounce(content, zone);
  const glimpses: VoidGlimpses = createVoidGlimpses(loader, content, zone.void?.glimpses ?? [], zone.floorHeight);
  const empty: ZoneView = buildVoidView(zone, quality, wakeFloor(content, zone), glimpses, createMistLamps(scene));
  const rocks: ShoreProps = createShoreProps(loader, content, zone.void?.shore ?? null, zone.floorHeight, quality === 'mobile');
  empty.group.add(rocks.group);
  const tide: RuinTide = createRuinTide(ruinFeet(content, zone.void?.glimpses[0] ?? null, WAKE_ARCH.scale), rocks.ruins, zone.floorHeight);
  const shoreLife: LifeView = createLifeView(LIFE, placesFor(LIFE, zone.id, 'shore'), lifeDensity(1, quality === 'mobile'));
  rocks.group.add(shoreLife.group);
  const endShore = commitLandscape();
  scene.add(empty.group);
  return {
    zone: empty.zone,
    group: empty.group,
    torches: empty.torches,
    flames: empty.flames,
    lightsVersion: empty.lightsVersion,
    ready: Promise.all([empty.ready, rocks.ready]).then((): void => undefined),
    setGraphics(preset: GraphicsPreset): void {
      empty.setGraphics(preset);
      rocks.setGraphics(preset);
      shoreLife.setDensity(lifeDensity(preset.effectsDensity, quality === 'mobile'));
    },
    withLamps: <T>(lamps: number, work: () => T): T => empty.withLamps(lamps, work),
    withDetail: rocks.withDetail,
    update(time: number, dt: number, world: World, focus: ViewFocus): void {
      const place: ShorePlace | null = rocks.follow(world, dt);
      empty.update(time, dt, world, focus);
      const drawn: ShorePlace | null = place === null ? null : { at: { x: place.at.x + world.shift.x, z: place.at.z + world.shift.z }, facing: place.facing };
      tide.step(glimpses, drawn, rocks.risen());
      if (drawn !== null) shoreLife.update(time, dt, shoreLocal(drawn.at, drawn.facing, world.player.pos), flatGround, []);
    },
    takeLifeEvents(): LifeEvent[] {
      return shoreLife.takeEvents();
    },
    wayLight: (world: World): WayLight | null => empty.wayLight(world),
    dispose(): void {
      endShore();
      voidBounce.dispose();
      shoreLife.dispose();
      rocks.dispose();
      empty.dispose();
    },
  };
}
