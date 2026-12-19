import { Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import type { World } from '../../sim/world/types.ts';
import { loadModel } from './character-loader.ts';
import { gateModels, gatePoint, gateSite, type GateSite, type GateStyle } from './gate-sites.ts';
import { shoreKit, STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';

export interface GateEvent extends ReadonlyVec2 {
  readonly type: `gate_${GateStyle}_${'start' | 'stop'}`;
}

interface RoadGate {
  update(world: World, dt: number): void;
  takeEvents(): GateEvent[];
}

const opened: WeakMap<World, Set<string>> = new WeakMap<World, Set<string>>();
const GATE = { reach: 8, clearBy: 2, margin: 0.5, inset: 1, drop: 3.5, span: 9, pierOffset: 0.48 } as const;
const duration: Readonly<Record<GateStyle, number>> = { thorn: 0.82, lock: 0.66, sun: 0.94 };

export function gateMotion(site: GateSite, panel: Group): RoadGate {
  const events: GateEvent[] = [];
  let progress: number = 0;
  function advance(pos: ReadonlyVec2, grid: NavGrid, dt: number): void {
    const along: number = site.acrossX ? pos.z - site.z : pos.x - site.x;
    const across: number = site.acrossX ? pos.x - site.x : pos.z - site.z;
    const near: boolean = Math.abs(across) <= site.width / 2 + GATE.margin && Math.abs(along) < GATE.reach;
    if (progress === 0 && !near) return;
    const edge: number = site.width / 2 - GATE.inset;
    if (progress === 0 && Math.abs(along) > GATE.inset && !lineWalkable(grid, pos, gatePoint(site, 0, Math.max(-edge, Math.min(edge, across))))) return;
    if (progress === 0) events.push({ type: `gate_${site.style}_start`, x: site.x, z: site.z });
    const clearance: number = near ? (GATE.reach - Math.abs(along)) / (GATE.reach - GATE.clearBy) : 0;
    progress = Math.min(1, Math.max(progress + dt / duration[site.style], clearance));
    if (progress === 1) events.push({ type: `gate_${site.style}_stop`, x: site.x, z: site.z });
    panel.position.y = -GATE.drop * progress * progress * (3 - 2 * progress);
    panel.visible = progress < 1;
  }
  return {
    update(world: World, dt: number): void {
      if (progress === 1 || dt <= 0) return;
      const seen: Set<string> | undefined = opened.get(world);
      if (progress === 0 && seen?.has(world.zone.id) === true) {
        progress = 1;
        panel.visible = false;
        return;
      }
      advance(world.player.pos, world.grid, dt);
      if (progress > 0) {
        if (seen) seen.add(world.zone.id);
        else opened.set(world, new Set<string>([world.zone.id]));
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
  const [panelPath, pierPath, trackPath] = gateModels(site.style);
  const [door, pillar, rail] = await Promise.all([loadModel(loader, panelPath), loadModel(loader, pierPath), loadModel(loader, trackPath)]);
  const frame: Group = new Group();
  frame.position.set(site.x, zone.floorHeight, site.z);
  frame.rotation.y = site.acrossX ? 0 : Math.PI / 2;
  const panel: Group = door.scene.clone();
  panel.scale.x = site.width / GATE.span;
  const track: Group = rail.scene.clone();
  track.scale.x = panel.scale.x;
  frame.add(panel, track);
  for (const side of [-1, 1]) {
    const pier: Group = pillar.scene.clone();
    pier.position.x = side * (site.width / 2 + GATE.pierOffset);
    frame.add(pier);
  }
  frame.traverse((child: Object3D): void => {
    if (!(child instanceof Mesh)) return;
    const source: unknown = child.material;
    if (source instanceof MeshStandardMaterial) child.material = dressedProp(content, kit.surfaces, source, dressing);
    child.castShadow = true;
    child.receiveShadow = true;
  });
  parent.add(frame);
  return gateMotion(site, panel);
}
