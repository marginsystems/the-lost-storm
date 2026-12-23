import { finishArmour } from './armour-finish.ts';
import type { BufferGeometry, Object3D } from 'three';
import { Box3, BufferAttribute, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { Content, GroundKeep, GroundLook, ItemBaseDef, RigDef } from '../../sim/content/types.ts';
import type { FramedPiece } from '../../sim/wear.ts';
import { drawnPiece, wearKey } from '../../sim/wear.ts';
import { isFittedSkin } from './bare-skin.ts';
import type { CharacterLibrary, LoadedAttachment, LoadedWearable } from './character-loader.ts';

export const GROUND_MODEL = {
  floorClearance: 0.02,
  matteFrom: 0.4,
  matteRoughness: 0.85,
  pouchRadius: 0.22,
  pouchSquash: 0.72,
  pouchNeckRadius: 0.07,
  pouchNeckHeight: 0.12,
  rollRadius: 0.13,
  rollSquash: 0.82,
  rollLength: 0.54,
  strapAt: [-0.15, 0.15],
  strapWidth: 0.045,
  strapSwell: 1.07,
  pouchColor: '#5f452d',
  rollColor: '#51402e',
  strapColor: '#271c13',
  segments: 14,
  shadowPerMetre: 1.5,
  shadowMin: 0.6,
} as const;

const DEGREES: number = Math.PI / 180;
const HALF_TURN: number = Math.PI / 2;

export interface GroundTemplate {
  readonly model: Object3D;
  readonly footprint: number;
  readonly waiting: boolean;
}

function rigScale(content: Content, hero: string): number {
  const rig: RigDef | undefined = content.rigs.get(hero);
  return rig === undefined ? 1 : rig.scale;
}

function heldScale(content: Content, hero: string, attachment: LoadedAttachment): number {
  const rig: RigDef | undefined = content.rigs.get(hero);
  if (rig === undefined) return 1;
  return rig.scale * (rig.sockets[attachment.def.socket]?.scale ?? 1);
}

function keptHalf(geometry: BufferGeometry, keep: GroundKeep): BufferGeometry {
  if (keep === 'all') return geometry;
  const position = geometry.getAttribute('position');
  geometry.computeBoundingBox();
  const bounds: Box3 = geometry.boundingBox ?? new Box3();
  const size: Vector3 = bounds.getSize(new Vector3());
  const middle: Vector3 = bounds.getCenter(new Vector3());
  const across: 'x' | 'z' = size.x >= size.z ? 'x' : 'z';
  const sideOf = (corner: number): number => (across === 'x' ? position.getX(corner) - middle.x : position.getZ(corner) - middle.z);
  const source: ArrayLike<number> | null = geometry.index === null ? null : geometry.index.array;
  const count: number = source === null ? position.count : source.length;
  const kept: number[] = [];
  for (let at: number = 0; at + 2 < count; at += 3) {
    const corners: number[] = [0, 1, 2].map((offset: number): number => (source === null ? at + offset : (source[at + offset] ?? 0)));
    const side: number = corners.reduce((sum: number, corner: number): number => sum + sideOf(corner), 0) / 3;
    if (side > 0) kept.push(...corners);
  }
  const half: BufferGeometry = geometry.clone();
  half.setIndex(new BufferAttribute(new Uint32Array(kept), 1));
  return half.toNonIndexed();
}

function matte(source: unknown, tint: string): MeshStandardMaterial | null {
  if (!(source instanceof MeshStandardMaterial)) return null;
  const material: MeshStandardMaterial = source.clone();
  material.color.multiply(new Color(tint));
  if (material.metalness < GROUND_MODEL.matteFrom) {
    material.roughness = Math.max(material.roughness, GROUND_MODEL.matteRoughness);
    material.metalness = 0;
    material.metalnessMap = null;
  }
  return material;
}

function wornModel(worn: LoadedWearable, keep: GroundKeep): Group {
  const group: Group = new Group();
  for (const piece of worn.pieces) {
    const material: MeshStandardMaterial | null = matte(piece.material, worn.def.tint);
    if (material === null || isFittedSkin(worn.def, material.name)) continue;
    piece.updateWorldMatrix(true, false);
    const placed: BufferGeometry = piece.geometry.clone().applyMatrix4(piece.matrixWorld);
    finishArmour(material, placed, worn);
    const mesh: Mesh = new Mesh(keptHalf(placed, keep), material);
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

function heldModel(attachment: LoadedAttachment): Group {
  const model: Object3D = attachment.template.clone(true);
  const flat: Group = new Group();
  flat.add(model);
  const size: Vector3 = new Box3().setFromObject(model).getSize(new Vector3());
  model.rotation.y = size.x < size.z ? HALF_TURN : 0;
  flat.rotation.x = HALF_TURN;
  return flat;
}

function rolled(radius: number, length: number, color: string): Mesh {
  const mesh: Mesh = new Mesh(new CylinderGeometry(radius, radius, length, GROUND_MODEL.segments), new MeshStandardMaterial({ color: new Color(color), roughness: GROUND_MODEL.matteRoughness }));
  mesh.rotation.z = HALF_TURN;
  mesh.scale.x = GROUND_MODEL.rollSquash;
  return mesh;
}

function genericModel(kind: 'pouch' | 'bundle'): Group {
  const group: Group = new Group();
  if (kind === 'pouch') {
    const leather: MeshStandardMaterial = new MeshStandardMaterial({ color: new Color(GROUND_MODEL.pouchColor), roughness: GROUND_MODEL.matteRoughness });
    const body: Mesh = new Mesh(new SphereGeometry(GROUND_MODEL.pouchRadius, GROUND_MODEL.segments, GROUND_MODEL.segments), leather);
    body.scale.y = GROUND_MODEL.pouchSquash;
    const neck: Mesh = new Mesh(new CylinderGeometry(GROUND_MODEL.pouchNeckRadius, GROUND_MODEL.pouchNeckRadius * 1.6, GROUND_MODEL.pouchNeckHeight, GROUND_MODEL.segments), leather);
    neck.position.y = GROUND_MODEL.pouchRadius * GROUND_MODEL.pouchSquash;
    group.add(body, neck);
  } else {
    const roll: Mesh = rolled(GROUND_MODEL.rollRadius, GROUND_MODEL.rollLength, GROUND_MODEL.rollColor);
    const straps: Mesh[] = GROUND_MODEL.strapAt.map((along: number): Mesh => {
      const strap: Mesh = rolled(GROUND_MODEL.rollRadius * GROUND_MODEL.strapSwell, GROUND_MODEL.strapWidth, GROUND_MODEL.strapColor);
      strap.position.x = along;
      return strap;
    });
    group.add(roll, ...straps);
  }
  group.traverse((object: Object3D): void => {
    if (object instanceof Mesh) object.castShadow = true;
  });
  return group;
}

function settled(inner: Object3D, look: GroundLook, scale: number, waiting: boolean): GroundTemplate {
  const posed: Group = new Group();
  posed.add(inner);
  posed.rotation.set(look.pitch * DEGREES, 0, look.roll * DEGREES);
  const flat: Group = new Group();
  flat.add(posed);
  flat.scale.y = look.flatten;
  const sized: Group = new Group();
  sized.add(flat);
  sized.scale.setScalar(scale * look.scale);
  sized.updateMatrixWorld(true);
  const bounds: Box3 = new Box3().setFromObject(sized);
  const centre: Vector3 = bounds.getCenter(new Vector3());
  const size: Vector3 = bounds.getSize(new Vector3());
  sized.position.set(-centre.x, GROUND_MODEL.floorClearance - bounds.min.y, -centre.z);
  const model: Group = new Group();
  model.add(sized);
  return { model, footprint: Math.max(GROUND_MODEL.shadowMin, Math.max(size.x, size.z) * GROUND_MODEL.shadowPerMetre * 0.5), waiting };
}

function heldPiece(library: CharacterLibrary, base: ItemBaseDef): LoadedAttachment | undefined {
  return base.visual === null ? undefined : library.attachments.get(base.visual);
}

function wornPiece(content: Content, library: CharacterLibrary, base: ItemBaseDef, hero: string): LoadedWearable | undefined {
  const drawn: FramedPiece | null = drawnPiece(content, base, hero);
  return drawn === null ? undefined : library.wearables.get(wearKey(drawn.frame, drawn.piece));
}

export function groundModelReady(content: Content, library: CharacterLibrary, base: ItemBaseDef, hero: string): boolean {
  switch (base.ground.model) {
    case 'held':
      return heldPiece(library, base) !== undefined;
    case 'worn':
      return wornPiece(content, library, base, hero) !== undefined;
    case 'pouch':
    case 'bundle':
      return true;
  }
  return false;
}

export function groundTemplate(content: Content, library: CharacterLibrary, base: ItemBaseDef, hero: string): GroundTemplate {
  const look: GroundLook = base.ground;
  switch (look.model) {
    case 'held': {
      const attachment: LoadedAttachment | undefined = heldPiece(library, base);
      if (attachment !== undefined) return settled(heldModel(attachment), look, heldScale(content, hero, attachment), false);
      break;
    }
    case 'worn': {
      const worn: LoadedWearable | undefined = wornPiece(content, library, base, hero);
      if (worn !== undefined) return settled(wornModel(worn, look.keep), look, rigScale(content, hero), false);
      break;
    }
    case 'pouch':
    case 'bundle':
      return settled(genericModel(look.model), look, 1, false);
  }
  return settled(genericModel(base.slot === 'charm' ? 'pouch' : 'bundle'), { ...look, pitch: 0, roll: 0, scale: 1, flatten: 1 }, 1, true);
}
