import { Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { weatherGear } from './mill-finish.ts';
import { millFlow } from './mill-flow.ts';
import { MILL, MILL_MODELS, MILL_SURFACES, millPoint, millSite, type MillSite } from './mill-site.ts';
import { shoreKit, STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';

const DRIVE = { teeth: 48, pinion: 16, pitch: 0.03, radius: 0.31, rod: 1.43, hub: -0.36, height: 3.45, period: 10.8, near: 24, cutoff: 42 } as const;

const DEPTH = { wheel: -2.96, gears: -1.66, piston: -1.27, sound: -1.6, edge: 1 } as const;
const PUMP: number = DRIVE.hub + (DRIVE.teeth + DRIVE.pinion) * DRIVE.pitch;
const BEATS = [
  { type: 'mill_rush', rate: 6, phase: 0.04, at: -3 },
  { type: 'mill_pump', rate: DRIVE.teeth / DRIVE.pinion, phase: 0.93, at: PUMP },
  { type: 'mill_creak', rate: 2, phase: 0.18, at: DRIVE.hub },
  { type: 'mill_lap', rate: 12, phase: 0.43, at: -1.9 },
] as const;

export interface MillEvent extends ReadonlyVec2 {
  readonly type: 'mill_rush' | 'mill_pump' | 'mill_creak' | 'mill_lap';
}

interface Mill {
  covers(point: ReadonlyVec2): boolean;
  update(pos: ReadonlyVec2, dt: number): void;
  takeEvents(): MillEvent[];
  dispose(): void;
}

interface Stroke {
  readonly wheel: number;
  readonly shaft: number;
  readonly crank: number;
  readonly pin: number;
  readonly lift: number;
  readonly tilt: number;
}

export function stroke(turn: number): Stroke {
  const wheel: number = turn * Math.PI * 2;
  const crank: number = -wheel * DRIVE.teeth / DRIVE.pinion;
  const pin: number = DRIVE.radius * Math.cos(crank);
  const lift: number = DRIVE.radius * Math.sin(crank);
  const tilt: number = -Math.asin(pin / DRIVE.rod);
  return { wheel, shaft: crank + Math.PI / DRIVE.pinion, crank, pin, lift, tilt };
}

export async function buildMill(loader: GLTFLoader, content: Content, zone: ZoneDef, parent: Group): Promise<Mill | undefined> {
  if (STONE_ONLY || !shoreKit(zone)) return undefined;
  const site: MillSite | undefined = millSite(content, zone);
  if (!site) return undefined;
  const root: Group = new Group();
  root.position.set(site.x, zone.floorHeight, site.z);
  root.rotation.y = site.west ? Math.PI / 2 : 0;
  const dressing = propDressing(zone);
  const parts: Group[] = await Promise.all(MILL_MODELS.map(async (path: string): Promise<Group> => (await loadModel(loader, path)).scene.clone())).catch((error: unknown): Group[] => {
    warnInConsole(`Waterwheel unavailable in ${zone.id}: ${String(error)}`);
    return [];
  });
  const [frame, wheel, drive, shaft, rod, ram] = parts;
  if (!frame || !wheel || !drive || !shaft || !rod || !ram) return undefined;
  root.add(...parts);
  root.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh)) return;
    const material: unknown = part.material;
    if (material instanceof MeshStandardMaterial) {
      if (material.name === 'glow') part.visible = false;
      else part.material = dressedProp(content, MILL_SURFACES, material, dressing);
    }
    part.castShadow = true;
    part.receiveShadow = true;
  });
  const worn = [...weatherGear(drive, DRIVE.teeth * DRIVE.pitch), ...weatherGear(shaft, DRIVE.pinion * DRIVE.pitch)];
  const flow = millFlow(root);
  wheel.position.set(DRIVE.hub, DRIVE.height, DEPTH.wheel);
  drive.position.set(DRIVE.hub, DRIVE.height, DEPTH.gears);
  shaft.position.set(PUMP, DRIVE.height, DEPTH.gears);
  const events: MillEvent[] = [];
  let turns: number = 0;
  const pose = (): void => {
    const p: Stroke = stroke(turns);
    wheel.rotation.z = drive.rotation.z = p.wheel;
    shaft.rotation.z = p.shaft;
    rod.position.set(PUMP + p.pin, DRIVE.height + p.lift, DEPTH.piston);
    rod.rotation.z = p.tilt;
    ram.position.set(PUMP, rod.position.y - DRIVE.rod * Math.cos(p.tilt), DEPTH.piston);
    flow.update(turns * DRIVE.period, p.crank);
  };
  pose();
  parent.add(root);
  return {
    covers(point: ReadonlyVec2): boolean {
      const across: number = site.west ? point.z - site.z : point.x - site.x;
      const depth: number = site.west ? point.x - site.x : point.z - site.z;
      return Math.abs(across) < MILL.width / 2 && depth < 0 && depth > -DEPTH.edge;
    },
    update(pos: ReadonlyVec2, dt: number): void {
      const distance: number = Math.hypot(pos.x - site.x, pos.z - site.z);
      root.visible = distance < DRIVE.cutoff;
      if (!root.visible || dt <= 0) return;
      const last: number = turns;
      turns += dt / DRIVE.period;
      pose();
      if (distance > DRIVE.near) return;
      for (const { type, rate, phase, at } of BEATS) {
        if (Math.floor(last * rate - phase) !== Math.floor(turns * rate - phase)) events.push({ type, ...millPoint(site, at, DEPTH.sound) });
      }
    },
    takeEvents(): MillEvent[] {
      return events.splice(0);
    },
    dispose(): void {
      for (const mat of worn) mat.dispose();
      flow.dispose();
    },
  };
}
