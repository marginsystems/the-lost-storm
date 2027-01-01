import type { BufferGeometry, FrustumArray, Object3D } from 'three';
import { Box3, Frustum, InterleavedBufferAttribute, Matrix4, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { Vertices } from './vertex-layout.ts';
import { renderBudget } from '../mobile/quality.ts';

export const SKIN_SIGHT = { verticesPerFrame: 4096, influences: 4, margin: 0.04, denseVertices: 2048, edge: 1.5, screenPlanes: 4 } as const;

interface JointBox {
  readonly index: number;
  readonly bounds: Box3;
}

interface Motion {
  readonly delta: Vertices;
  readonly version: number;
}

interface SkinBoxes {
  readonly position: Vertices;
  readonly joints: Vertices;
  readonly weights: Vertices;
  readonly positionVersion: number;
  readonly jointVersion: number;
  readonly weightVersion: number;
  readonly byJoint: Map<number, Box3>;
  readonly parts: JointBox[];
  readonly motion: readonly Motion[];
  deviation: number;
  next: number;
}

const cached: WeakMap<BufferGeometry, SkinBoxes | null> = new WeakMap();
const point: Vector3 = new Vector3();
const reach: Vector3 = new Vector3();
const lower: Vector3 = new Vector3();
const upper: Vector3 = new Vector3();
const crowd: WeakSet<Object3D> = new WeakSet();
const pivot: Sphere = new Sphere(new Vector3(), SKIN_SIGHT.margin);
const pose: Matrix4 = new Matrix4();
const joint: Box3 = new Box3();
const whole: Box3 = new Box3();
let remaining: number | null = null;

function version(attribute: Vertices): number {
  return attribute instanceof InterleavedBufferAttribute ? attribute.data.version : attribute.version;
}

function begin(geometry: BufferGeometry): SkinBoxes | null {
  const position: Vertices | undefined = geometry.attributes['position'];
  const joints: Vertices | undefined = geometry.attributes['skinIndex'];
  const weights: Vertices | undefined = geometry.attributes['skinWeight'];
  if (position === undefined || joints === undefined || weights === undefined || position.count === 0 || position.count !== joints.count || position.count !== weights.count || joints.itemSize !== SKIN_SIGHT.influences || weights.itemSize !== SKIN_SIGHT.influences) return null;
  const motion: Motion[] = [];
  for (const delta of geometry.morphAttributes.position ?? []) {
    if (!geometry.morphTargetsRelative || delta.count !== position.count || delta.itemSize !== 3) return null;
    motion.push({ delta, version: version(delta) });
  }
  return { position, joints, weights, positionVersion: version(position), jointVersion: version(joints), weightVersion: version(weights), byJoint: new Map(), parts: [], motion, deviation: 0, next: 0 };
}

function current(geometry: BufferGeometry, skin: SkinBoxes): boolean {
  if ((geometry.morphAttributes.position?.length ?? 0) !== skin.motion.length) return false;
  for (const [index, motion] of skin.motion.entries()) {
    if (!geometry.morphTargetsRelative || motion.delta !== geometry.morphAttributes.position?.[index] || version(motion.delta) !== motion.version) return false;
  }
  return skin.position === geometry.attributes['position'] && skin.joints === geometry.attributes['skinIndex'] && skin.weights === geometry.attributes['skinWeight']
    && skin.positionVersion === version(skin.position) && skin.jointVersion === version(skin.joints) && skin.weightVersion === version(skin.weights);
}

function measure(skin: SkinBoxes, end: number): boolean {
  const { position, joints, weights, byJoint, parts } = skin;
  for (; skin.next < end; skin.next += 1) {
    point.fromBufferAttribute(position, skin.next);
    if (skin.motion.length > 0) {
      reach.set(0, 0, 0);
      for (const { delta } of skin.motion) {
        reach.x += Math.abs(delta.getX(skin.next));
        reach.y += Math.abs(delta.getY(skin.next));
        reach.z += Math.abs(delta.getZ(skin.next));
      }
      if (!Number.isFinite(reach.lengthSq())) return false;
      lower.copy(point).sub(reach);
      upper.copy(point).add(reach);
    }
    let sum: number = 0;
    for (let slot: number = 0; slot < SKIN_SIGHT.influences; slot += 1) {
      const weight: number = weights.getComponent(skin.next, slot);
      if (weight === 0) continue;
      if (weight < 0 || !Number.isFinite(weight)) return false;
      sum += weight;
      const index: number = joints.getComponent(skin.next, slot);
      let bounds: Box3 | undefined = byJoint.get(index);
      if (bounds === undefined) {
        bounds = new Box3();
        byJoint.set(index, bounds);
        parts.push({ index, bounds });
      }
      if (skin.motion.length === 0) bounds.expandByPoint(point);
      else bounds.expandByPoint(lower).expandByPoint(upper);
    }
    if (sum === 0) return false;
    skin.deviation = Math.max(skin.deviation, Math.abs(1 - sum));
  }
  return true;
}

function keepPivot(view: Frustum | FrustumArray, mesh: SkinnedMesh): boolean {
  if (!(view instanceof Frustum) || (!crowd.has(mesh) && (mesh.geometry.attributes['position']?.count ?? 0) < SKIN_SIGHT.denseVertices)) return view.intersectsSphere(pivot);
  let index: number = 0;
  for (const plane of view.planes) {
    const clearance: number = index < SKIN_SIGHT.screenPlanes ? SKIN_SIGHT.edge : -pivot.radius;
    if (plane.distanceToPoint(pivot.center) < clearance) return false;
    index += 1;
  }
  return true;
}

function inView(this: SkinnedMesh, view: Frustum | FrustumArray): boolean {
  if (remaining === null) return true;
  pivot.center.setFromMatrixPosition(this.matrixWorld);
  const geometry: BufferGeometry = this.geometry;
  if (keepPivot(view, this)) return true;
  if (this.morphTargetInfluences !== undefined) {
    for (const amount of this.morphTargetInfluences) {
      if (amount === 0) continue;
      if (!crowd.has(this) || !Number.isFinite(amount) || Math.abs(amount) > 1 || this.morphTargetInfluences.length !== geometry.morphAttributes.position?.length) return true;
    }
  }
  let skin: SkinBoxes | null | undefined = cached.get(geometry);
  if (skin === undefined) {
    skin = begin(geometry);
    cached.set(geometry, skin);
  }
  if (skin === null || !current(geometry, skin)) return true;
  if (skin.next < skin.position.count) {
    const end: number = Math.min(skin.position.count, skin.next + remaining);
    remaining -= end - skin.next;
    if (!measure(skin, end)) {
      cached.set(geometry, null);
      return true;
    }
    if (skin.next < skin.position.count) return true;
    skin.byJoint.clear();
  }
  whole.makeEmpty();
  for (const { index, bounds } of skin.parts) {
    const bone = this.skeleton.bones[index];
    const inverse = this.skeleton.boneInverses[index];
    if (bone === undefined || inverse === undefined) return true;
    pose.multiplyMatrices(bone.matrixWorld, inverse).multiply(this.bindMatrix);
    whole.union(joint.copy(bounds).applyMatrix4(pose));
  }
  whole.applyMatrix4(pose.multiplyMatrices(this.matrixWorld, this.bindMatrixInverse));
  const stretch: number = Math.max(whole.min.distanceTo(pivot.center), whole.max.distanceTo(pivot.center)) * skin.deviation;
  return view.intersectsBox(whole.expandByScalar(SKIN_SIGHT.margin + stretch));
}

export function setSkinCulling(mesh: Object3D, enemy: boolean): void {
  mesh.frustumCulled = false;
  if (enemy && renderBudget().name === 'mobile') cullPosedSkin(mesh);
}

export function cullPosedSkin(mesh: Object3D): void {
  if (!(mesh instanceof SkinnedMesh)) return;
  mesh.frustumCulled = true;
  mesh.intersectsFrustum = inView;
}

export function cullCrowdSkins(root: Object3D): void {
  root.traverse((part: Object3D): void => {
    if (!(part instanceof SkinnedMesh) || part.frustumCulled) return;
    if (part.castShadow && part.name !== 'mantle_leather' && part.name !== 'mantle_dark_steel') return;
    crowd.add(part);
    cullPosedSkin(part);
  });
}

export function cullAlike(part: Object3D, known: Object3D): void {
  if (crowd.has(known)) cullCrowdSkins(part);
}

export function drawPosedSkins(draw: () => void): void {
  if (remaining !== null) {
    draw();
    return;
  }
  remaining = SKIN_SIGHT.verticesPerFrame;
  try {
    draw();
  } finally {
    remaining = null;
  }
}
