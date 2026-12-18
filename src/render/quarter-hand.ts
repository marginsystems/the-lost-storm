import type { BufferGeometry, Color } from 'three';
import { CylinderGeometry, ExtrudeGeometry, Mesh, MeshStandardMaterial, OctahedronGeometry, Shape } from 'three';
import { patchZoneLightMaterial } from './zone-light-bake.ts';

const HAND = {
  outline: [[0, 0.48], [0.19, 0.02], [0.065, 0.08], [0.048, -0.67], [0.105, -0.88], [0, -1.1]],
  bevel: { depth: 0.055, bevelSegments: 2, bevelSize: 0.018, bevelThickness: 0.028 },
  pivot: -0.64,
  boss: 0.145,
  segments: 24,
  height: 0.15,
  spine: 0.045,
  ridge: 0.085,
  length: 0.69,
  centre: -0.23,
  brass: 0xc9883c,
  steel: 0x362c29,
  metalness: 0.62,
  roughness: 0.32,
  warmth: 0.06,
  edgeGlow: 1.25,
} as const;

function metalPart(geometry: BufferGeometry, metal: number, light: Color, intensity: number): Mesh {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ color: metal, emissive: light, emissiveIntensity: intensity, metalness: HAND.metalness, roughness: HAND.roughness });
  return new Mesh(geometry, patchZoneLightMaterial(material));
}

export function quarterHand(light: Color): Mesh {
  const profile: Shape = new Shape();
  profile.moveTo(...HAND.outline[0]);
  for (const [x, z] of HAND.outline.slice(1)) profile.lineTo(x, z);
  for (const [x, z] of HAND.outline.slice(1, -1).toReversed()) profile.lineTo(-x, z);
  profile.closePath();
  const blade: ExtrudeGeometry = new ExtrudeGeometry(profile, HAND.bevel);
  blade.translate(0, 0, -HAND.bevel.depth / 2);
  blade.rotateX(Math.PI / 2);
  const hand: Mesh = metalPart(blade, HAND.steel, light, HAND.warmth);
  const spine: Mesh = metalPart(new OctahedronGeometry(1), HAND.brass, light, HAND.edgeGlow);
  spine.scale.set(HAND.spine, HAND.ridge, HAND.length);
  spine.position.set(0, HAND.spine, HAND.centre);
  const pivot: Mesh = metalPart(new CylinderGeometry(HAND.boss, HAND.boss, HAND.height, HAND.segments), HAND.brass, light, HAND.warmth);
  pivot.position.z = HAND.pivot;
  hand.add(spine, pivot);
  return hand;
}
