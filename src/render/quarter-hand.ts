import type { BufferGeometry } from 'three';
import { Color, ExtrudeGeometry, Mesh, MeshStandardMaterial, OctahedronGeometry, Path, Shape } from 'three';
import { patchZoneLightMaterial } from './zone-light-bake.ts';

export const HAND_JEWEL: number = 0.206;

const HAND = {
  outline: [[0, 0.61], [0.067, 0.30], [0.154, 0.105], [0.07, 0.147], [0.046, 0.03], [0.034, -0.49], [0.13, -0.70], [0.116, -0.79], [0, -1.02]],
  eye: [[0, -0.56], [-0.08, -0.715], [0, -0.905], [0.08, -0.715]],
  bevel: { depth: 0.032, bevelSegments: 2, bevelSize: 0.009, bevelThickness: 0.014 },
  spine: 0.027,
  ridge: 0.057,
  length: 0.535,
  centre: 0.018,
  jewel: [0.051, 0.083, 0.104],
  brass: 0xe6a653,
  gilt: 0xffdb8e,
  pearl: 0xfff5dd,
  metalness: 0.68,
  roughness: 0.26,
  warmth: 0.49,
  edgeGlow: 1.72,
  glint: 3.1,
  gleam: 0.69,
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
  const eye = new Path();
  eye.moveTo(...HAND.eye[0]);
  for (const [x, z] of HAND.eye.slice(1)) eye.lineTo(x, z);
  eye.closePath();
  profile.holes.push(eye);
  const blade: ExtrudeGeometry = new ExtrudeGeometry(profile, HAND.bevel);
  blade.translate(0, 0, -HAND.bevel.depth / 2);
  blade.rotateX(Math.PI / 2);
  const hand: Mesh = metalPart(blade, HAND.brass, light, HAND.warmth);
  const spine: Mesh = metalPart(new OctahedronGeometry(1), HAND.gilt, light, HAND.edgeGlow);
  spine.scale.set(HAND.spine, HAND.ridge, HAND.length);
  spine.position.z = HAND.centre;
  const gleam = light.clone().lerp(new Color(HAND.pearl), HAND.gleam);
  const jewel: Mesh = metalPart(new OctahedronGeometry(1), HAND.pearl, gleam, HAND.glint);
  jewel.scale.set(...HAND.jewel);
  jewel.position.z = HAND_JEWEL;
  hand.add(spine, jewel);
  return hand;
}
