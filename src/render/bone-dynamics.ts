import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Object3D, SkinnedMesh } from 'three';
import { Bone, Matrix3, Matrix4, PropertyBinding, Quaternion, Vector3 } from 'three';
import type { RigChain, RigCollider, RigDynamics } from '../../sim/content/rig-types.ts';
import { skinnedMeshes } from './wearables.ts';

export const BONE_DYNAMICS = {
  gravity: 9.81,
  substep: 1 / 120,
  longestFrame: 1 / 20,
  jump: 1.5,
  settleSeconds: 1.2,
  resettleSeconds: 0.2,
  alike: 0.05,
  settleDamping: 9,
  hemShare: 0.25,
  passes: 2,
  pullBack: 0.9,
  windSlow: 0.9,
  windQuick: 2.3,
  windDrift: 1.3,
  windFlutter: 3.1,
  windRipple: 0.8,
  windChainPhase: 1.7,
  windQuickPhase: 1.7,
  windDriftPhase: 0.5,
  windAcross: 0.6,
  windAlong: 0.5,
} as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface MorphShare {
  readonly influences: number[];
  readonly index: number;
  readonly offset: Vector3;
}

interface Anchor {
  readonly base: Vector3;
  readonly morphs: readonly MorphShare[];
}

interface Gather {
  weight: number;
  readonly sum: Vector3;
  readonly morphs: MorphShare[];
  readonly samples: Sample[] | null;
}

interface Sample {
  readonly weight: number;
  readonly point: Vector3;
  readonly morphs: readonly MorphShare[];
}

interface Link {
  readonly bone: Bone;
  readonly anchor: Anchor;
  readonly position: Vector3;
  readonly rotation: Quaternion;
  readonly head: Vector3;
  readonly turn: Quaternion;
  applied: boolean;
}

interface ChainState {
  readonly def: RigChain;
  readonly links: readonly Link[];
  readonly at: Vector3[];
  readonly before: Vector3[];
  readonly free: Vector3[];
  readonly target: Vector3[];
  readonly length: number[];
  readonly reach: Float64Array;
  readonly stiffness: Float64Array;
  readonly phase: number;
  readonly root: Vector3;
  readonly lastRoot: Vector3;
  seeded: boolean;
}

interface Capsule {
  readonly from: Bone;
  readonly to: Bone;
  readonly radius: number;
  readonly a: Vector3;
  readonly b: Vector3;
}

export interface BoneDynamics {
  restore(this: void): void;
  refresh(this: void): void;
  ready(this: void): void;
  step(this: void, dt: number, calm: boolean, floor?: number): void;
}

const scratch = {
  matrix: new Matrix4(),
  linear: new Matrix3(),
  point: new Vector3(),
  offset: new Vector3(),
  scale: new Vector3(),
  parentPosition: new Vector3(),
  parentRotation: new Quaternion(),
  parentScale: new Vector3(),
  inverse: new Matrix4(),
  from: new Vector3(),
  to: new Vector3(),
  closest: new Vector3(),
  turn: new Quaternion(),
  limit: new Quaternion(),
  rest: new Quaternion(),
  velocity: new Vector3(),
  force: new Vector3(),
  wind: new Vector3(),
  carried: new Vector3(),
  lag: new Vector3(),
  ahead: new Vector3(),
  back: new Matrix4(),
};

interface Rest {
  readonly at: readonly Vector3[];
  readonly stance: readonly Vector3[];
}

type Lain = WeakMap<RigChain, Rest>;

const LAIN: Lain = new WeakMap<RigChain, Rest>();

function namedBone(model: Object3D, name: string): Bone | null {
  const node: Object3D | undefined = model.getObjectByName(PropertyBinding.sanitizeNodeName(name)) ?? model.getObjectByName(name);
  return node instanceof Bone ? node : null;
}

function shareOf(list: MorphShare[], influences: number[], index: number): MorphShare {
  const known: MorphShare | undefined = list.find((entry: MorphShare): boolean => entry.influences === influences && entry.index === index);
  if (known !== undefined) return known;
  const made: MorphShare = { influences, index, offset: new Vector3() };
  list.push(made);
  return made;
}

const SKIN_SLOTS: number = 4;

function gatherCloth(meshes: readonly SkinnedMesh[], bones: readonly Bone[], hems: ReadonlySet<Bone>): Map<Bone, Gather> {
  const gathers: Map<Bone, Gather> = new Map<Bone, Gather>();
  for (const bone of bones) if (!gathers.has(bone)) gathers.set(bone, { weight: 0, sum: new Vector3(), morphs: [], samples: hems.has(bone) ? [] : null });
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    if (!geometry.hasAttribute('position') || !geometry.hasAttribute('skinIndex') || !geometry.hasAttribute('skinWeight')) continue;
    const position: Attribute = geometry.getAttribute('position');
    const skinIndex: Attribute = geometry.getAttribute('skinIndex');
    const skinWeight: Attribute = geometry.getAttribute('skinWeight');
    const morphs: readonly Attribute[] = geometry.morphAttributes['position'] ?? [];
    const influences: number[] | undefined = mesh.morphTargetInfluences;
    const linear: Matrix3 = new Matrix3().setFromMatrix4(mesh.bindMatrix);
    const joints: { readonly joint: number; readonly gather: Gather }[] = [];
    for (const [bone, gather] of gathers) {
      const joint: number = mesh.skeleton.bones.indexOf(bone);
      if (joint >= 0) joints.push({ joint, gather });
    }
    if (joints.length === 0) continue;
    const orderOf: Int32Array = new Int32Array(mesh.skeleton.bones.length).fill(-1);
    joints.forEach(({ joint }: { readonly joint: number }, order: number): void => {
      if (orderOf[joint] === -1) orderOf[joint] = order;
    });
    const summed: Float64Array = new Float64Array(joints.length);
    const touched: number[] = [];
    for (let vertex: number = 0; vertex < position.count; vertex += 1) {
      touched.length = 0;
      for (let slot: number = 0; slot < SKIN_SLOTS; slot += 1) {
        const order: number = orderOf[skinIndex.getComponent(vertex, slot)] ?? -1;
        if (order < 0) continue;
        if (!touched.includes(order)) {
          touched.push(order);
          summed[order] = 0;
        }
        summed[order] = (summed[order] ?? 0) + skinWeight.getComponent(vertex, slot);
      }
      if (touched.length > 1) touched.sort((left: number, right: number): number => left - right);
      for (const order of touched) {
        const gather: Gather | undefined = joints[order]?.gather;
        const weight: number = summed[order] ?? 0;
        if (gather === undefined || weight <= 0) continue;
        const point: Vector3 = new Vector3(position.getX(vertex), position.getY(vertex), position.getZ(vertex)).applyMatrix4(mesh.bindMatrix);
        gather.weight += weight;
        gather.sum.addScaledVector(point, weight);
        const sampleMorphs: MorphShare[] = [];
        if (influences !== undefined) {
          morphs.forEach((morph: Attribute, index: number): void => {
            const offset: Vector3 = new Vector3(morph.getX(vertex), morph.getY(vertex), morph.getZ(vertex));
            if (!geometry.morphTargetsRelative) offset.sub(scratch.point.set(position.getX(vertex), position.getY(vertex), position.getZ(vertex)));
            if (offset.lengthSq() === 0) return;
            offset.applyMatrix3(linear);
            shareOf(gather.morphs, influences, index).offset.addScaledVector(offset, weight);
            sampleMorphs.push({ influences, index, offset });
          });
        }
        gather.samples?.push({ weight, point, morphs: sampleMorphs });
      }
    }
  }
  return gathers;
}

interface Gathered {
  readonly shapes: readonly BufferGeometry[];
  readonly byName: ReadonlyMap<string, Gather>;
}

const GATHERED: WeakMap<RigDynamics, Gathered> = new WeakMap<RigDynamics, Gathered>();

function gatheredOnce(dynamics: RigDynamics, meshes: readonly SkinnedMesh[], bones: readonly Bone[], hems: ReadonlySet<Bone>): ReadonlyMap<Bone, Gather> {
  if (meshes.some((mesh: SkinnedMesh): boolean => mesh.morphTargetInfluences !== undefined)) return gatherCloth(meshes, bones, hems);
  const known: Gathered | undefined = GATHERED.get(dynamics);
  const same: boolean = known !== undefined && known.shapes.length === meshes.length && meshes.every((mesh: SkinnedMesh, index: number): boolean => mesh.geometry === known.shapes[index]);
  const byName: ReadonlyMap<string, Gather> = same && known !== undefined ? known.byName : new Map<string, Gather>([...gatherCloth(meshes, bones, hems)].map(([bone, gather]: [Bone, Gather]): [string, Gather] => [bone.name, gather]));
  if (!same) GATHERED.set(dynamics, { shapes: meshes.map((mesh: SkinnedMesh): BufferGeometry => mesh.geometry), byName });
  return new Map<Bone, Gather>(bones.flatMap((bone: Bone): [Bone, Gather][] => {
    const gather: Gather | undefined = byName.get(bone.name);
    return gather === undefined ? [] : [[bone, gather]];
  }));
}

function shaped(point: Vector3, morphs: readonly MorphShare[], into: Vector3): Vector3 {
  into.copy(point);
  for (const morph of morphs) into.addScaledVector(morph.offset, morph.influences[morph.index] ?? 0);
  return into;
}

function centroid(gather: Gather, into: Vector3): Vector3 {
  if (gather.weight <= 0) return into.set(0, 0, 0);
  shaped(gather.sum, gather.morphs, into);
  return into.multiplyScalar(1 / gather.weight);
}

function hemGather(gather: Gather, upstream: Vector3): Gather {
  const samples: readonly Sample[] = gather.samples ?? [];
  if (samples.length === 0) return gather;
  const reach = (sample: Sample): number => shaped(sample.point, sample.morphs, scratch.offset).distanceToSquared(upstream);
  const ranked: Sample[] = samples.toSorted((left: Sample, right: Sample): number => reach(right) - reach(left));
  const kept: Sample[] = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * BONE_DYNAMICS.hemShare)));
  const hem: Gather = { weight: 0, sum: new Vector3(), morphs: [], samples: null };
  for (const sample of kept) {
    hem.weight += sample.weight;
    hem.sum.addScaledVector(sample.point, sample.weight);
    for (const morph of sample.morphs) shareOf(hem.morphs, morph.influences, morph.index).offset.addScaledVector(morph.offset, sample.weight);
  }
  return hem;
}

function boneLocal(gather: Gather, bindToBone: Matrix4): Anchor {
  const share: number = gather.weight > 0 ? 1 / gather.weight : 0;
  const base: Vector3 = gather.sum.clone().multiplyScalar(share).applyMatrix4(bindToBone);
  const linear: Matrix3 = new Matrix3().setFromMatrix4(bindToBone);
  return {
    base,
    morphs: gather.morphs.map((morph: MorphShare): MorphShare => ({ influences: morph.influences, index: morph.index, offset: morph.offset.clone().multiplyScalar(share).applyMatrix3(linear) })),
  };
}

function bindInverse(meshes: readonly SkinnedMesh[], bone: Bone): Matrix4 | null {
  for (const mesh of meshes) {
    const joint: number = mesh.skeleton.bones.indexOf(bone);
    const inverse: Matrix4 | undefined = joint >= 0 ? mesh.skeleton.boneInverses[joint] : undefined;
    if (inverse !== undefined) return inverse;
  }
  return null;
}

function chainBones(model: Object3D, def: RigChain): Bone[] | null {
  const bones: Bone[] = [];
  for (const name of def.bones) {
    const bone: Bone | null = namedBone(model, name);
    if (bone === null) return null;
    bones.push(bone);
  }
  return bones.length === 0 ? null : bones;
}

function buildChain(meshes: readonly SkinnedMesh[], def: RigChain, bones: readonly Bone[], gathers: ReadonlyMap<Bone, Gather>, order: number, colliders: number): ChainState | null {
  const hem: Bone | undefined = bones[bones.length - 1];
  if (hem === undefined) return null;
  const links: Link[] = [];
  const upstream: Vector3 = new Vector3();
  for (const [index, bone] of bones.entries()) {
    const inverse: Matrix4 | null = bindInverse(meshes, bone);
    const gather: Gather | undefined = gathers.get(bone);
    if (inverse === null || gather === undefined || gather.weight === 0) return null;
    if (index === 0) upstream.setFromMatrixPosition(scratch.matrix.copy(inverse).invert());
    const cloth: Gather = bone === hem ? hemGather(gather, upstream) : gather;
    links.push({ bone, anchor: boneLocal(cloth, inverse), position: new Vector3(), rotation: new Quaternion(), head: new Vector3(), turn: new Quaternion(), applied: false });
    centroid(gather, upstream);
  }
  const count: number = links.length + 1;
  const points = (): Vector3[] => Array.from({ length: count }, (): Vector3 => new Vector3());
  const stiffness: Float64Array = new Float64Array(count);
  for (let index: number = 1; index < count; index += 1) {
    const along: number = count > 2 ? (index - 1) / (count - 2) : 1;
    stiffness[index] = def.stiffness + (def.tipStiffness - def.stiffness) * along;
  }
  return {
    def,
    links,
    at: points(),
    before: points(),
    free: points(),
    target: points(),
    length: Array.from({ length: count }, (): number => 0),
    reach: new Float64Array(count * colliders),
    stiffness,
    phase: order * BONE_DYNAMICS.windChainPhase,
    root: new Vector3(),
    lastRoot: new Vector3(),
    seeded: false,
  };
}

function buildCapsule(model: Object3D, def: RigCollider): Capsule | null {
  const from: Bone | null = namedBone(model, def.from);
  const to: Bone | null = namedBone(model, def.to);
  return from === null || to === null ? null : { from, to, radius: def.radius, a: new Vector3(), b: new Vector3() };
}

function closestOn(capsule: Capsule, point: Vector3, into: Vector3): Vector3 {
  const axis: Vector3 = scratch.from.subVectors(capsule.b, capsule.a);
  const span: number = axis.lengthSq();
  const along: number = span > 0 ? Math.min(1, Math.max(0, scratch.to.subVectors(point, capsule.a).dot(axis) / span)) : 0;
  return into.copy(capsule.a).addScaledVector(axis, along);
}

function pushOut(point: Vector3, capsule: Capsule, reach: number): void {
  const closest: Vector3 = closestOn(capsule, point, scratch.closest);
  const away: Vector3 = scratch.offset.subVectors(point, closest);
  const distance: number = away.length();
  if (distance >= reach || distance === 0) return;
  point.copy(closest).addScaledVector(away, reach / distance);
}

function limitAngle(chain: ChainState, index: number): void {
  const parent: Vector3 | undefined = chain.at[index - 1];
  const point: Vector3 | undefined = chain.at[index];
  const restFrom: Vector3 | undefined = chain.target[index - 1];
  const restTo: Vector3 | undefined = chain.target[index];
  const length: number = chain.length[index] ?? 0;
  if (parent === undefined || point === undefined || restFrom === undefined || restTo === undefined || length <= 0) return;
  const rest: Vector3 = scratch.from.subVectors(restTo, restFrom).normalize();
  const now: Vector3 = scratch.to.subVectors(point, parent);
  const reach: number = now.length();
  if (reach === 0) {
    point.copy(parent).addScaledVector(rest, length);
    return;
  }
  now.multiplyScalar(1 / reach);
  const limit: number = chain.def.maxAngleDegrees * Math.PI / 180;
  const angle: number = rest.angleTo(now);
  if (angle > limit) {
    scratch.turn.setFromUnitVectors(rest, now);
    scratch.limit.identity().slerp(scratch.turn, limit / angle);
    now.copy(rest).applyQuaternion(scratch.limit);
  }
  point.copy(parent).addScaledVector(now, length);
}

function blowing(chain: ChainState, index: number, clock: number, into: Vector3): Vector3 {
  const phase: number = chain.phase + index * BONE_DYNAMICS.windRipple;
  const across: number = Math.sin(clock * BONE_DYNAMICS.windSlow + phase) * BONE_DYNAMICS.windAcross + Math.sin(clock * BONE_DYNAMICS.windQuick + phase * BONE_DYNAMICS.windQuickPhase) * (1 - BONE_DYNAMICS.windAcross);
  const along: number = Math.sin(clock * BONE_DYNAMICS.windDrift + phase * BONE_DYNAMICS.windDriftPhase) * BONE_DYNAMICS.windAlong + Math.sin(clock * BONE_DYNAMICS.windFlutter + phase) * (1 - BONE_DYNAMICS.windAlong);
  const share: number = index / Math.max(1, chain.links.length);
  return into.set(across, 0, along).multiplyScalar(chain.def.wind * share);
}

function relax(chain: ChainState, capsules: readonly Capsule[], h: number, clock: number, windy: boolean, rootShare: number, damping: number, floor: number): void {
  const root: Vector3 | undefined = chain.at[0];
  if (root === undefined) return;
  const carried: Vector3 = scratch.carried.copy(root);
  const ahead: Vector3 = scratch.ahead.subVectors(chain.root, root);
  root.lerpVectors(chain.lastRoot, chain.root, rootShare);
  carried.subVectors(root, carried);
  const lag: Vector3 = scratch.lag.subVectors(chain.root, root);
  const keep: number = Math.exp(-damping * h);
  const air: number = Math.exp(-chain.def.drag * h);
  const fall: number = -BONE_DYNAMICS.gravity * chain.def.gravity;
  for (let index: number = 1; index < chain.at.length; index += 1) {
    const point: Vector3 | undefined = chain.at[index];
    const before: Vector3 | undefined = chain.before[index];
    const target: Vector3 | undefined = chain.target[index];
    if (point === undefined || before === undefined || target === undefined) continue;
    const velocity: Vector3 = scratch.velocity.subVectors(point, before).sub(carried).multiplyScalar(keep).add(carried).multiplyScalar(air);
    before.copy(point);
    const force: Vector3 = scratch.force.subVectors(target, ahead).sub(point).multiplyScalar(chain.stiffness[index] ?? 0);
    force.y += fall;
    if (windy && chain.def.wind > 0) force.add(blowing(chain, index, clock, scratch.wind));
    point.add(velocity).addScaledVector(force, h * h);
    chain.free[index]?.copy(point);
  }
  for (let pass: number = 0; pass < BONE_DYNAMICS.passes; pass += 1) {
    for (let index: number = 1; index < chain.at.length; index += 1) {
      limitAngle(chain, index);
      const point: Vector3 | undefined = chain.at[index];
      if (point === undefined) continue;
      for (let order: number = 0; order < capsules.length; order += 1) {
        const capsule: Capsule | undefined = capsules[order];
        const reach: number = chain.reach[index * capsules.length + order] ?? 0;
        if (capsule === undefined || reach <= 0) continue;
        pushOut(point.add(lag), capsule, reach);
        point.sub(lag);
      }
      if (chain.def.hangs === true) point.y = Math.max(point.y, floor);
    }
  }
  for (let index: number = 1; index < chain.at.length - 1; index += 1) {
    const next: Vector3 | undefined = chain.at[index + 1];
    const free: Vector3 | undefined = chain.free[index + 1];
    if (next === undefined || free === undefined) continue;
    chain.before[index]?.addScaledVector(scratch.offset.subVectors(next, free), BONE_DYNAMICS.pullBack);
  }
}

function readPose(chain: ChainState): void {
  const root: Vector3 | undefined = chain.target[0];
  const first: Link | undefined = chain.links[0];
  if (root === undefined || first === undefined) return;
  root.setFromMatrixPosition(first.bone.matrixWorld);
  for (let index: number = 0; index < chain.links.length; index += 1) {
    const link: Link | undefined = chain.links[index];
    const target: Vector3 | undefined = chain.target[index + 1];
    if (link === undefined || target === undefined) continue;
    link.bone.matrixWorld.decompose(link.head, link.turn, scratch.scale);
    shaped(link.anchor.base, link.anchor.morphs, target).applyMatrix4(link.bone.matrixWorld);
  }
  for (let index: number = 1; index < chain.target.length; index += 1) {
    const from: Vector3 | undefined = chain.target[index - 1];
    const to: Vector3 | undefined = chain.target[index];
    if (from !== undefined && to !== undefined) chain.length[index] = from.distanceTo(to);
  }
  chain.root.copy(root);
}

function measureReach(chain: ChainState, capsules: readonly Capsule[], scale: number): void {
  for (let index: number = 1; index < chain.target.length; index += 1) {
    const target: Vector3 | undefined = chain.target[index];
    if (target === undefined) continue;
    for (let order: number = 0; order < capsules.length; order += 1) {
      const capsule: Capsule | undefined = capsules[order];
      if (capsule === undefined) continue;
      const wanted: number = (capsule.radius + chain.def.radius) * scale;
      const authored: number = target.distanceTo(closestOn(capsule, target, scratch.closest));
      chain.reach[index * capsules.length + order] = chain.def.hangs === true ? wanted : Math.min(wanted, authored);
    }
  }
}

function stanceOf(chain: ChainState, capsules: readonly Capsule[], floor: number, back: Matrix4): readonly Vector3[] {
  const down: Vector3 = new Vector3(0, -1, 0).transformDirection(back);
  const height: Vector3 = new Vector3(0, chain.root.y - floor, 0);
  return [down, height, ...capsules.flatMap(({ a, b }: Capsule): Vector3[] => [a.clone().applyMatrix4(back), b.clone().applyMatrix4(back)])];
}

function alike(before: readonly Vector3[], stance: readonly Vector3[]): boolean {
  return before.length === stance.length && before.every((part: Vector3, index: number): boolean => part.distanceTo(stance[index] ?? part) < BONE_DYNAMICS.alike);
}

function seed(chain: ChainState, capsules: readonly Capsule[], floor: number, lain: Lain | null): void {
  const holder: Object3D | null = chain.links[0]?.bone.parent ?? null;
  const back: Matrix4 = holder === null ? scratch.back.identity() : scratch.back.copy(holder.matrixWorld).invert();
  const stance: readonly Vector3[] = lain === null ? [] : stanceOf(chain, capsules, floor, back);
  const before: Rest | undefined = lain?.get(chain.def);
  const known: readonly Vector3[] | undefined = before !== undefined && alike(before.stance, stance) ? before.at : undefined;
  chain.target.forEach((target: Vector3, index: number): void => {
    const rested: Vector3 | undefined = known?.[index];
    const at: Vector3 | undefined = chain.at[index];
    if (at === undefined) return;
    if (rested === undefined || holder === null) at.copy(target);
    else at.copy(rested).applyMatrix4(holder.matrixWorld);
    chain.before[index]?.copy(at);
  });
  chain.lastRoot.copy(chain.root);
  const steps: number = Math.round((known === undefined ? BONE_DYNAMICS.settleSeconds : BONE_DYNAMICS.resettleSeconds) / BONE_DYNAMICS.substep);
  for (let step: number = 0; step < steps; step += 1) relax(chain, capsules, BONE_DYNAMICS.substep, 0, false, 1, BONE_DYNAMICS.settleDamping, floor);
  chain.seeded = true;
  if (lain === null || holder === null) return;
  lain.set(chain.def, { at: chain.at.map((at: Vector3): Vector3 => at.clone().applyMatrix4(back)), stance });
}

function writePose(chain: ChainState): void {
  for (let index: number = 0; index < chain.links.length; index += 1) {
    const link: Link | undefined = chain.links[index];
    const restFrom: Vector3 | undefined = chain.target[index];
    const restTo: Vector3 | undefined = chain.target[index + 1];
    const from: Vector3 | undefined = chain.at[index];
    const to: Vector3 | undefined = chain.at[index + 1];
    const parent: Object3D | null = link?.bone.parent ?? null;
    if (link === undefined || restFrom === undefined || restTo === undefined || from === undefined || to === undefined || parent === null) continue;
    const rest: Vector3 = scratch.from.subVectors(restTo, restFrom);
    const now: Vector3 = scratch.to.subVectors(to, from);
    if (rest.lengthSq() === 0 || now.lengthSq() === 0) continue;
    scratch.turn.setFromUnitVectors(rest.normalize(), now.normalize());
    const head: Vector3 = scratch.point.subVectors(link.head, restFrom).applyQuaternion(scratch.turn).add(from);
    scratch.rest.copy(scratch.turn).multiply(link.turn);
    link.position.copy(link.bone.position);
    link.rotation.copy(link.bone.quaternion);
    link.applied = true;
    parent.matrixWorld.decompose(scratch.parentPosition, scratch.parentRotation, scratch.parentScale);
    link.bone.position.copy(head.applyMatrix4(scratch.inverse.copy(parent.matrixWorld).invert()));
    link.bone.quaternion.copy(scratch.parentRotation.invert().multiply(scratch.rest));
    link.bone.updateMatrix();
    link.bone.matrixWorld.multiplyMatrices(parent.matrixWorld, link.bone.matrix);
  }
}

function carryOver(old: readonly ChainState[], next: ChainState[]): ChainState[] {
  for (const chain of next) {
    const before: ChainState | undefined = old.find((candidate: ChainState): boolean => candidate.def === chain.def);
    if (before === undefined || before.at.length !== chain.at.length || !before.seeded) continue;
    for (let index: number = 0; index < chain.at.length; index += 1) {
      const was: Vector3 | undefined = before.at[index];
      const previous: Vector3 | undefined = before.before[index];
      if (was !== undefined) chain.at[index]?.copy(was);
      if (previous !== undefined) chain.before[index]?.copy(previous);
    }
    chain.lastRoot.copy(before.lastRoot);
    chain.seeded = true;
  }
  return next;
}

export function hangingDynamics(dynamics: RigDynamics): RigDynamics {
  return { ...dynamics, chains: dynamics.chains.filter((chain: RigChain): boolean => chain.hangs === true) };
}

export function createBoneDynamics(model: Object3D, dynamics: RigDynamics, skip?: () => SkinnedMesh | null, covered?: () => boolean): BoneDynamics | null {
  if (dynamics.chains.length === 0) return null;
  let chains: ChainState[] | null = null;
  let stale: boolean = false;
  let capsules: Capsule[] = [];
  let clock: number = 0;
  const lain: Lain | null = dynamics.sharesRest === true ? LAIN : null;
  const build = (): ChainState[] => {
    const skipped: SkinnedMesh | null = skip?.() ?? null;
    const meshes: SkinnedMesh[] = skinnedMeshes(model).filter((mesh: SkinnedMesh): boolean => mesh !== skipped);
    capsules = dynamics.colliders.map((def: RigCollider): Capsule | null => buildCapsule(model, def)).filter((capsule: Capsule | null): capsule is Capsule => capsule !== null);
    const found: (Bone[] | null)[] = dynamics.chains.map((def: RigChain): Bone[] | null => chainBones(model, def));
    const resolved: Bone[][] = found.filter((bones: Bone[] | null): bones is Bone[] => bones !== null);
    const hems: Set<Bone> = new Set<Bone>(resolved.map((bones: Bone[]): Bone | undefined => bones[bones.length - 1]).filter((bone: Bone | undefined): bone is Bone => bone !== undefined));
    const gathers: ReadonlyMap<Bone, Gather> = gatheredOnce(dynamics, meshes, resolved.flat(), hems);
    return dynamics.chains
      .map((def: RigChain, order: number): ChainState | null => {
        const bones: Bone[] | null = found[order] ?? null;
        return bones === null ? null : buildChain(meshes, def, bones, gathers, order, capsules.length);
      })
      .filter((chain: ChainState | null): chain is ChainState => chain !== null);
  };
  const restore = (): void => {
    if (chains === null) return;
    for (const chain of chains) {
      for (let index: number = chain.links.length - 1; index >= 0; index -= 1) {
        const link: Link | undefined = chain.links[index];
        if (link === undefined || !link.applied) continue;
        link.bone.position.copy(link.position);
        link.bone.quaternion.copy(link.rotation);
        link.applied = false;
      }
    }
  };
  return {
    restore,
    refresh(): void {
      stale = true;
    },
    ready(): void {
      chains ??= build();
    },
    step(dt: number, calm: boolean, under?: number): void {
      if (stale && chains !== null) {
        restore();
        chains = carryOver(chains, build());
      }
      stale = false;
      chains ??= build();
      if (chains.length === 0) return;
      model.updateWorldMatrix(true, true);
      const scale: number = scratch.scale.setFromMatrixScale(model.matrixWorld).x;
      const ground: number = under ?? scratch.offset.setFromMatrixPosition(model.matrixWorld).y;
      for (const capsule of capsules) {
        capsule.a.setFromMatrixPosition(capsule.from.matrixWorld);
        capsule.b.setFromMatrixPosition(capsule.to.matrixWorld);
      }
      const frame: number = Math.min(Math.max(0, dt), BONE_DYNAMICS.longestFrame);
      clock += frame;
      const underHelmet: boolean = covered?.() ?? false;
      for (const chain of chains) {
        if (underHelmet && chain.def.stillWhenCovered === true) {
          chain.seeded = false;
          continue;
        }
        readPose(chain);
        measureReach(chain, capsules, scale);
        const floor: number = ground + chain.def.radius * scale;
        if (!chain.seeded || chain.root.distanceTo(chain.lastRoot) > BONE_DYNAMICS.jump) seed(chain, capsules, floor, lain);
        const slices: number = Math.ceil(frame / BONE_DYNAMICS.substep);
        for (let slice: number = 1; slice <= slices; slice += 1) relax(chain, capsules, frame / slices, clock - frame + frame * slice / slices, !calm, slice / slices, chain.def.damping, floor);
        chain.lastRoot.copy(chain.root);
        writePose(chain);
      }
    },
  };
}
