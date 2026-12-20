import { Vector3, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { bakedFinish, weatherGear } from './mill-finish.ts';
import { CRUSHER_MODELS, CRUSHER_SURFACES, crusherSite } from './crusher-site.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';
import { DRIVE, oreFeed } from './ore-feed.ts';
const SITE = { scale: 0.86, near: 25, cutoff: 46, width: 4.65, lip: 0.95 } as const;
const CUES = [
  { type: 'crusher_grind', time: 0, x: -DRIVE.radius, z: DRIVE.face },
  { type: 'crusher_break', time: DRIVE.hit, x: 0, z: DRIVE.axis },
  { type: 'crusher_spill', time: DRIVE.spill, x: 0, z: 0 },
] as const;
export interface CrusherEvent extends ReadonlyVec2 {
  readonly type: (typeof CUES)[number]['type'];
}
interface Crusher {
  covers(piece: ReadonlyVec2): boolean;
  readonly lamps: { point: Vector3; color: Color; intensity: number; distance: number; decay: number }[];
  update(pos: ReadonlyVec2, dt: number): void;
  takeEvents(): CrusherEvent[];
  dispose(): void;
}

export function crusherMotion(time: number): { left: number; right: number; motor: number } {
  const angle = (time * Math.PI) / DRIVE.period;
  return { left: -angle, right: angle + Math.PI / DRIVE.teeth, motor: (angle * DRIVE.teeth + Math.PI) / DRIVE.pinion };
}
export function crusherCues(previous: number, time: number, site: ReadonlyVec2): CrusherEvent[] {
  const events: CrusherEvent[] = [];
  for (const { type, x, z, time: offset } of CUES) {
    if (time >= offset && Math.floor((previous - offset) / DRIVE.period) < Math.floor((time - offset) / DRIVE.period))
      events.push({ type, x: site.x + SITE.scale * x, z: site.z + SITE.scale * z });
  }
  return events;
}

export async function buildCrusher(loader: GLTFLoader, content: Content, zone: ZoneDef, parent: Group): Promise<Crusher | undefined> {
  if (STONE_ONLY) return undefined;
  const site = crusherSite(content, zone);
  if (!site) return undefined;
  const root = new Group();
  root.scale.setScalar(SITE.scale);
  root.position.set(site.x, heightAt(zone, site.x, site.z), site.z);
  const parts = await Promise.all(CRUSHER_MODELS.map(async (name: string): Promise<Group> => (await loadModel(loader, name)).scene.clone())).catch((error: unknown): Group[] => {
    warnInConsole('Crusher unavailable: ' + String(error));
    return [];
  });

  const [works, left, motor, drum, ore] = parts;
  if (!works || !left || !motor || !drum || !ore) return undefined;
  const right = left.clone(),
    other = drum.clone();
  other.scale.x = -1;
  root.add(...parts, right, other);
  const dressing = { ...propDressing(zone), lift: false };
  const metals: Record<string, MeshStandardMaterial> = {
    glass: new MeshStandardMaterial({ color: 0xffd17c, emissive: 0xff911d, emissiveIntensity: 1.2 }),
    black: new MeshStandardMaterial({ color: 0x272731, metalness: 0.42, roughness: 0.58 }),
    tooth: new MeshStandardMaterial({ color: 0x74808e, roughness: 0.43, metalness: 0.53 }),
    ore: new MeshStandardMaterial({ color: 0x53413a, roughness: 0.86, flatShading: true }),
    vein: new MeshStandardMaterial({ color: 0xbe833c, metalness: 0.38, roughness: 0.61 }),
    mineral: bakedFinish('mineral'),
    timber: bakedFinish('timber'),
  };
  root.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh)) return;
    const mat: unknown = part.material;
    if (!(mat instanceof MeshStandardMaterial)) return;
    part.material = metals[mat.name] ?? dressedProp(content, CRUSHER_SURFACES, mat, dressing);
    part.castShadow = true;
    part.receiveShadow = true;
  });

  const owned = [...Object.values(metals), ...weatherGear(left, DRIVE.radius), ...weatherGear(right, DRIVE.radius), ...weatherGear(motor, DRIVE.radius / 2)];
  left.position.set(-DRIVE.radius, DRIVE.y, DRIVE.face);
  right.position.set(DRIVE.radius, DRIVE.y, DRIVE.face);
  motor.position.set(-DRIVE.radius * 2.5, DRIVE.y, DRIVE.face);
  drum.position.set(-DRIVE.radius, DRIVE.y, DRIVE.axis);
  other.position.set(DRIVE.radius, DRIVE.y, DRIVE.axis);
  const lamps: Crusher['lamps'] = [new Vector3(-3.88, 3.47, -0.94), new Vector3(3.74, 4.26, -0.94)].map((v) => ({
    point: root.position.clone().addScaledVector(v, SITE.scale),
    color: new Color(0xffa853),
    intensity: 2.45,
    distance: 6,
    decay: 2,
  }));
  const feed = oreFeed(root, ore);
  const events: CrusherEvent[] = [];
  let seconds = 0;
  const pose = (): void => {
    const motion = crusherMotion(seconds);
    drum.rotation.z = left.rotation.z = motion.left;
    other.rotation.z = right.rotation.z = motion.right;
    motor.rotation.z = motion.motor;
    feed.update(seconds);
  };
  pose();
  parent.add(root);
  return {
    lamps,
    covers(piece): boolean {
      return Math.abs(piece.x - site.x) < SITE.width && Math.abs(piece.z - site.z) < SITE.lip;
    },
    update(pos: ReadonlyVec2, dt: number): void {
      const distance = Math.hypot(pos.x - site.x, pos.z - site.z);
      root.visible = distance < SITE.cutoff;
      if (!root.visible || dt <= 0) return;
      const last = seconds;
      seconds += dt;
      pose();
      if (distance < SITE.near) events.push(...crusherCues(last === 0 ? -Number.EPSILON : last, seconds, site));
    },
    takeEvents(): CrusherEvent[] {
      return events.splice(0);
    },
    dispose(): void {
      feed.dispose();
      for (const mat of owned) mat.dispose();
    },
  };
}
