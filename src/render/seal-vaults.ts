import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Vault } from '../../sim/content/regalia.ts';
import type { Content, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { loadModel } from './character-loader.ts';
import { dressedProp, propDressing, type PropDressing } from './surfaces.ts';
import { liftAt } from './terrain-lift.ts';
import { VAULT_MOTION, vaultHeat, vaultPose, type VaultPose } from './vault-motion.ts';
import { vaultDress, vaultModel } from './vault-site.ts';

const SITE = {
  yaw: Math.PI / 4,
  walls: 8,
  variants: 4,
  wallReach: 1.36,
  shackle: { x: -0.2, y: -0.012, z: -0.42 },
  drape: 0.3,
  level: 0.01,
} as const;

const LAMP = { x: 0.7, y: 3.3, z: 2.1, distance: 13, decay: 1.7, strength: 46, steady: 0.8, breath: 0.2 } as const;

const LIGHT: Readonly<Record<Vault, { readonly color: string; readonly cast: string; readonly strength: number }>> = {
  kiln: { color: '#ff6a1c', cast: '#ffa868', strength: 0.75 },
  glacier: { color: '#85e8ff', cast: '#b8e2f2', strength: 0.8 },
  sluice: { color: '#65dfbe', cast: '#b4e4d2', strength: 0.8 },
  folio: { color: '#ffc27a', cast: '#ffd6a2', strength: 0.8 },
};

export interface VaultLamp {
  readonly point: Vector3;
  readonly color: Color;
  readonly intensity: number;
  readonly distance: number;
  readonly decay: number;
}

export interface VaultView {
  readonly lamps: readonly VaultLamp[];
  update(flags: Readonly<Record<string, string>>, dt: number): void;
  dispose(): void;
}

interface Door {
  readonly seal: string;
  readonly root: Group;
  readonly drum: Group;
  readonly bonds: Object3D;
  readonly lock: Group;
  readonly shackle: Object3D;
  readonly ember: MeshStandardMaterial;
  readonly owned: readonly { dispose(): void }[];
  readonly cast: Color;
  readonly strength: number;
  time: number;
  progress: number | null;
}

type Dress = (material: Material) => Material;

function isGeometry(value: unknown): value is BufferGeometry {
  return value instanceof BufferGeometry;
}

function dressMeshes(part: Object3D, dress: Dress): Object3D {
  part.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const worn: unknown = object.material;
    if (worn instanceof MeshStandardMaterial) object.material = dress(worn);
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return part;
}

export function wallMatrix(index: number): Matrix4 {
  const angle: number = (index / SITE.walls) * Math.PI * 2;
  return new Matrix4().makeRotationY(angle + Math.PI / 2).setPosition(Math.cos(angle) * SITE.wallReach, 0, -Math.sin(angle) * SITE.wallReach);
}

function wallsOf(variant: number, panel: Object3D): InstancedMesh[] {
  const places: number[] = Array.from({ length: SITE.walls }, (_: unknown, index: number): number => index).filter((index: number): boolean => index % SITE.variants === variant);
  const built: InstancedMesh[] = [];
  panel.updateWorldMatrix(true, true);
  panel.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const shape: unknown = object.geometry;
    const worn: unknown = object.material;
    if (!isGeometry(shape) || !(worn instanceof MeshStandardMaterial)) return;
    const mesh: InstancedMesh = new InstancedMesh(shape, worn, places.length);
    places.forEach((index: number, slot: number): void => {
      mesh.setMatrixAt(slot, wallMatrix(index).multiply(object.matrixWorld));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    built.push(mesh);
  });
  return built;
}

function drape(base: Object3D, zone: ZoneDef, floor: number): BufferGeometry[] {
  const settled: BufferGeometry[] = [];
  const point: Vector3 = new Vector3();
  base.updateWorldMatrix(true, true);
  base.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const shape: unknown = object.geometry;
    if (!isGeometry(shape)) return;
    const geometry: BufferGeometry = shape.clone();
    const places = geometry.getAttribute('position');
    const heights: Float32Array = new Float32Array(places.count * 3);
    let sloped: boolean = false;
    for (let at: number = 0; at < places.count; at += 1) {
      point.fromBufferAttribute(places, at);
      heights.set([point.x, point.y, point.z], at * 3);
      point.applyMatrix4(object.matrixWorld);
      const rise: number = liftAt(zone, point.x, point.z) - floor;
      sloped ||= Math.abs(rise) > SITE.level;
      heights[at * 3 + 1] = (heights[at * 3 + 1] ?? 0) + Math.min(SITE.drape, Math.max(-SITE.drape, rise));
    }
    geometry.setAttribute('position', new BufferAttribute(heights, 3));
    if (sloped) {
      geometry.deleteAttribute('normal');
      geometry.computeVertexNormals();
    }
    object.geometry = geometry;
    settled.push(geometry);
  });
  return settled;
}

function poseDoor(door: Door, progress: number): void {
  const pose: VaultPose = vaultPose(progress);
  door.drum.position.y = -pose.sink;
  door.bonds.position.y = -pose.bonds;
  door.lock.position.set(pose.lock.x, pose.lock.y, pose.lock.z);
  door.lock.rotation.set(pose.lock.pitch, pose.lock.yaw, 0, 'YXZ');
  door.shackle.position.set(SITE.shackle.x, SITE.shackle.y, SITE.shackle.z - pose.slide);
  door.shackle.rotation.z = pose.swing;
}

async function buildDoor(loader: GLTFLoader, content: Content, zone: ZoneDef, prop: ZoneProp, form: Vault, seal: string): Promise<Door | null> {
  const model: Object3D | null = await loadModel(loader, vaultModel(form)).then(
    (loaded): Object3D => loaded.scene.clone(),
    (error: unknown): null => {
      warnInConsole('Vault unavailable: ' + String(error));
      return null;
    },
  );
  if (model === null) return null;
  const dressing: PropDressing = propDressing(zone);
  const surfaces: Readonly<Record<string, string>> = vaultDress(zone, form);
  const ember: MeshStandardMaterial = new MeshStandardMaterial({ color: 0x1a0b05, emissive: LIGHT[form].color, emissiveIntensity: 1 });
  const dress: Dress = (material: Material): Material => (material.name === 'ember' ? ember : dressedProp(content, surfaces, material, dressing));
  const part = (name: string): Object3D => {
    const found: Object3D | undefined = model.getObjectByName(name);
    if (found === undefined) throw new Error(`${vaultModel(form)} has no ${name}`);
    found.removeFromParent();
    return dressMeshes(found, dress);
  };
  const root: Group = new Group();
  const drum: Group = new Group();
  const lock: Group = new Group();
  const floor: number = liftAt(zone, prop.x, prop.z);
  root.position.set(prop.x, prop.y + floor, prop.z);
  root.rotation.y = SITE.yaw;
  const bonds: Object3D = part('bonds');
  const shackle: Object3D = part('shackle');
  const base: Object3D = part('base');
  const walls: InstancedMesh[] = Array.from({ length: SITE.variants }, (_: unknown, variant: number): InstancedMesh[] => wallsOf(variant, part(`panel_${variant}`))).flat();
  drum.add(part('lid'), bonds, ...walls);
  lock.add(part('lock'), shackle, part('keyhole'));
  root.add(base, drum, lock);
  const draped: BufferGeometry[] = drape(base, zone, floor);
  return { seal, root, drum, bonds, lock, shackle, ember, owned: [ember, ...draped, ...walls], cast: new Color(LIGHT[form].cast), strength: LIGHT[form].strength, time: 0, progress: null };
}

function lampOf(door: Door): VaultLamp {
  return {
    point: door.root.localToWorld(new Vector3(LAMP.x, LAMP.y, LAMP.z)),
    color: door.cast,
    distance: LAMP.distance,
    decay: LAMP.decay,
    get intensity(): number {
      return (LAMP.steady + LAMP.breath * door.ember.emissiveIntensity) * door.strength * LAMP.strength;
    },
  };
}

export async function buildVaults(loader: GLTFLoader, content: Content, zone: ZoneDef, group: Group): Promise<VaultView> {
  const sealed: readonly Promise<Door | null>[] = zone.props.flatMap((prop: ZoneProp): Promise<Door | null>[] => (prop.vault === undefined ? [] : [buildDoor(loader, content, zone, prop, prop.vault.form, prop.vault.seal)]));
  const doors: Door[] = (await Promise.all(sealed)).filter((door: Door | null): door is Door => door !== null);
  for (const door of doors) {
    group.add(door.root);
    door.root.updateWorldMatrix(true, true);
    poseDoor(door, 0);
  }
  return {
    lamps: doors.map(lampOf),
    update(flags: Readonly<Record<string, string>>, dt: number): void {
      for (const door of doors) {
        const target: number = flags[door.seal] === 'yes' ? 1 : 0;
        const progress: number = door.progress === null || target === 0 ? target : Math.min(1, door.progress + dt / VAULT_MOTION.seconds);
        door.time += dt;
        door.ember.emissiveIntensity = vaultHeat(progress, door.time);
        if (door.progress === progress) continue;
        poseDoor(door, progress);
        door.progress = progress;
      }
    },
    dispose(): void {
      for (const door of doors) {
        door.root.removeFromParent();
        for (const own of door.owned) own.dispose();
      }
    },
  };
}
