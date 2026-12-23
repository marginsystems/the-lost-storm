import { Bone, type BufferAttribute, type BufferGeometry, Float32BufferAttribute, type InterleavedBufferAttribute, Matrix4, type Object3D, Skeleton, type SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import type { RigCloth, RigClothPanel } from '../../sim/content/rig-types.ts';
import { shareWearGeometry, skinnedMeshes } from './wearables.ts';

export const CLOTH_PANEL = { slots: 4, held: 0.9, sides: 2 } as const;

type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface HungPanel {
  readonly def: RigClothPanel;
  readonly from: number;
  readonly bones: readonly (readonly number[])[];
}

interface HungBones {
  readonly bones: readonly Bone[];
  readonly inverses: readonly Matrix4[];
  readonly panels: readonly HungPanel[];
}

export function panelBone(panel: number, side: number, row: number): string {
  return `cloth_${panel}_${side}_${row}`;
}

export function panelChains(cloth: RigCloth): readonly (readonly string[])[] {
  return cloth.panels.flatMap((def: RigClothPanel, panel: number): string[][] => Array.from({ length: CLOTH_PANEL.sides }, (_none: unknown, side: number): string[] => Array.from({ length: def.rows }, (_row: unknown, row: number): string => panelBone(panel, side, row))));
}

function rowHeight({ from, to, rows }: RigClothPanel): number {
  return (to[1] - from[1]) / rows;
}

function panelBones(panel: number, def: RigClothPanel, owner: Bone, inverse: Matrix4): { readonly bones: Bone[]; readonly inverses: Matrix4[] } {
  const bones: Bone[] = [];
  const inverses: Matrix4[] = [];
  const fall: number = rowHeight(def);
  for (let side: number = 0; side < CLOTH_PANEL.sides; side += 1) {
    const top: Vector3 = new Vector3(side === 0 ? def.from[0] : def.to[0], def.to[1], (def.from[2] + def.to[2]) / 2);
    let above: Bone = owner;
    for (let row: number = 0; row < def.rows; row += 1) {
      const bone: Bone = new Bone();
      bone.name = panelBone(panel, side, row);
      if (row === 0) new Matrix4().makeTranslation(top).premultiply(inverse).decompose(bone.position, bone.quaternion, bone.scale);
      else bone.position.set(0, -fall, 0);
      above.add(bone);
      above = bone;
      bones.push(bone);
      inverses.push(new Matrix4().makeTranslation(-top.x, fall * row - top.y, -top.z));
    }
  }
  return { bones, inverses };
}

function hungBones(skeleton: Skeleton, cloth: RigCloth): HungBones {
  const bones: Bone[] = [];
  const inverses: Matrix4[] = [];
  const panels: HungPanel[] = [];
  cloth.panels.forEach((def: RigClothPanel, panel: number): void => {
    const from: number = skeleton.bones.findIndex((bone: Bone): boolean => bone.name === def.bone);
    const owner: Bone | undefined = skeleton.bones[from];
    const inverse: Matrix4 | undefined = skeleton.boneInverses[from];
    if (owner === undefined || inverse === undefined) return;
    const first: number = skeleton.bones.length + bones.length;
    const hung = panelBones(panel, def, owner, inverse);
    bones.push(...hung.bones);
    inverses.push(...hung.inverses);
    panels.push({ def, from, bones: Array.from({ length: CLOTH_PANEL.sides }, (_none: unknown, side: number): number[] => Array.from({ length: def.rows }, (_row: unknown, row: number): number => first + side * def.rows + row)) });
  });
  return { bones, inverses, panels };
}

function within({ from, to }: RigClothPanel, point: Vector3): boolean {
  return point.x >= from[0] && point.x <= to[0] && point.y >= from[1] && point.y < to[1] && point.z >= from[2] && point.z <= to[2];
}

function heldBy(joints: Attribute, weights: Attribute, vertex: number, joint: number): number {
  let held: number = 0;
  for (let slot: number = 0; slot < CLOTH_PANEL.slots; slot += 1) if (joints.getComponent(vertex, slot) === joint) held += weights.getComponent(vertex, slot);
  return held;
}

type Hold = readonly [joint: number, weight: number];

function holdsOf({ def, from, bones }: HungPanel, point: Vector3): readonly Hold[] {
  const at: number = (def.to[1] - point.y) / rowHeight(def) - 0.5;
  const upper: number = Math.floor(at);
  const across: number = (point.x - def.from[0]) / (def.to[0] - def.from[0]);
  const row = (order: number, share: number): Hold[] => (order < 0 ? [[from, share]] : bones.map((side: readonly number[], index: number): Hold => [side[Math.min(order, def.rows - 1)] ?? from, share * (index === 0 ? 1 - across : across)]));
  return [...row(upper, upper + 1 - at), ...row(upper + 1, at - upper)];
}

function heldAsBefore(joints: Attribute, weights: Attribute, vertex: number): readonly Hold[] {
  return Array.from({ length: CLOTH_PANEL.slots }, (_none: unknown, slot: number): Hold => [joints.getComponent(vertex, slot), weights.getComponent(vertex, slot)]);
}

function hungGeometry(mesh: SkinnedMesh, panels: readonly HungPanel[]): BufferGeometry | null {
  const full: BufferGeometry = mesh.geometry;
  if (!['position', 'skinIndex', 'skinWeight'].every((name: string): boolean => full.hasAttribute(name))) return null;
  const position: Attribute = full.getAttribute('position');
  const joints: Attribute = full.getAttribute('skinIndex');
  const weights: Attribute = full.getAttribute('skinWeight');
  const skinIndex: Uint16BufferAttribute = new Uint16BufferAttribute(position.count * CLOTH_PANEL.slots, CLOTH_PANEL.slots);
  const skinWeight: Float32BufferAttribute = new Float32BufferAttribute(position.count * CLOTH_PANEL.slots, CLOTH_PANEL.slots);
  const point: Vector3 = new Vector3();
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.bindMatrix);
    const panel: HungPanel | undefined = panels.find((one: HungPanel): boolean => within(one.def, point) && heldBy(joints, weights, vertex, one.from) >= CLOTH_PANEL.held);
    const holds: readonly Hold[] = panel === undefined ? heldAsBefore(joints, weights, vertex) : holdsOf(panel, point);
    holds.forEach(([joint, weight]: Hold, slot: number): void => {
      skinIndex.setComponent(vertex, slot, joint);
      skinWeight.setComponent(vertex, slot, weight);
    });
  }
  const hung: BufferGeometry = shareWearGeometry(full);
  hung.name = full.name;
  for (const group of full.groups) hung.addGroup(group.start, group.count, group.materialIndex);
  hung.setAttribute('skinIndex', skinIndex);
  hung.setAttribute('skinWeight', skinWeight);
  return hung;
}

export function hangPanels(body: Object3D, cloth: RigCloth): void {
  const meshes: readonly SkinnedMesh[] = skinnedMeshes(body);
  const skin: Skeleton | undefined = meshes[0]?.skeleton;
  if (skin === undefined) return;
  const hung: HungBones = hungBones(skin, cloth);
  const joints: number = skin.bones.length;
  for (const mesh of meshes) {
    const { bones, boneInverses } = mesh.skeleton;
    if (bones.length !== joints || bones.some((bone: Bone, index: number): boolean => bone !== skin.bones[index])) continue;
    const geometry: BufferGeometry | null = hungGeometry(mesh, hung.panels);
    if (geometry === null) continue;
    mesh.geometry = geometry;
    mesh.bind(new Skeleton([...bones, ...hung.bones], [...boneInverses, ...hung.inverses]), mesh.bindMatrix);
  }
}
