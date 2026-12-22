import type { Accessor, Document, Mesh, Node, Primitive, Skin } from '@gltf-transform/core';

type Point = readonly [x: number, y: number, z: number];
type Influence = readonly [joint: number, weight: number];

interface FrontBone {
  readonly name: string;
  readonly at: Point;
}

const HAIR_MESHES: ReadonlySet<string> = new Set<string>(['hair', 'hair_crown']);
const HEAD: string = 'DEF-spine.006';
const HELM_TARGET: string = 'MageHairHelm';
const SKIN_SLOTS: number = 4;
const WEIGHT_STEPS: number = 255;

export const HAIR_VOLUME = {
  axisZ: -0.025,
  lift: 0.011,
  liftFrom: 1.4,
  liftTo: 1.515,
  fringeFrom: 0.012,
  fringeTo: 0.07,
  spread: 0.012,
  spreadFrom: 1.0,
  spreadFull: 1.19,
  spreadEase: 1.24,
  spreadEnd: 1.392,
  faceFrom: -0.035,
  faceTo: 0.02,
} as const;

export const FRONT_LOCKS = {
  rootX: 0.071,
  tipX: 0.077,
  rootY: 1.392,
  midY: 1.342,
  z: 0.004,
  dropFrom: 1.302,
  dropTo: 1.398,
  tipFrom: 1.292,
  tipTo: 1.352,
  sideFrom: 0.03,
  sideTo: 0.058,
  backFrom: -0.088,
  backTo: -0.052,
} as const;

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function hairVolume([x, y, z]: Point): Point {
  const v = HAIR_VOLUME;
  const reach: number = Math.hypot(x, z - v.axisZ);
  const lift: number = v.lift * smoothstep(v.liftFrom, v.liftTo, y) * (1 - smoothstep(v.fringeFrom, v.fringeTo, z));
  const band: number = smoothstep(v.spreadFrom, v.spreadFull, y) * (1 - smoothstep(v.spreadEase, v.spreadEnd, y));
  const spread: number = v.spread * band * (1 - smoothstep(v.faceFrom, v.faceTo, z));
  return reach === 0 ? [0, lift, 0] : [spread * x / reach, lift, spread * (z - v.axisZ) / reach];
}

export function frontShare([x, y, z]: Point): readonly [root: number, tip: number] {
  const f = FRONT_LOCKS;
  const free: number = (1 - smoothstep(f.dropFrom, f.dropTo, y)) * smoothstep(f.sideFrom, f.sideTo, Math.abs(x)) * smoothstep(f.backFrom, f.backTo, z);
  const tip: number = 1 - smoothstep(f.tipFrom, f.tipTo, y);
  return [free * (1 - tip), free * tip];
}

export function packWeights(influences: ReadonlyMap<number, number>): Influence[] {
  const strongest: Influence[] = [...influences].filter(([, weight]: Influence): boolean => weight > 0).toSorted((a: Influence, b: Influence): number => b[1] - a[1]).slice(0, SKIN_SLOTS);
  const total: number = strongest.reduce((sum: number, [, weight]: Influence): number => sum + weight, 0);
  if (total <= 0) throw new Error('Unweighted hair vertex');
  while (strongest.length < SKIN_SLOTS) strongest.push([0, 0]);
  let cumulative: number = 0;
  return strongest.map(([joint, weight]: Influence): Influence => {
    const previous: number = Math.round(cumulative);
    cumulative += WEIGHT_STEPS * weight / total;
    return [joint, (Math.round(cumulative) - previous) / WEIGHT_STEPS];
  });
}

function required(accessor: Accessor | null | undefined): Accessor {
  if (accessor === null || accessor === undefined) throw new Error('Missing hair attribute');
  return accessor;
}

function hairParts(document: Document): readonly { readonly mesh: Mesh; readonly part: Primitive }[] {
  return document.getRoot().listMeshes().filter((mesh: Mesh): boolean => HAIR_MESHES.has(mesh.getName()))
    .flatMap((mesh: Mesh): { readonly mesh: Mesh; readonly part: Primitive }[] => mesh.listPrimitives().map((part: Primitive) => ({ mesh, part })));
}

function pointAt(accessor: Accessor, index: number): Point {
  const [x = 0, y = 0, z = 0]: number[] = accessor.getElement(index, []);
  return [x, y, z];
}

export function fillMageHair(document: Document): void {
  for (const { mesh, part } of hairParts(document)) {
    if (part.getExtras()['filled'] === true) continue;
    const positions: Accessor = required(part.getAttribute('POSITION'));
    const names: unknown = mesh.getExtras()['targetNames'];
    const helm: number = Array.isArray(names) ? names.indexOf(HELM_TARGET) : -1;
    const covered: Accessor | null = helm < 0 ? null : required(part.listTargets()[helm]?.getAttribute('POSITION'));
    for (let index: number = 0; index < positions.getCount(); index += 1) {
      const at: Point = pointAt(positions, index);
      const by: Point = hairVolume(at);
      positions.setElement(index, [at[0] + by[0], at[1] + by[1], at[2] + by[2]]);
      if (covered === null) continue;
      const under: Point = pointAt(covered, index);
      covered.setElement(index, [under[0] - by[0], under[1] - by[1], under[2] - by[2]]);
    }
    part.setExtras({ ...part.getExtras(), filled: true });
  }
}

function frontBones(side: 'L' | 'R'): readonly [root: FrontBone, tip: FrontBone] {
  const f = FRONT_LOCKS;
  const sign: number = side === 'L' ? 1 : -1;
  return [
    { name: `DEF-hair_front.${side}.001`, at: [sign * f.rootX, f.rootY, f.z] },
    { name: `DEF-hair_front.${side}.002`, at: [sign * f.tipX, f.midY, f.z] },
  ];
}

function addBone(document: Document, skin: Skin, parent: Node, parentJoint: number, bone: FrontBone): Node {
  const inverses: Accessor = required(skin.getInverseBindMatrices());
  const bind: number[] = inverses.getElement(parentJoint, []);
  const local: number[] = [0, 1, 2].map((row: number): number =>
    (bind[row] ?? 0) * bone.at[0] + (bind[4 + row] ?? 0) * bone.at[1] + (bind[8 + row] ?? 0) * bone.at[2] + (bind[12 + row] ?? 0));
  const node: Node = document.createNode(bone.name).setTranslation([local[0] ?? 0, local[1] ?? 0, local[2] ?? 0]);
  parent.addChild(node);
  const count: number = inverses.getCount();
  const grown: Float32Array = new Float32Array((count + 1) * 16);
  for (let index: number = 0; index < count; index += 1) grown.set(inverses.getElement(index, []), index * 16);
  grown.set(bind.map((value: number, cell: number): number => cell >= 12 && cell < 15 ? value - (local[cell - 12] ?? 0) : value), count * 16);
  inverses.setArray(grown);
  skin.addJoint(node);
  return node;
}

export function freeFrontLocks(document: Document): void {
  const skin: Skin | undefined = document.getRoot().listSkins()[0];
  if (skin === undefined) throw new Error('Missing mage skin');
  const named = (name: string): number => skin.listJoints().findIndex((joint: Node): boolean => joint.getName() === name);
  const head: number = named(HEAD);
  const headNode: Node | undefined = skin.listJoints()[head];
  if (headNode === undefined) throw new Error('Missing mage head joint');
  if (named(frontBones('L')[0].name) >= 0) return;
  for (const side of ['L', 'R'] as const) {
    const [root, tip] = frontBones(side);
    const rootNode: Node = addBone(document, skin, headNode, head, root);
    addBone(document, skin, rootNode, named(root.name), tip);
  }
  const left: readonly number[] = frontBones('L').map((bone: FrontBone): number => named(bone.name));
  const right: readonly number[] = frontBones('R').map((bone: FrontBone): number => named(bone.name));
  for (const { part } of hairParts(document)) {
    const positions: Accessor = required(part.getAttribute('POSITION'));
    const joints: Accessor = required(part.getAttribute('JOINTS_0'));
    const weights: Accessor = required(part.getAttribute('WEIGHTS_0'));
    for (let index: number = 0; index < positions.getCount(); index += 1) {
      const at: Point = pointAt(positions, index);
      const shares: readonly number[] = frontShare(at);
      if (shares.every((share: number): boolean => share === 0)) continue;
      const influences: Map<number, number> = new Map<number, number>();
      const skinned: number[] = weights.getElement(index, []);
      for (const [slot, joint] of joints.getElement(index, []).entries()) influences.set(joint, (influences.get(joint) ?? 0) + (skinned[slot] ?? 0));
      const held: number = influences.get(head) ?? 0;
      if (held === 0) continue;
      for (const [order, share] of shares.entries()) {
        const joint: number | undefined = (at[0] > 0 ? left : right)[order];
        if (joint === undefined) throw new Error('Missing front lock joint');
        influences.set(joint, held * share);
        influences.set(head, (influences.get(head) ?? 0) - held * share);
      }
      const packed: readonly Influence[] = packWeights(influences);
      joints.setElement(index, packed.map(([joint]: Influence): number => joint));
      weights.setElement(index, packed.map(([, weight]: Influence): number => weight));
    }
  }
}
