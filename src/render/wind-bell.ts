import { Vector3, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { weatherGear } from './mill-finish.ts';
import { WIND_MODELS, WIND_SURFACES, windSite } from './wind-site.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';

const DRIVE = { teeth: 36, pinion: 24, pitch: 0.03, period: 10.2, gust: 0.29, frequency: 0.89, cutoff: 48, near: 28, drop: 0.035, lift: 0.44, swing: 0.31, start: 0.55 } as const;
const SCALE = 0.79;
const LANTERNS = { posts: [-3, 2.24], height: 2.39, forward: 0.22, color: 0xff9945, intensity: 6, distance: 6, decay: 2, glass: 0xffa64a, brightness: 0.86 } as const;
const SAILS = { stripe: 0xc34423, cloth: 0xffe6bb, count: 4 } as const;
const HUB = { x: -1.5, high: 5.1, low: 3.3, sails: -2.66, gears: -1, cam: -0.59, pivot: -0.21, bearing: 3.71, bell: 1.03 } as const;
const BEATS = [
  { type: 'rim_bell', rate: 1, phase: DRIVE.drop, at: HUB.bell, depth: HUB.cam },
  { type: 'rim_gears', rate: 1, phase: 0.66, at: HUB.x, depth: HUB.gears },
  { type: 'rim_canvas', rate: (SAILS.count * DRIVE.pinion) / DRIVE.teeth, phase: 0.3, at: HUB.x, depth: HUB.sails },
] as const;

export interface WindEvent extends ReadonlyVec2 {
  readonly type: (typeof BEATS)[number]['type'];
}

interface WindBell {
  readonly lamps: { point: Vector3; color: Color; intensity: number; distance: number; decay: number }[];
  update(pos: ReadonlyVec2, dt: number): void;
  takeEvents(): WindEvent[];
  dispose(): void;
}

export function windPose(seconds: number): { wheel: number; turns: number; hammer: number } {
  const turns = (((seconds + (DRIVE.gust * Math.sin(seconds * DRIVE.frequency)) / DRIVE.frequency) / DRIVE.period) * DRIVE.teeth) / DRIVE.pinion + DRIVE.start;
  const phase = turns - Math.floor(turns);
  const lift = phase < DRIVE.drop ? 1 - (phase / DRIVE.drop) ** 2 : Math.max(0, (phase - 1 + DRIVE.lift) / DRIVE.lift);
  return { turns, wheel: (-turns * Math.PI * 2 * DRIVE.pinion) / DRIVE.teeth, hammer: -DRIVE.swing * lift };
}

export async function buildWindBell(loader: GLTFLoader, content: Content, zone: ZoneDef, parent: Group): Promise<WindBell | undefined> {
  if (STONE_ONLY) return undefined;
  const site = windSite(content, zone);
  if (!site) return undefined;
  const root = new Group();
  root.scale.setScalar(SCALE);
  root.position.set(site.x, heightAt(zone, site.x, site.z), site.z);
  const parts = await Promise.all(WIND_MODELS.map(async (name: string): Promise<Group> => (await loadModel(loader, name)).scene.clone())).catch(
    (error: unknown): Group[] => {
      warnInConsole('Storm bell unavailable: ' + String(error));
      return [];
    },
  );
  const [tower, vanes, drive, pin, cam, hammer] = parts;
  if (!tower || !vanes || !drive || !pin || !cam || !hammer) return undefined;
  root.add(...parts);
  const dressing = { ...propDressing(zone), lift: false };
  const owned: MeshStandardMaterial[] = [];
  root.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh)) return;
    const material: unknown = part.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    if (material.name === 'lamp') {
      const lamp = new MeshStandardMaterial({ emissive: LANTERNS.glass, emissiveIntensity: LANTERNS.brightness });
      part.material = lamp;
      owned.push(lamp);
      return;
    }
    const mat = dressedProp(content, WIND_SURFACES, material, dressing);
    if ((material.name === 'stripe' || material.name === 'sail') && mat instanceof MeshStandardMaterial) {
      const fabric = mat.clone();
      fabric.side = DoubleSide;
      fabric.color.set(material.name === 'stripe' ? SAILS.stripe : SAILS.cloth);
      owned.push(fabric);
      part.material = fabric;
    } else part.material = mat;
    part.castShadow = true;
    part.receiveShadow = true;
  });
  owned.push(...weatherGear(drive, DRIVE.teeth * DRIVE.pitch), ...weatherGear(pin, DRIVE.pinion * DRIVE.pitch));
  vanes.position.set(HUB.x, HUB.high, HUB.sails);
  drive.position.set(HUB.x, HUB.high, HUB.gears);
  pin.position.set(HUB.x, HUB.low, HUB.gears);
  cam.position.set(HUB.x, HUB.low, HUB.cam);
  hammer.position.set(HUB.pivot, HUB.bearing, HUB.cam);
  const events: WindEvent[] = [];
  let seconds = 0;
  const pose = (): number => {
    const p = windPose(seconds);
    vanes.rotation.z = drive.rotation.z = p.wheel;
    cam.rotation.z = p.turns * Math.PI * 2;
    pin.rotation.z = cam.rotation.z + Math.PI / DRIVE.pinion;
    hammer.rotation.z = p.hammer;
    return p.turns;
  };
  let last = pose();
  parent.add(root);
  return {
    lamps: LANTERNS.posts.map((x) => ({
      point: root.position.clone().add(new Vector3(x, LANTERNS.height, LANTERNS.forward).multiplyScalar(SCALE)),
      color: new Color(LANTERNS.color),
      intensity: LANTERNS.intensity,
      distance: LANTERNS.distance,
      decay: LANTERNS.decay,
    })),
    update(pos: ReadonlyVec2, dt: number): void {
      const distance = Math.hypot(pos.x - site.x, pos.z - site.z);
      root.visible = distance < DRIVE.cutoff;
      if (!root.visible || dt <= 0) return;
      seconds += dt;
      const turns = pose();
      if (distance < DRIVE.near)
        for (const { type, rate, phase, at, depth } of BEATS) {
          if (Math.floor(last * rate - phase) !== Math.floor(turns * rate - phase)) events.push({ type, x: site.x + at * SCALE, z: site.z + depth * SCALE });
        }
      last = turns;
    },
    takeEvents(): WindEvent[] {
      return events.splice(0);
    },
    dispose(): void {
      for (const mat of owned) mat.dispose();
    },
  };
}
