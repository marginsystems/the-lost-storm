import { forgeBank } from './forge-bank.ts';
import { forgeFire } from './forge-fire.ts';
import { Vector3, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { weatherGear } from './mill-finish.ts';
import { FORGE_MODELS, FORGE_SURFACES, forgeSite } from './wind-site.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { STONE_ONLY } from './shore-kits.ts';
import { dressedProp, propDressing } from './surfaces.ts';
import { forgeSparks } from './forge-sparks.ts';

const GEAR = { teeth: 40, pinion: 20, sector: 10, pitch: 0.03, period: 3.6, fall: 0.41, rebound: 0.056, settle: 0.17 } as const;
const SITE = { rise: 0.3, scale: 0.86, center: -1.15, y: 4.35, rear: -1.61, front: -1.2, ram: 0.63, near: 27, cutoff: 46 } as const;
const HEAT = {
  billet: 0xff600c,
  hearth: 0xff3206,
  orange: 0xff741f,
  power: 1.78,
  glow: 0.43,
  flash: 12,
  decay: 14,
  light: 5.8,
  range: 7.5,
  lampY: 1.94,
  lampZ: 0.72,
  furnaceX: 2.85,
  bankX: -2.65,
  bankZ: 1.65,
  bankLight: 4.2,
} as const;
const LIFT = (GEAR.period * 2 * GEAR.sector) / GEAR.teeth;
const HIT = LIFT + GEAR.fall;
const STROKE = GEAR.sector * GEAR.pitch * Math.PI * 2;
const CUES = [
  { type: 'forge_lift', time: 0, x: SITE.center, z: SITE.rear },
  { type: 'forge_drop', time: LIFT, x: SITE.center, z: SITE.front },
  { type: 'forge_hit', time: HIT, x: SITE.ram, z: SITE.front },
] as const;

export interface ForgeEvent extends ReadonlyVec2 {
  readonly type: (typeof CUES)[number]['type'];
}

interface Forge {
  readonly lamps: { point: Vector3; color: Color; intensity: number; distance: number; decay: number }[];
  update(pos: ReadonlyVec2, dt: number): void;
  takeEvents(): ForgeEvent[];
  dispose(): void;
}

interface Motion {
  readonly drive: number;
  readonly pin: number;
  readonly sector: number;
  readonly height: number;
  readonly stroke: number;
  readonly age: number;
}

export function forgeMotion(time: number): Motion {
  const stroke = Math.floor(time / GEAR.period);
  const phase = time - stroke * GEAR.period;
  const drive = (time * Math.PI) / GEAR.period;
  const age = phase - HIT;
  const bounce = Math.max(0, age) / GEAR.settle;
  const height = phase < LIFT ? (STROKE * phase) / LIFT : age < 0 ? STROKE * (1 - ((phase - LIFT) / GEAR.fall) ** 2) : bounce < 1 ? GEAR.rebound * 4 * bounce * (1 - bounce) : 0;
  return { drive, pin: (Math.PI - drive * GEAR.teeth) / GEAR.pinion, sector: drive + Math.PI / GEAR.teeth, height, stroke, age };
}

export function forgeCues(previous: number, time: number, site: ReadonlyVec2): ForgeEvent[] {
  const events: ForgeEvent[] = [];
  for (const { type, x, z, time: offset } of CUES) {
    if (Math.floor((previous - offset) / GEAR.period) < Math.floor((time - offset) / GEAR.period)) events.push({ type, x: site.x + SITE.scale * x, z: site.z + SITE.scale * z });
  }
  return events;
}

export async function buildForge(loader: GLTFLoader, content: Content, zone: ZoneDef, parent: Group): Promise<Forge | undefined> {
  if (STONE_ONLY) return undefined;
  const site = forgeSite(content, zone);
  if (!site) return undefined;
  const root = new Group();
  root.scale.setScalar(SITE.scale);
  root.position.set(site.x, heightAt(zone, site.x, site.z) + SITE.rise, site.z);
  const parts = await Promise.all(FORGE_MODELS.map(async (name: string): Promise<Group> => (await loadModel(loader, name)).scene.clone())).catch((error: unknown): Group[] => {
    warnInConsole('Forge unavailable: ' + String(error));
    return [];
  });
  const [works, drive, pin, sector, ram] = parts;
  if (!works || !drive || !pin || !sector || !ram) return undefined;
  root.add(...parts);
  const dressing = { ...propDressing(zone), lift: false };
  const iron = new MeshStandardMaterial({ color: 0x403c3b, metalness: 0.52, roughness: 0.54 });
  const coal = new MeshStandardMaterial({ color: 0x250f06, emissive: 0xff6109, emissiveIntensity: 1.31 });
  const rear = new MeshStandardMaterial({ color: 0x443e37, metalness: 0.65, roughness: 0.63 });
  const billet = new MeshStandardMaterial({ color: 0x301202, emissive: HEAT.billet, emissiveIntensity: HEAT.power });
  const hearth = new MeshStandardMaterial({ color: 0x301202, emissive: HEAT.hearth, emissiveIntensity: HEAT.glow });
  const metals: Readonly<Record<string, MeshStandardMaterial>> = { iron, rear, billet, hot: coal, ember: hearth };
  root.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh)) return;
    const mat: unknown = part.material;
    if (!(mat instanceof MeshStandardMaterial)) return;
    part.material = metals[mat.name] ?? dressedProp(content, FORGE_SURFACES, mat, dressing);
    part.castShadow = true;
    part.receiveShadow = true;
  });
  const owned = [iron, coal, rear, billet, hearth, ...weatherGear(sector, GEAR.teeth * GEAR.pitch), ...weatherGear(pin, GEAR.pinion * GEAR.pitch)];
  drive.position.set(SITE.center, SITE.y, SITE.rear);
  pin.position.set(SITE.center - (GEAR.teeth + GEAR.pinion) * GEAR.pitch, SITE.y, SITE.rear);
  sector.position.set(SITE.center, SITE.y, SITE.front);
  const lamps: Forge['lamps'] = [SITE.ram, HEAT.furnaceX].map((x) => ({
    point: root.position.clone().add(new Vector3(x, HEAT.lampY, HEAT.lampZ).multiplyScalar(SITE.scale)),
    color: new Color(HEAT.orange),
    intensity: HEAT.light,
    distance: HEAT.range,
    decay: 2,
  }));
  lamps.push({
    point: root.position.clone().add(new Vector3(SITE.center, SITE.y, 0).multiplyScalar(SITE.scale)),
    color: new Color(0xffdeb4),
    intensity: 4.2,
    distance: 4,
    decay: 2,
  });
  lamps.push({
    point: root.position.clone().add(new Vector3(HEAT.bankX, HEAT.lampY, HEAT.bankZ).multiplyScalar(SITE.scale)),
    color: new Color(HEAT.orange),
    intensity: HEAT.bankLight,
    distance: HEAT.range,
    decay: 2,
  });
  const bank = await forgeBank(loader, content, zone, root);
  const sparks = forgeSparks(root);
  const fire = forgeFire(root);
  const events: ForgeEvent[] = [];
  let seconds = 0;
  const pose = (): void => {
    const p = forgeMotion(seconds);
    drive.rotation.z = p.drive;
    pin.rotation.z = p.pin;
    sector.rotation.z = p.sector;
    ram.position.y = p.height;
    sparks.update(p.age, p.stroke, seconds);
    fire.update(seconds);
    const flare = p.age < 0 ? 0 : Math.exp(-HEAT.decay * p.age);
    const lamp = lamps[0];
    if (lamp) lamp.intensity = HEAT.light + HEAT.flash * flare;
    billet.emissiveIntensity = HEAT.power * (1 + flare);
    hearth.emissiveIntensity = HEAT.glow * (1 + 0.13 * Math.sin(7 * seconds) + 0.08 * Math.sin(13 * seconds));
  };
  pose();
  parent.add(root);
  return {
    lamps,
    update(pos: ReadonlyVec2, dt: number): void {
      const distance = Math.hypot(pos.x - site.x, pos.z - site.z);
      root.visible = distance < SITE.cutoff;
      if (!root.visible || dt <= 0) return;
      const last = seconds;
      seconds += dt;
      pose();
      if (distance < SITE.near) events.push(...forgeCues(last === 0 ? -Number.EPSILON : last, seconds, site));
    },
    takeEvents(): ForgeEvent[] {
      return events.splice(0);
    },
    dispose(): void {
      sparks.dispose();
      for (const mesh of bank) mesh.dispose();
      fire.dispose();
      for (const mat of owned) mat.dispose();
    },
  };
}
