import type { Bone, BufferGeometry, Material, SkinnedMesh } from 'three';
import { BufferAttribute, Quaternion, Vector3 } from 'three';
import type { WearRegion } from '../../sim/content/types.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import { mageSkirtLift } from './mage-skirt-lift.ts';
import { createMageSkirtPose, type MageSkirtPose } from './mage-skirt-pose.ts';
import { isBareSkin } from './bare-skin.ts';
import { shareWearGeometry } from './wearables.ts';

const SECONDARY = {
  runSpeed: 6.4,
  turnRate: 5,
  headGain: 0.65,
  pitchGain: 0.9,
  hair: { side: 0.016, depth: 0.014, byRear: [-0.095, -0.025], bySide: [0.055, 0.10], length: 0.1, minimum: 0.12 },
  fringe: { side: 0.0044, lift: 0.0026, depth: 0.0013, front: [0.077, 0.093], hairline: [1.743, 1.785], temples: [0.022, 0.052] },
  cloth: {
    side: 0.008, depth: 0.006, byRear: [-0.13, -0.05], bySide: [0.08, 0.19],
    hem: [0.96, 1.145], shortHem: [1.065, 1.19], shortSpan: 0.1, shortTop: 1.245,
  },
  pendant: { stud: 0.0025, swing: 0.38, lift: 0.14 },
  miniWaist: [0.87, 0.916],
  skirt: { hem: [0.75, 0.88], side: 0.012, depth: 0.009, ripple: 0.004, lift: 0.006, folds: 6 },
  rootHeight: { mage: 1.38, man: 1.66, woman: 1.61 },
} as const;

type Frame = keyof typeof SECONDARY.rootHeight;
export type SkirtCut = 'uniform' | 'mini' | 'none';
type Fabric = 'hair' | 'chest' | 'pendant';

export interface HeroSecondaryMotion {
  attach(mesh: SkinnedMesh, region: WearRegion | 'pendant', rest?: BufferGeometry, cut?: SkirtCut): void;
  liftsHem(mesh: SkinnedMesh): boolean;
  detach(mesh: SkinnedMesh): void;
  step(this: void, dt: number, gait: number, turn: number | null, reduced?: boolean): void;
  dispose(): void;
}

function smooth(lo: number, hi: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

function fixedSkin(material: Material | Material[], geometry: BufferGeometry, count: number): Uint8Array | 'all' | null {
  if (!Array.isArray(material)) return isBareSkin(material.name) ? 'all' : null;
  if (!material.some((entry: Material): boolean => isBareSkin(entry.name))) return null;
  if (geometry.groups.length === 0) return 'all';
  const fixed: Uint8Array = new Uint8Array(count);
  const indices: BufferGeometry['index'] = geometry.index;
  for (const group of geometry.groups) {
    if (!isBareSkin(material[group.materialIndex ?? 0]?.name ?? '')) continue;
    const end: number = Math.min(group.start + group.count, indices?.count ?? count);
    for (let slot = group.start; slot < end; slot += 1) fixed[indices?.getX(slot) ?? slot] = 1;
  }
  return fixed;
}

function bendOf(source: BufferGeometry, rest: BufferGeometry, material: Material | Material[], frame: Frame, region: Fabric, cut: SkirtCut): BufferGeometry | null {
  const position = rest.attributes['position'];
  if (position === undefined || Object.keys(source.morphAttributes).length > 0) return null;
  const hair: boolean = region === 'hair';
  const skirt: boolean = frame === 'mage';
  const profile = hair ? SECONDARY.hair : SECONDARY.cloth;
  const [rearTip, rearRoot] = profile.byRear;
  const [sideRoot, sideTip] = profile.bySide;
  const root: number = SECONDARY.rootHeight[frame];
  const fixed: Uint8Array | 'all' | null = hair ? null : fixedSkin(material, rest, position.count);
  if (fixed === 'all') return null;
  const cloth = SECONDARY.cloth;
  let from: number = hair ? root - SECONDARY.hair.length : cloth.hem[0];
  let to: number = hair ? root : cloth.hem[1];
  if (skirt) {
    [from, to] = SECONDARY.skirt.hem;
  } else if (!hair) {
    let lowest: number = Infinity;
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      if (fixed?.[vertex] !== 1) lowest = Math.min(lowest, position.getY(vertex));
    }
    if (lowest > cloth.shortHem[1]) return null;
    if (lowest >= cloth.shortHem[0]) {
      from = lowest;
      to = Math.min(lowest + cloth.shortSpan, cloth.shortTop);
    }
  }
  const lift: boolean = cut !== 'none';
  const left: Float32Array | null = lift ? new Float32Array(position.count * 3) : null;
  const right: Float32Array | null = lift ? new Float32Array(position.count * 3) : null;
  const target = new Vector3();
  let lifted: boolean = false;
  const side: Float32Array = new Float32Array(position.count * 3);
  const depth: Float32Array = new Float32Array(position.count * 3);
  let rootY: number = 0;
  if (region === 'pendant') {
    for (let i: number = 0; i < position.count; i += 1) rootY = Math.max(rootY, position.getY(i) - SECONDARY.pendant.stud);
  }
  let flexes: boolean = false;
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    if (fixed?.[vertex] === 1) continue;
    if (left !== null && right !== null) {
      const x: number = position.getX(vertex);
      const y: number = position.getY(vertex);
      const z: number = position.getZ(vertex);
      const scale: number = cut === 'mini' ? 1 - smooth(...SECONDARY.miniWaist, y) : 1;
      mageSkirtLift(x, y, z, 1, target).multiplyScalar(scale).toArray(left, 3 * vertex);
      lifted ||= target.lengthSq() > 0;
      mageSkirtLift(x, y, z, -1, target).multiplyScalar(scale).toArray(right, 3 * vertex);
      lifted ||= target.lengthSq() > 0;
    }
    if (region === 'pendant') {
      const length: number = Math.max(0, rootY - position.getY(vertex));
      side[vertex * 3] = SECONDARY.pendant.swing * length;
      depth[vertex * 3 + 2] = -SECONDARY.pendant.lift * length;
      flexes ||= length > 0;
      continue;
    }
    if (hair && frame === 'man' && position.getY(vertex) >= root) {
      const fringe = SECONDARY.fringe;
      const tip: number = smooth(...fringe.front, position.getZ(vertex))
        * (1 - smooth(...fringe.hairline, position.getY(vertex)))
        * (1 - smooth(...fringe.temples, Math.abs(position.getX(vertex))));
      flexes ||= tip > SECONDARY.hair.minimum;
      side[vertex * 3] = -fringe.side * tip;
      depth[vertex * 3 + 1] = -fringe.lift * tip;
      depth[vertex * 3 + 2] = -fringe.depth * tip;
      continue;
    }
    const span: number = 1 - smooth(from, to, position.getY(vertex));
    if (span === 0) continue;
    const rear: number = 1 - smooth(rearTip, rearRoot, position.getZ(vertex));
    const outside: number = smooth(sideRoot, sideTip, Math.abs(position.getX(vertex)));
    const weight: number = span * (skirt ? 1 : Math.max(rear, outside));
    if (weight === 0) continue;
    flexes ||= weight > (hair ? SECONDARY.hair.minimum : 0);
    side[vertex * 3] = (skirt ? SECONDARY.skirt.side : profile.side) * weight;
    depth[vertex * 3 + 2] = (skirt ? SECONDARY.skirt.depth : profile.depth) * weight;
    if (skirt) {
      const angle: number = Math.atan2(position.getX(vertex), position.getZ(vertex));
      const phase: number = SECONDARY.skirt.folds * angle + span;
      const ripple: number = SECONDARY.skirt.ripple * weight * weight;
      side[vertex * 3 + 1] = SECONDARY.skirt.lift * weight * Math.sin(angle) + ripple * Math.sin(phase);
      side[vertex * 3 + 2] = ripple * Math.cos(phase);
      depth[vertex * 3] = ripple * Math.sin(phase);
      depth[vertex * 3 + 1] = SECONDARY.skirt.lift * weight * Math.cos(angle) + ripple * Math.cos(phase);
    }
  }
  if (!flexes && !lifted) return null;
  const bent: BufferGeometry = shareWearGeometry(source);
  for (const group of source.groups) bent.addGroup(group.start, group.count, group.materialIndex);
  bent.setDrawRange(source.drawRange.start, source.drawRange.count);
  bent.morphAttributes.position = [new BufferAttribute(side, 3), new BufferAttribute(depth, 3)];
  if (lifted && left !== null && right !== null) bent.morphAttributes.position.push(new BufferAttribute(left, 3), new BufferAttribute(right, 3));
  bent.morphTargetsRelative = true;
  return bent;
}

function unit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function clear(spring: Spring): void {
  spring.value = spring.velocity = spring.target = 0;
}

export function createHeroSecondaryMotion(frame: string, head: Bone | undefined): HeroSecondaryMotion | null {
  if (frame !== 'man' && frame !== 'woman' && frame !== 'mage') return null;
  const originals: Map<SkinnedMesh, BufferGeometry> = new Map();
  const skirts = new Set<SkinnedMesh>();
  let pose: MageSkirtPose | null = null;
  const correctHems = (): void => {
    if (pose === null || skirts.size === 0) return;
    pose.sample();
    for (const mesh of skirts) {
      const weights: number[] | undefined = mesh.morphTargetInfluences;
      if (weights === undefined) continue;
      weights[2] = pose.left;
      weights[3] = pose.right;
    }
  };
  const side: Spring = { value: 0, velocity: 0, target: 0 };
  const depth: Spring = { value: 0, velocity: 0, target: 0 };
  const last: Quaternion = new Quaternion();
  const delta: Quaternion = new Quaternion();
  let hasHead: boolean = false;
  const apply = (mesh: SkinnedMesh): void => {
    const weights: number[] | undefined = mesh.morphTargetInfluences;
    if (weights === undefined) return;
    weights[0] = unit(side.value);
    weights[1] = unit(depth.value);
  };
  const detach = (mesh: SkinnedMesh): void => {
    const source: BufferGeometry | undefined = originals.get(mesh);
    if (source === undefined) return;
    originals.delete(mesh);
    skirts.delete(mesh);
    if (skirts.size === 0) pose = null;
    const bent: BufferGeometry = mesh.geometry;
    mesh.geometry = source;
    mesh.morphTargetInfluences = undefined;
    mesh.morphTargetDictionary = undefined;
    bent.attributes = {};
    bent.setIndex(null);
    bent.dispose();
    if (originals.size === 0) {
      clear(side);
      clear(depth);
      hasHead = false;
    }
  };
  return {
    attach(mesh: SkinnedMesh, region: WearRegion | 'pendant', rest: BufferGeometry = mesh.geometry, cut: SkirtCut = 'none'): void {
      if (region === 'pendant' && frame !== 'mage') return;
      if (frame === 'mage' && region === 'hair') return;
      if (region !== 'hair' && region !== 'chest' && region !== 'pendant') return;
      const skirt: SkirtCut = frame === 'mage' && region === 'chest' ? cut : 'none';
      const bent: BufferGeometry | null = bendOf(mesh.geometry, rest, mesh.material, frame, region, skirt);
      if (bent === null) return;
      originals.set(mesh, mesh.geometry);
      mesh.geometry = bent;
      mesh.updateMorphTargets();
      if (skirt !== 'none' && mesh.morphTargetInfluences?.length === 4) {
        pose ??= createMageSkirtPose(mesh.skeleton);
        skirts.add(mesh);
        correctHems();
      }
      apply(mesh);
    },
    liftsHem(mesh: SkinnedMesh): boolean {
      return skirts.has(mesh);
    },
    detach,
    step(dt: number, gait: number, turn: number | null, reduced: boolean = false): void {
      correctHems();
      if (originals.size === 0 || (dt <= 0 && !reduced)) return;
      let headTurn: number = 0;
      let headPitch: number = 0;
      if (head !== undefined) {
        if (hasHead) {
          delta.copy(last).invert().multiply(head.quaternion);
          const sign: number = delta.w < 0 ? -2 : 2;
          headTurn = sign * (frame === 'mage' ? delta.y + delta.z : delta.y);
          headPitch = sign * delta.x;
        }
        last.copy(head.quaternion);
        hasHead = true;
      }
      if (reduced) {
        const shifted: boolean = side.value !== 0 || depth.value !== 0;
        clear(side);
        clear(depth);
        if (!shifted) return;
      } else {
        springTo(side, turn === null ? 0 : unit((turn + headTurn * SECONDARY.headGain) / (dt * SECONDARY.turnRate)));
        springTo(depth, turn === null ? 0 : unit(headPitch * SECONDARY.pitchGain / dt - gait / SECONDARY.runSpeed));
        const shifted: boolean = stepSpring(side, dt);
        if (!stepSpring(depth, dt) && !shifted) return;
      }
      for (const mesh of originals.keys()) apply(mesh);
    },
    dispose(): void {
      for (const mesh of originals.keys()) detach(mesh);
    },
  };
}
