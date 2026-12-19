import { loadDrive, type GatePose } from './gate-drive.ts';
import { Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import type { World } from '../../sim/world/types.ts';
import { gatePoint, gateSite, type GateSite, type GateStyle } from './gate-sites.ts';
import { shoreKit, STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';

export interface GateEvent extends ReadonlyVec2 {
  readonly type: `gate_${GateStyle}_start` | 'gate_stop';
}

interface RoadGate {
  update(world: World, dt: number): void;
  takeEvents(): GateEvent[];
}

const opened: WeakMap<World, Map<string, number>> = new WeakMap<World, Map<string, number>>();
const GATE = { reach: 8, clearBy: 2, margin: 0.5, inset: 1 } as const;
const duration: Readonly<Record<GateStyle, number>> = { thorn: 1.85, lock: 2.3, sun: 2.18, sift: 1.72, parish: 2.05 };

export function gateMotion(site: GateSite, pose: GatePose): RoadGate {
  let direction: number = 1;
  const events: GateEvent[] = [];
  let progress: number = 0;
  function advance(pos: ReadonlyVec2, grid: NavGrid, dt: number): void {
    const along: number = site.acrossX ? pos.z - site.z : pos.x - site.x;
    const across: number = site.acrossX ? pos.x - site.x : pos.z - site.z;
    const near: boolean = Math.abs(across) <= site.width / 2 + GATE.margin && Math.abs(along) < GATE.reach;
    if (progress === 0 && !near) return;
    const edge: number = site.width / 2 - GATE.inset;
    if (progress === 0 && Math.abs(along) > GATE.inset && !lineWalkable(grid, pos, gatePoint(site, 0, Math.max(-edge, Math.min(edge, across))))) return;
    if (progress === 0) direction = (site.acrossX ? along : -along) < 0 ? -1 : 1;
    if (progress === 0) events.push({ type: `gate_${site.style}_start`, x: site.x, z: site.z });
    const clearance: number = near ? (GATE.reach - Math.abs(along)) / (GATE.reach - GATE.clearBy) : 0;
    progress = Math.min(1, Math.max(progress + dt / duration[site.style], clearance));
    if (progress === 1) events.push({ type: 'gate_stop', x: site.x, z: site.z });
    pose(direction * progress * progress * (3 - 2 * progress));
  }
  return {
    update(world: World, dt: number): void {
      if (progress === 1 || dt <= 0) return;
      const seen: Map<string, number> | undefined = opened.get(world);
      if (progress === 0 && seen?.has(world.zone.id) === true) {
        progress = 1;
        pose(seen.get(world.zone.id) ?? 1);
        return;
      }
      advance(world.player.pos, world.grid, dt);
      if (progress > 0) {
        if (seen) seen.set(world.zone.id, direction);
        else opened.set(world, new Map<string, number>([[world.zone.id, direction]]));
      }
    },
    takeEvents(): GateEvent[] {
      return events.splice(0);
    },
  };
}

export async function buildGate(loader: GLTFLoader, content: Content, zone: ZoneDef, parent: Group): Promise<RoadGate | undefined> {
  const kit = shoreKit(zone);
  if (!kit || STONE_ONLY) return undefined;
  const site: GateSite | undefined = gateSite(content, zone);
  if (!site) return undefined;
  const dressing = propDressing(zone);
  const frame: Group = new Group();
  frame.position.set(site.x, zone.floorHeight, site.z);
  frame.rotation.y = site.acrossX ? 0 : Math.PI / 2;
  const pose: GatePose = await loadDrive(loader, frame, site);
  frame.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh)) return;
    const source: unknown = child.material;
    if (source instanceof MeshStandardMaterial) child.material = dressedProp(content, kit.surfaces, source, dressing);
    child.castShadow = true;
    child.receiveShadow = true;
  });
  parent.add(frame);
  return gateMotion(site, pose);
}
