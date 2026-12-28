import type { AnimationAction, KeyframeTrack } from 'three';
import { AnimationClip, AnimationMixer, Box3, BufferGeometry, Matrix4, Mesh, Object3D, PropertyBinding, Vector3 } from 'three';
import type { BladeFrame, BladePath, BladePoint } from './blade-path.ts';
import { bladePath, sampleTimes } from './blade-path.ts';
import type { RigInstance } from './character-loader.ts';
import { findNode } from './character-loader.ts';

export const BLADE_SAMPLER = {
  hilt: 0.2,
  shortest: 0.3,
  lastFrame: 1e-4,
} as const;

export interface BladeSampler {
  path(clip: AnimationClip, impact: number, blade?: Blade): BladePath | null;
}

export type BladeRig = Pick<RigInstance, 'def' | 'model' | 'root' | 'inHands'>;

interface HeldWeapon {
  readonly holder: Object3D;
  readonly size: number;
}

export interface Blade extends HeldWeapon {
  readonly tip: Vector3;
  readonly hilt: Vector3;
}

interface Arm {
  readonly root: Object3D;
  readonly holder: Object3D;
  readonly names: ReadonlySet<string>;
}

function heldWeapon(rig: BladeRig): HeldWeapon | null {
  const pieces: readonly Object3D[] = rig.inHands?.() ?? [];
  let found: HeldWeapon | null = null;
  for (const socket of Object.values(rig.def.sockets)) {
    const bone: Object3D | undefined = findNode(rig.model, socket.bone);
    const holder: Object3D | undefined = pieces.find((piece: Object3D): boolean => bone !== undefined && piece.parent === bone);
    if (holder !== undefined && (found === null || socket.scale > found.size)) found = { holder, size: socket.scale };
  }
  return found;
}

function placeWithin(object: Object3D, holder: Object3D): Matrix4 {
  const place: Matrix4 = new Matrix4();
  for (let node: Object3D | null = object; node !== null && node !== holder; node = node.parent) {
    node.updateMatrix();
    place.premultiply(node.matrix);
  }
  return place;
}

export function heldExtent(holder: Object3D): Box3 {
  const box: Box3 = new Box3();
  const part: Box3 = new Box3();
  holder.traverse((object: Object3D): void => {
    if (!(object instanceof Mesh)) return;
    const geometry: unknown = object.geometry;
    if (!(geometry instanceof BufferGeometry)) return;
    if (geometry.boundingBox === null) geometry.computeBoundingBox();
    if (geometry.boundingBox !== null) box.union(part.copy(geometry.boundingBox).applyMatrix4(placeWithin(object, holder)));
  });
  return box;
}

export function heldBlade(rig: BladeRig): Blade | null {
  const held: HeldWeapon | null = heldWeapon(rig);
  if (held === null) return null;
  const box: Box3 = heldExtent(held.holder);
  if (box.isEmpty()) return null;
  const size: Vector3 = box.getSize(new Vector3());
  const axis: 'x' | 'y' | 'z' = size.y >= size.x && size.y >= size.z ? 'y' : size.x >= size.z ? 'x' : 'z';
  const end: number = Math.abs(box.max[axis]) >= Math.abs(box.min[axis]) ? box.max[axis] : box.min[axis];
  if (Math.abs(end) < BLADE_SAMPLER.shortest) return null;
  const tip: Vector3 = new Vector3();
  tip[axis] = end;
  return { ...held, tip, hilt: tip.clone().multiplyScalar(BLADE_SAMPLER.hilt) };
}

function bareCopy(from: Object3D): Object3D {
  const copy: Object3D = new Object3D();
  copy.name = from.name;
  copy.position.copy(from.position);
  copy.quaternion.copy(from.quaternion);
  copy.scale.copy(from.scale);
  return copy;
}

function armOf(rig: RigInstance, blade: Blade): Arm {
  const holder: Object3D = bareCopy(blade.holder);
  holder.scale.setScalar(blade.size);
  const names: Set<string> = new Set<string>();
  let top: Object3D = holder;
  for (let node: Object3D | null = blade.holder.parent; node !== null && node !== rig.root; node = node.parent) {
    const copy: Object3D = bareCopy(node);
    names.add(node.name);
    copy.add(top);
    top = copy;
  }
  const root: Object3D = new Object3D();
  root.add(top);
  return { root, holder, names };
}

function armTracks(clip: AnimationClip, names: ReadonlySet<string>): KeyframeTrack[] {
  return clip.tracks.filter((track: KeyframeTrack): boolean => names.has(PropertyBinding.parseTrackName(track.name).nodeName));
}

function pointOf(local: Vector3, place: Matrix4): BladePoint {
  const at: Vector3 = local.clone().applyMatrix4(place);
  return { x: at.x, y: at.y, z: at.z };
}

export function bladeSamples(rig: RigInstance, blade: Blade, clip: AnimationClip, samples: readonly number[]): BladeFrame[] {
  const arm: Arm = armOf(rig, blade);
  const mixer: AnimationMixer = new AnimationMixer(arm.root);
  const action: AnimationAction = mixer.clipAction(new AnimationClip(clip.name, clip.duration, armTracks(clip, arm.names)));
  action.play();
  const frames: BladeFrame[] = samples.map((time: number): BladeFrame => {
    action.time = Math.min(time, clip.duration - BLADE_SAMPLER.lastFrame);
    mixer.update(0);
    arm.root.updateMatrixWorld(true);
    return { time, tip: pointOf(blade.tip, arm.holder.matrixWorld), hilt: pointOf(blade.hilt, arm.holder.matrixWorld) };
  });
  mixer.stopAllAction();
  return frames;
}

export function createBladeSampler(rig: RigInstance): BladeSampler {
  let known: Map<string, BladePath | null> = new Map<string, BladePath | null>();
  let heldAs: Object3D | null = null;
  return {
    path(clip: AnimationClip, impact: number, blade: Blade | null = heldBlade(rig)): BladePath | null {
      if (blade === null) return null;
      if (blade.holder !== heldAs) {
        known = new Map<string, BladePath | null>();
        heldAs = blade.holder;
      }
      const strike: string = `${clip.uuid} ${impact}`;
      const cached: BladePath | null | undefined = known.get(strike);
      if (cached !== undefined) return cached;
      const path: BladePath | null = bladePath(bladeSamples(rig, blade, clip, sampleTimes(clip.duration, impact)), impact);
      known.set(strike, path);
      return path;
    },
  };
}
