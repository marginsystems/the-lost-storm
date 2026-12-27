import type { SkinnedMesh } from 'three';
import { BufferAttribute, MeshStandardMaterial } from 'three';
import type { Dresser } from './character-loader.ts';
import { shareWearGeometry } from './wearables.ts';

const PLAIN_PANELS: ReadonlySet<string> = new Set([
  'Peasant_Arms', 'Ranger_Arms', 'Traveller_Arms', 'Ranger_Belt_1', 'Ranger_Belt_2', 'Ranger_Pauldron',
  'Mage_Plate_Under', 'Mage_Plate_Skirt', 'Mage_Plate_Royal_Skirt', 'Mage_Citadel_Inlay', 'Mage_Citadel_Belt',
  'Mage_Grinder_Cuffs', 'Mage_Gyre_Buckle', 'Mage_Millrun_Spurs',
]);

const PLAIN_FAMILIES: readonly string[] = ['Mage_Uniform_', 'Mage_Shoe_'];

const PLAIN_PANEL = { marked: 255 } as const;

export function plainPanel(name: string): boolean {
  return PLAIN_PANELS.has(name) || name.endsWith('_Trim') || PLAIN_FAMILIES.some((family: string): boolean => name.startsWith(family));
}

export function dressPiece(mesh: SkinnedMesh, dresser: Dresser, surfaces: Readonly<Record<string, string>>, panel?: string): SkinnedMesh {
  const worn: unknown = mesh.material;
  if (!(worn instanceof MeshStandardMaterial)) return mesh;
  const replace: boolean = worn.userData['fieldCloth'] !== true && surfaces[worn.name] !== undefined;
  if (!replace && panel === undefined) return mesh;
  const dressed: SkinnedMesh = mesh.clone();
  mesh.updateWorldMatrix(true, false);
  mesh.matrixWorld.decompose(dressed.position, dressed.quaternion, dressed.scale);
  if (replace) dressed.material = dresser(surfaces, worn);
  if (panel !== undefined) {
    dressed.name = panel;
    const mask: Uint8Array = new Uint8Array(mesh.geometry.getAttribute('position').count);
    if (plainPanel(panel)) mask.fill(PLAIN_PANEL.marked);
    dressed.geometry = shareWearGeometry(mesh.geometry).setAttribute('plainPanel', new BufferAttribute(mask, 1, true));
  }
  return dressed;
}
