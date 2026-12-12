import type { Bone, BufferGeometry, Object3D, SkinnedMesh } from 'three';
import { BufferAttribute, DynamicDrawUsage, MathUtils, Matrix3, Matrix4, PropertyBinding, Vector3 } from 'three';
import { createShadowCaster, simplifiedIndex } from './shadow-caster.ts';
import { shareWearGeometry, skinnedMeshes } from './wearables.ts';
import { createMageHipContact, type MageHipContact } from './mage-hip-contact.ts';

const CLOTH = {
  mesh: 'outfit',
  pelvis: 'DEF-spine',
  jointPrefix: 'DEF-skirt_back_chain_',
  influences: 4,
  falloff: 0.021,
  offsetGradient: 0.52,
  contactPasses: 3,
  minimumSpan: 1e-8,
  seamPrecision: 5,
  movingHipFit: 0.8,
  drapeGait: 0.9,
  drapeTurnRate: 3.8,
  drapeRelease: 0.06,
  drapeSettle: 0.16,
  colliders: [
    ['DEF-thigh.L', 'DEF-thigh.R', 0.126],
    ['DEF-thigh.L', 'DEF-shin.L', 0.119],
    ['DEF-thigh.R', 'DEF-shin.R', 0.119],
    ['DEF-shin.L', 'DEF-foot.L', 0.108],
    ['DEF-shin.R', 'DEF-foot.R', 0.108],
    ['DEF-foot.L', 'DEF-toe.L', 0.105],
    ['DEF-foot.R', 'DEF-toe.R', 0.105],
  ],
} as const;

interface Capsule {
  readonly from: Bone;
  readonly to: Bone;
  readonly radius: number;
  readonly start: Vector3;
  readonly axis: Vector3;
  readonly min: Vector3;
  readonly max: Vector3;
  span: number;
  rearSlope: number;
}

interface Joint {
  readonly bone: Bone;
  readonly bind: Matrix4;
  readonly pose: Matrix4;
}

interface Influence {
  readonly joint: Joint;
  readonly weight: number;
}

interface Particle {
  readonly index: number;
  readonly rest: Vector3;
  readonly shaped: Vector3;
  readonly influences: readonly Influence[];
  readonly freedom: number;
  offset: number;
  previous: number;
}

interface Edge {
  readonly a: Particle;
  readonly b: Particle;
  allowance: number;
}

export interface MageCloth {
  readonly mesh: SkinnedMesh;
  readonly shadow: SkinnedMesh | null;
  step(dt?: number, gait?: number, turn?: number | null, sourcePose?: boolean): void;
  reset(): void;
  dispose(): void;
}

function capsulesFor(bones: readonly Bone[]): Capsule[] {
  const named: Map<string, Bone> = new Map<string, Bone>(bones.map((bone: Bone): [string, Bone] => [bone.name, bone]));
  const capsules: Capsule[] = [];
  for (const [from, to, radius] of CLOTH.colliders) {
    const a: Bone | undefined = named.get(PropertyBinding.sanitizeNodeName(from));
    const b: Bone | undefined = named.get(PropertyBinding.sanitizeNodeName(to));
    if (a !== undefined && b !== undefined) capsules.push({ from: a, to: b, radius, start: new Vector3(), axis: new Vector3(), min: new Vector3(), max: new Vector3(), span: 0, rearSlope: 0 });
  }
  return capsules;
}

function rearContact(point: Vector3, capsule: Capsule): number {
  const { start, axis, radius, min, max, span, rearSlope } = capsule;
  if (point.x < min.x || point.y < min.y || point.x > max.x || point.y > max.y || point.z <= min.z) return 0;
  const x: number = point.x - start.x;
  const y: number = point.y - start.y;
  const centre: number = span > CLOTH.minimumSpan ? (x * axis.x + y * axis.y) / span : 0;
  const closest: number = Math.min(1, Math.max(0, centre));
  const px: number = x - axis.x * closest;
  const py: number = y - axis.y * closest;
  const edge: number = radius - Math.sqrt(px * px + py * py);
  if (edge <= 0) return 0;
  const cross: number = x * axis.y - y * axis.x;
  const rim: number = Math.max(0, radius * radius - (span > CLOTH.minimumSpan ? cross * cross / span : x * x + y * y));
  const back: number = span > CLOTH.minimumSpan ? centre - rearSlope * Math.sqrt(rim) : Number(axis.z < 0);
  const t: number = Math.min(1, Math.max(0, back));
  const dx: number = x - axis.x * t;
  const dy: number = y - axis.y * t;
  const rear: number = start.z + axis.z * t - Math.sqrt(Math.max(0, radius * radius - dx * dx - dy * dy));
  const fade: number = Math.min(1, edge / CLOTH.falloff);
  return Math.min(0, rear - point.z) * fade * fade * (3 - 2 * fade);
}

function fabricEdges(source: BufferGeometry, particles: readonly Particle[]): Edge[] {
  const fromIndex: Map<number, Particle> = new Map<number, Particle>(particles.map((particle: Particle): [number, Particle] => [particle.index, particle]));
  const edges: Edge[] = [];
  const linked: Set<number> = new Set<number>();
  const link = (a: Particle | undefined, b: Particle | undefined): void => {
    if (a === undefined || b === undefined || a === b) return;
    const key: number = Math.min(a.index, b.index) * source.getAttribute('position').count + Math.max(a.index, b.index);
    if (linked.has(key)) return;
    linked.add(key);
    edges.push({ a, b, allowance: a.rest.distanceTo(b.rest) * CLOTH.offsetGradient });
  };
  const index: BufferAttribute | null = source.getIndex();
  if (index !== null) {
    for (let corner: number = 0; corner < index.count; corner += 3) {
      const a: Particle | undefined = fromIndex.get(index.getX(corner));
      const b: Particle | undefined = fromIndex.get(index.getX(corner + 1));
      const c: Particle | undefined = fromIndex.get(index.getX(corner + 2));
      link(a, b);
      link(b, c);
      link(c, a);
    }
  }
  const matched: Map<string, Particle> = new Map<string, Particle>();
  for (const particle of particles) {
    const { x, y, z } = particle.rest;
    const key: string = `${x.toFixed(CLOTH.seamPrecision)}|${y.toFixed(CLOTH.seamPrecision)}|${z.toFixed(CLOTH.seamPrecision)}`;
    const match: Particle | undefined = matched.get(key);
    if (match === undefined) matched.set(key, particle);
    else link(match, particle);
  }
  return edges;
}

function panelShadow(mesh: SkinnedMesh, positions: Float32Array, output: BufferAttribute): SkinnedMesh | null {
  const source: BufferGeometry = mesh.geometry;
  const index: BufferAttribute | null = source.getIndex();
  if (index === null || mesh.parent === null) return null;
  const indices: Uint32Array = Uint32Array.from({ length: index.count }, (_: unknown, at: number): number => index.getX(at));
  const shadow: SkinnedMesh = createShadowCaster(mesh);
  shadow.geometry.setAttribute('position', output);
  shadow.geometry.setAttribute('skinIndex', source.getAttribute('skinIndex'));
  shadow.geometry.setAttribute('skinWeight', source.getAttribute('skinWeight'));
  shadow.geometry.setIndex(new BufferAttribute(simplifiedIndex(indices, positions), 1));
  const morphs = source.morphAttributes.position;
  if (morphs !== undefined) {
    shadow.geometry.morphAttributes.position = morphs;
    shadow.geometry.morphTargetsRelative = source.morphTargetsRelative;
    shadow.morphTargetInfluences = mesh.morphTargetInfluences;
  }
  mesh.parent.add(shadow);
  return shadow;
}

export function createMageCloth(model: Object3D, combinedShadows: boolean): MageCloth | null {
  const mesh: SkinnedMesh | undefined = skinnedMeshes(model).find((candidate: SkinnedMesh): boolean => candidate.name === CLOTH.mesh);
  if (mesh === undefined) return null;
  const source: BufferGeometry = mesh.geometry;
  const morphs = source.morphAttributes.position ?? [];
  if (morphs.length > 0 && !source.morphTargetsRelative) return null;
  const positions = source.getAttribute('position');
  const indices = source.getAttribute('skinIndex');
  const weights = source.getAttribute('skinWeight');
  const { bones, boneInverses } = mesh.skeleton;
  const capsules: Capsule[] = capsulesFor(bones);
  const joints: Map<number, Joint> = new Map<number, Joint>();
  const particles: Particle[] = [];
  const coordinates: Float32Array = new Float32Array(positions.count * 3);
  const output: BufferAttribute = new BufferAttribute(coordinates, 3).setUsage(DynamicDrawUsage);
  for (let index: number = 0; index < positions.count; index += 1) {
    const rest: Vector3 = new Vector3().fromBufferAttribute(positions, index);
    output.setXYZ(index, rest.x, rest.y, rest.z);
    let freedom: number = 0;
    for (let slot: number = 0; slot < CLOTH.influences; slot += 1) {
      if (bones[indices.getComponent(index, slot)]?.name.startsWith(CLOTH.jointPrefix) === true) freedom += weights.getComponent(index, slot);
    }
    if (freedom <= 0) continue;
    const influences: Influence[] = [];
    for (let slot: number = 0; slot < CLOTH.influences; slot += 1) {
      const indexOfJoint: number = indices.getComponent(index, slot);
      const weight: number = weights.getComponent(index, slot);
      const bone: Bone | undefined = bones[indexOfJoint];
      const inverse: Matrix4 | undefined = boneInverses[indexOfJoint];
      if (weight <= 0 || bone === undefined || inverse === undefined) continue;
      const joint: Joint = joints.get(indexOfJoint) ?? { bone, bind: inverse.clone().multiply(mesh.bindMatrix), pose: new Matrix4() };
      joints.set(indexOfJoint, joint);
      influences.push({ joint, weight });
    }
    particles.push({ index, rest, shaped: rest.clone(), influences, freedom, offset: 0, previous: 0 });
  }
  if (particles.length === 0 || capsules.length === 0) return null;

  const edges: Edge[] = fabricEdges(source, particles);
  const hips: MageHipContact | null = createMageHipContact(mesh, new Set<number>(particles.map((particle: Particle): number => particle.index)));
  const geometry: BufferGeometry = shareWearGeometry(source);
  for (const group of source.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  geometry.setDrawRange(source.drawRange.start, source.drawRange.count);
  geometry.morphAttributes = source.morphAttributes;
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  geometry.setAttribute('position', output);
  const shadow: SkinnedMesh | null = combinedShadows ? panelShadow(mesh, coordinates, output) : null;
  if (combinedShadows) mesh.castShadow = shadow === null;
  const pelvisIndex: number = bones.findIndex((bone: Bone): boolean => bone.name === CLOTH.pelvis);
  const pelvis: Bone | undefined = bones[pelvisIndex];
  const pelvisBind: Matrix4 | undefined = boneInverses[pelvisIndex]?.clone().multiply(mesh.bindMatrix);
  const intoLocal: Matrix4 = new Matrix4();
  const intoPelvis: Matrix4 = new Matrix4();
  const point: Vector3 = new Vector3();
  const value: Vector3 = new Vector3();
  const linear: Matrix3 = new Matrix3();
  const rotation: Matrix3 = new Matrix3();
  const morphWeights: number[] = morphs.map((): number => 0);
  const shapeCloth = (): void => {
    let changed: boolean = false;
    for (let index: number = 0; index < morphs.length; index += 1) {
      const weight: number = mesh.morphTargetInfluences?.[index] ?? 0;
      if (weight !== morphWeights[index]) {
        morphWeights[index] = weight;
        changed = true;
      }
    }
    if (!changed) return;
    for (const particle of particles) {
      particle.shaped.copy(particle.rest);
      for (const [index, morph] of morphs.entries()) {
        const weight: number = morphWeights[index] ?? 0;
        if (weight !== 0) particle.shaped.addScaledVector(value.fromBufferAttribute(morph, particle.index), weight);
      }
    }
    for (const edge of edges) edge.allowance = edge.a.shaped.distanceTo(edge.b.shaped) * CLOTH.offsetGradient;
  };
  const reset = (): void => {
    mesh.geometry = source;
  };
  let drape: number = 1;
  return {
    mesh,
    shadow,
    reset,
    step(dt: number = 0, gait: number = 0, turn: number | null = 0, sourcePose: boolean = false): void {
      const first: boolean = mesh.geometry !== geometry;
      mesh.geometry = geometry;
      shapeCloth();
      const turnRate: number = turn !== null && dt > 0 ? Math.abs(turn) / dt : 0;
      const moving: number = turn === null || sourcePose ? 1 : Math.max(gait / CLOTH.drapeGait, turnRate / CLOTH.drapeTurnRate);
      const elapsed: number = Math.max(0, dt);
      const target: number = 1 - MathUtils.clamp(moving, 0, 1);
      drape += MathUtils.clamp(target - drape, -elapsed / CLOTH.drapeRelease, elapsed / CLOTH.drapeSettle);
      const hipFit: number = MathUtils.lerp(CLOTH.movingHipFit, 1, MathUtils.smoothstep(drape, 0, 1));
      mesh.updateMatrixWorld(true);
      intoLocal.copy(mesh.matrixWorld).invert();
      if (pelvis !== undefined && pelvisBind !== undefined) {
        intoPelvis.multiplyMatrices(intoLocal, pelvis.matrixWorld).multiply(pelvisBind).invert();
        intoLocal.premultiply(intoPelvis);
      }
      hips?.pose(intoPelvis);
      for (const capsule of capsules) {
        capsule.start.setFromMatrixPosition(capsule.from.matrixWorld).applyMatrix4(intoLocal);
        const end: Vector3 = value.setFromMatrixPosition(capsule.to.matrixWorld).applyMatrix4(intoLocal);
        capsule.min.copy(capsule.start).min(end).addScalar(-capsule.radius);
        capsule.max.copy(capsule.start).max(end).addScalar(capsule.radius);
        const axis: Vector3 = capsule.axis.subVectors(end, capsule.start);
        capsule.span = axis.x * axis.x + axis.y * axis.y;
        capsule.rearSlope = capsule.span > CLOTH.minimumSpan ? axis.z / Math.sqrt(capsule.span * axis.lengthSq()) : 0;
      }
      for (const { bone, bind, pose: local } of joints.values()) local.multiplyMatrices(intoLocal, bone.matrixWorld).multiply(bind);
      let contact: boolean = false;
      for (const particle of particles) {
        point.set(0, 0, 0);
        for (const { joint, weight } of particle.influences) point.addScaledVector(value.copy(particle.shaped).applyMatrix4(joint.pose), weight);
        let offset: number = 0;
        for (const capsule of capsules) offset = Math.min(offset, rearContact(point, capsule));
        if (hips !== null) {
          offset *= particle.freedom;
          offset = MathUtils.lerp(offset, hips.limit(point, particle.shaped.y, offset), hipFit);
        }
        particle.offset = offset;
        contact ||= offset < 0;
      }
      if (contact) {
        for (let pass: number = 0; pass < CLOTH.contactPasses; pass += 1) {
          for (const { a, b, allowance } of edges) {
            a.offset = Math.min(a.offset, b.offset + allowance);
            b.offset = Math.min(b.offset, a.offset + allowance);
          }
        }
      }
      let changed: boolean = false;
      for (const particle of particles) {
        const { rest, index } = particle;
        const offset: number = hips === null ? particle.offset * particle.freedom : particle.offset;
        if (!first && offset === 0 && particle.previous === 0) continue;
        particle.previous = offset;
        changed = true;
        if (offset === 0) {
          output.setXYZ(index, rest.x, rest.y, rest.z);
          continue;
        }
        linear.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
        for (const { joint, weight } of particle.influences) {
          rotation.setFromMatrix4(joint.pose);
          for (let entry: number = 0; entry < rotation.elements.length; entry += 1) {
            linear.elements[entry] = (linear.elements[entry] ?? 0) + (rotation.elements[entry] ?? 0) * weight;
          }
        }
        value.set(0, 0, offset).applyMatrix3(linear.invert()).add(rest);
        output.setXYZ(index, value.x, value.y, value.z);
      }
      if (changed) output.needsUpdate = true;
    },
    dispose(): void {
      reset();
      if (shadow !== null) {
        shadow.removeFromParent();
        shadow.geometry.attributes = {};
        shadow.geometry.morphAttributes = {};
        shadow.geometry.dispose();
      }
      geometry.attributes = { position: output };
      geometry.setIndex(null);
      geometry.morphAttributes = {};
      geometry.dispose();
    },
  };
}
