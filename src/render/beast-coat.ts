import type { BufferGeometry, IUniform, Material, Matrix4, Object3D } from 'three';
import { BufferAttribute, Color, Matrix3, Mesh, SkinnedMesh, Vector3, Vector4 } from 'three';
import type { CoatKind, RigCoat } from '../../sim/content/coat-types.ts';
import { insideOut } from './closed-shells.ts';
import type { TurnGate } from './paced-work.ts';
import { shareWearGeometry } from './wearables.ts';

export const BEAST_COAT = {
  creaseDegrees: 75,
  weldPerMetre: 5000,
  weldSpan: 32768,
  corners: 3,
  axes: 3,
  restSize: 4,
  gain: 1.5,
  tintGain: 2.4,
  fade: [0.45, 1.1],
  fur: { back: 0.72, belly: 0.75, dark: 0.35, light: 1.65, lift: 0.02, rough: 0.82, tips: [0.69, 0.93, 1.1], sheen: 0.29 },
  shell: { dark: 0.5, light: 1.3, lift: 0.006, gloss: 0.29, dull: 0.62, steel: [0.02, 0.034, 0.046], copper: [0.4, 0.14, 0.061], metal: 0.49 },
  fungus: { lift: 0.012, rough: 0.6, stem: 0.5, spot: 0.8, gills: 26, glow: 0.4 },
  bone: { dark: 0.72, light: 1.22, lift: 0.004, clean: 0.62, dirty: 0.92, earth: [0.055, 0.032, 0.018], split: [0.006, 0.026], hole: [1.9, 3.1], halo: 0.1 },
  bare: { dark: 0.45, light: 1.3, lift: 0.006, rough: 0.55, tone: [0.42, 0.33, 0.33] },
  crown: { low: [0.16, 0.075, 0.04], high: [0.045, 0.022, 0.03], rise: 0.8 },
  eye: { black: 0.01, dim: 0.12, bright: 1.5, rough: 0.25, spot: 1.6, lid: 1.7, socket: 0.8 },
} as const;

export const COAT_ATTRIBUTE = 'coatRest';

const KIND: Readonly<Record<CoatKind, number>> = { fur: 0, shell: 1, fungus: 2, bone: 3 };
const PART = { body: 0, bare: 1, eye: 2 } as const;

interface Skin {
  readonly mesh: Mesh;
  readonly rest: Float32Array;
  readonly turn: Matrix3;
  readonly corners: Uint32Array;
  readonly welds: Uint32Array;
}

interface Turned {
  readonly welds: Uint8Array;
  readonly meshes: ReadonlySet<Mesh>;
}

interface Faces {
  readonly normals: Float32Array;
  readonly starts: Uint32Array;
  readonly touching: Uint32Array;
}

function weldKey(x: number, y: number, z: number): number {
  const { weldPerMetre, weldSpan } = BEAST_COAT;
  const half: number = weldSpan / 2;
  return ((Math.round(x * weldPerMetre) + half) * weldSpan + Math.round(y * weldPerMetre) + half) * weldSpan + Math.round(z * weldPerMetre) + half;
}

function restMatrix(mesh: Mesh): Matrix4 {
  const place: Matrix4 = mesh.matrixWorld.clone();
  if (!(mesh instanceof SkinnedMesh)) return place;
  const [bone] = mesh.skeleton.bones;
  const [inverse] = mesh.skeleton.boneInverses;
  if (bone === undefined || inverse === undefined) return place;
  return place.multiply(mesh.bindMatrixInverse).multiply(bone.matrixWorld).multiply(inverse).multiply(mesh.bindMatrix);
}

function skinAtRest(mesh: Mesh, scale: number, known: Map<number, number>): Skin {
  const position = mesh.geometry.getAttribute('position');
  const place: Matrix4 = restMatrix(mesh);
  const at: Vector3 = new Vector3();
  const rest: Float32Array = new Float32Array(position.count * BEAST_COAT.restSize);
  const welds: Uint32Array = new Uint32Array(position.count);
  for (let vertex: number = 0; vertex < position.count; vertex += 1) {
    at.fromBufferAttribute(position, vertex).applyMatrix4(place).multiplyScalar(scale).toArray(rest, vertex * BEAST_COAT.restSize);
    const key: number = weldKey(at.x, at.y, at.z);
    const weld: number = known.get(key) ?? known.size;
    known.set(key, weld);
    welds[vertex] = weld;
  }
  const index: BufferAttribute | null = mesh.geometry.getIndex();
  const corners: Uint32Array = new Uint32Array(index?.count ?? position.count);
  for (let corner: number = 0; corner < corners.length; corner += 1) corners[corner] = index?.getX(corner) ?? corner;
  return { mesh, rest, turn: new Matrix3().setFromMatrix4(place), corners, welds };
}

function facesOf(skins: readonly Skin[], welded: number): Faces {
  const total: number = skins.reduce((sum: number, { corners }: Skin): number => sum + corners.length, 0);
  const normals: Float32Array = new Float32Array(total);
  const starts: Uint32Array = new Uint32Array(welded + 1);
  const touching: Uint32Array = new Uint32Array(total);
  for (const { corners, welds } of skins) for (const vertex of corners) starts[(welds[vertex] ?? 0) + 1] = (starts[(welds[vertex] ?? 0) + 1] ?? 0) + 1;
  for (let weld: number = 0; weld < welded; weld += 1) starts[weld + 1] = (starts[weld + 1] ?? 0) + (starts[weld] ?? 0);
  const filled: Uint32Array = starts.slice();
  const [a, b, c]: readonly [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  let face: number = 0;
  for (const { corners, rest, welds } of skins) {
    for (let corner: number = 0; corner + 2 < corners.length; corner += BEAST_COAT.corners) {
      a.fromArray(rest, (corners[corner] ?? 0) * BEAST_COAT.restSize);
      b.fromArray(rest, (corners[corner + 1] ?? 0) * BEAST_COAT.restSize).sub(a);
      c.fromArray(rest, (corners[corner + 2] ?? 0) * BEAST_COAT.restSize).sub(a);
      b.cross(c).toArray(normals, face);
      for (let step: number = 0; step < BEAST_COAT.corners; step += 1) {
        const weld: number = welds[corners[corner + step] ?? 0] ?? 0;
        const slot: number = filled[weld] ?? 0;
        touching[slot] = face;
        filled[weld] = slot + 1;
      }
      face += BEAST_COAT.axes;
    }
  }
  return { normals, starts, touching };
}

function turnAround({ corners, welds }: Skin, normals: Float32Array, turned: Uint8Array, first: number): boolean {
  let any: boolean = false;
  for (let corner: number = 0; corner + 2 < corners.length; corner += BEAST_COAT.corners) {
    if (turned[welds[corners[corner] ?? 0] ?? 0] !== 1) continue;
    any = true;
    const second: number = corners[corner + 1] ?? 0;
    corners[corner + 1] = corners[corner + 2] ?? 0;
    corners[corner + 2] = second;
    for (let axis: number = first + corner; axis < first + corner + BEAST_COAT.axes; axis += 1) normals[axis] = -(normals[axis] ?? 0);
  }
  return any;
}

function turnOutward(skins: readonly Skin[], { normals }: Faces, welded: number): Turned {
  const welds: Uint8Array = insideOut(skins, normals, welded);
  const meshes: Set<Mesh> = new Set<Mesh>();
  let first: number = 0;
  for (const skin of skins) {
    if (turnAround(skin, normals, welds, first)) meshes.add(skin.mesh);
    first += skin.corners.length - (skin.corners.length % BEAST_COAT.corners);
  }
  return { welds, meshes };
}

function smooth({ mesh, rest, turn, corners, welds }: Skin, { normals, starts, touching }: Faces, turned: Turned): void {
  const source = mesh.geometry.getAttribute('normal');
  const smoothed: Float32Array = new Float32Array(source.count * BEAST_COAT.axes);
  const upright: Matrix3 = turn.clone().invert().transpose();
  const back: Matrix3 = turn.clone().transpose();
  const crease: number = Math.cos((BEAST_COAT.creaseDegrees * Math.PI) / 180);
  const [flat, sum, face]: readonly [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  for (let vertex: number = 0; vertex < source.count; vertex += 1) {
    const weld: number = welds[vertex] ?? 0;
    flat.fromBufferAttribute(source, vertex).applyMatrix3(upright).normalize();
    if (turned.welds[weld] === 1) flat.negate();
    sum.set(0, 0, 0);
    for (let slot: number = starts[weld] ?? 0; slot < (starts[weld + 1] ?? 0); slot += 1) {
      face.fromArray(normals, touching[slot] ?? 0);
      if (face.dot(flat) > crease * face.length()) sum.add(face);
    }
    if (sum.lengthSq() === 0) sum.copy(flat);
    sum.normalize();
    rest[vertex * BEAST_COAT.restSize + BEAST_COAT.axes] = sum.y;
    sum.applyMatrix3(back).normalize().toArray(smoothed, vertex * BEAST_COAT.axes);
  }
  const own: BufferGeometry = shareWearGeometry(mesh.geometry);
  own.setAttribute('normal', new BufferAttribute(smoothed, BEAST_COAT.axes));
  own.setAttribute(COAT_ATTRIBUTE, new BufferAttribute(rest, BEAST_COAT.restSize));
  if (turned.meshes.has(mesh)) own.setIndex(new BufferAttribute(corners, 1));
  mesh.geometry = own;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

export async function coatBody(root: Object3D, scale: number, gate: Pick<TurnGate, 'turn'>): Promise<void> {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((object: Object3D): void => {
    if (isMesh(object)) meshes.push(object);
  });
  const known: Map<number, number> = new Map<number, number>();
  const skins: readonly Skin[] = meshes.map((mesh: Mesh): Skin => skinAtRest(mesh, scale, known));
  await gate.turn();
  const faces: Faces = facesOf(skins, known.size);
  const turned: Turned = turnOutward(skins, faces, known.size);
  await gate.turn();
  for (const skin of skins) smooth(skin, faces, turned);
  await gate.turn();
}

export interface CoatUniforms {
  readonly uCoat: IUniform<Vector4>;
  readonly uCoatEye: IUniform<Vector4>;
  readonly uCoatPale: IUniform<Color>;
  readonly uCoatGlow: IUniform<Color>;
  readonly uCoatRim: IUniform<number>;
}

function partOf(coat: RigCoat, name: string): number {
  if (coat.eyes.part === name) return PART.eye;
  return coat.bare.includes(name) ? PART.bare : PART.body;
}

export function coatUniforms(coat: RigCoat, part: Pick<Material, 'name'>, tint: string): CoatUniforms {
  const [x, y, z] = coat.eyes.at ?? [0, 0, 0];
  return {
    uCoat: { value: new Vector4(KIND[coat.kind], partOf(coat, part.name), coat.depth, coat.marks) },
    uCoatEye: { value: new Vector4(x, y, z, coat.eyes.size) },
    uCoatPale: { value: new Color(coat.pale).multiply(new Color(tint)).multiplyScalar(BEAST_COAT.tintGain) },
    uCoatGlow: { value: new Color(coat.eyes.color) },
    uCoatRim: { value: coat.rim },
  };
}

export function dulled(color: Color, dull: number): Color {
  const grey: number = 0.3 * color.r + 0.59 * color.g + 0.11 * color.b;
  return color.lerp(new Color(grey, grey, grey), dull);
}

function glsl(value: number): string {
  return value.toFixed(3);
}

function vec3(values: readonly number[]): string {
  return `vec3(${values.map(glsl).join(', ')})`;
}

const { fur, shell, fungus, bone, bare, crown, eye, fade } = BEAST_COAT;

export const COAT_VERTEX_DECLARE: string = `attribute vec4 ${COAT_ATTRIBUTE};\nvarying float vCoatUp;`;
export const COAT_VERTEX: string = `vDread = ${COAT_ATTRIBUTE}.xyz;\nvCoatUp = ${COAT_ATTRIBUTE}.w;`;

export const COAT_DECLARE: string = [
  'uniform vec4 uCoat;',
  'uniform vec4 uCoatEye;',
  'uniform vec3 uCoatPale;',
  'uniform vec3 uCoatGlow;',
  'uniform float uCoatRim;',
  'varying float vCoatUp;',
  `float coatNoise(vec3 at) { return mix(0.5, woundNoise(at), 1.0 - smoothstep(${glsl(fade[0])}, ${glsl(fade[1])}, length(fwidth(at)))); }`,
  'float coatRelief(vec3 p) {',
  '  if (uCoat.y == 1.0) return 0.7 * coatNoise(p * vec3(40.0, 40.0, 150.0)) + 0.3 * coatNoise(p * 18.0);',
  '  if (uCoat.x < 0.5) {',
  '    float bend = woundNoise(p * vec3(8.0, 8.0, 6.0));',
  '    return 0.62 * coatNoise(vec3(p.x * 64.0 + bend * 5.0, p.y * 54.0 + p.z * 24.0 + bend * 4.0, p.z * 17.0)) + 0.38 * coatNoise(vec3(p.x * 26.0, p.y * 26.0 + bend * 3.0, p.z * 9.0));',
  '  }',
  '  if (uCoat.x < 1.5) return 0.55 * coatNoise(p * 46.0) + 0.45 * coatNoise(p * 17.0);',
  '  if (uCoat.x > 2.5) return 0.6 * coatNoise(p * 38.0) + 0.4 * coatNoise(p * 95.0);',
  '  float coatOut = length(p.xz);',
  '  return 0.6 * coatNoise(vec3(p.xz / (coatOut + 0.001) * 7.0, p.y * 9.0 + coatOut * 6.0)) + 0.4 * coatNoise(p * 34.0);',
  '}',
].join('\n');

const FUR: string = [
  `    float coatStrand = 1.0 + (mix(${glsl(fur.dark)}, ${glsl(fur.light)}, coatH) - 1.0) * uCoat.z;`,
  `    coatSkin = mix(uCoatPale * ${glsl(fur.belly)}, coatSkin * ${glsl(fur.back)}, smoothstep(0.05, 0.55, coatBack + (coatH - 0.5) * 0.5)) * coatStrand;`,
  '    float coatTips = smoothstep(0.34, 0.72, coatH) * coatBack;',
  `    coatSkin *= mix(vec3(1.0), ${vec3(fur.tips)}, coatBack);`,
  `    coatLift = ${glsl(fur.lift)} * uCoat.z;`,
  `    roughnessFactor = ${glsl(fur.rough)} - ${glsl(fur.sheen)} * coatTips;`,
].join('\n');

const SHELL: string = [
  '    float coatWide = woundNoise(vec3(abs(p.x) * 11.0, p.y * 5.0 + uWoundCore.w, p.z * 15.0 - abs(p.x) * 9.0));',
  '    float coatMark = smoothstep(0.5, 0.68, coatWide + (coatH - 0.5) * 0.25) * smoothstep(0.1, 0.5, vCoatUp) * uCoat.w;',
  `    coatSkin = mix(coatSkin * mix(${glsl(shell.dark)}, ${glsl(shell.light)}, coatH), uCoatPale * mix(0.5, 1.0, coatH), coatMark);`,
  '    float coatPlate = smoothstep(0.25, 0.6, coatWide) * coatBack;',
  '    float coatWear = smoothstep(0.58, 0.76, coatH) * (1.0 - coatMark);',
  `    coatSkin = mix(coatSkin, mix(${vec3(shell.steel)}, ${vec3(shell.copper)}, coatWear), coatPlate * 0.57);`,
  `    metalnessFactor = max(metalnessFactor, coatPlate * ${glsl(shell.metal)});`,
  `    coatLift = ${glsl(shell.lift)};`,
  `    roughnessFactor = mix(${glsl(shell.dull)}, ${glsl(shell.gloss)}, coatPlate);`,
].join('\n');

const FUNGUS: string = [
  '    float coatCap = smoothstep(uCoatRim - 0.05, uCoatRim + 0.05, p.y);',
  '    float coatUnder = (1.0 - smoothstep(uCoatRim + 0.07, uCoatRim + 0.14, p.y)) * mix(smoothstep(uCoatRim - 0.22, uCoatRim - 0.05, p.y), 1.0 - smoothstep(-0.35, 0.1, vCoatUp), coatCap);',
  '    float coatSpot = smoothstep(0.62, 0.8, woundNoise(p * 15.0 + uWoundCore.w) + (coatH - 0.5) * 0.2) * uCoat.w;',
  `    vec3 coatTop = mix(${vec3(crown.low)}, ${vec3(crown.high)}, smoothstep(uCoatRim, uCoatRim + ${glsl(crown.rise)}, p.y));`,
  `    coatSkin = mix(uCoatPale * ${glsl(fungus.stem)} * mix(0.5, 1.2, coatH), mix(coatTop, uCoatPale * ${glsl(fungus.spot)}, coatSpot) * mix(0.55, 1.35, coatH), coatCap);`,
  `    totalEmissiveRadiance += uCoatGlow * (coatUnder * (0.35 + 0.65 * abs(sin(atan(p.x, p.z) * ${glsl(fungus.gills)}))) * ${glsl(fungus.glow)} * uInnerLevel);`,
  `    coatLift = ${glsl(fungus.lift)};`,
  `    roughnessFactor = ${glsl(fungus.rough)};`,
].join('\n');

const BONE: string = [
  '    vec3 coatOld = p + vec3(uWoundCore.w);',
  '    float coatSoil = min(1.0, (smoothstep(0.42, 0.72, woundNoise(coatOld * 7.0) + (coatH - 0.5) * 0.35) * 0.75 + (1.0 - smoothstep(-0.7, 0.35, vCoatUp)) * 0.45) * uCoat.z);',
  '    float coatVein = abs(woundNoise(coatOld * 15.0) + (coatH - 0.5) * 0.12 - 0.5);',
  `    float coatThin = ${glsl(bone.split[1])} + fwidth(coatVein);`,
  `    float coatSplit = (1.0 - smoothstep(${glsl(bone.split[0])}, coatThin, coatVein)) * ${glsl(bone.split[1])} / coatThin * smoothstep(0.42, 0.6, woundNoise(coatOld * 5.0 + 9.0)) * uCoat.w;`,
  '    float coatPit = smoothstep(0.7, 0.84, coatNoise(p * 120.0)) * 0.45;',
  `    coatSkin = mix(uCoatPale * mix(${glsl(bone.dark)}, ${glsl(bone.light)}, coatH), ${vec3(bone.earth)} * mix(0.7, 1.5, coatH), coatSoil) * (1.0 - 0.8 * coatSplit) * (1.0 - coatPit);`,
  '    float coatDeep = length(vec3(abs(p.x), p.yz) - uCoatEye.xyz);',
  `    coatSkin *= 1.0 - 0.95 * (1.0 - smoothstep(uCoatEye.w * ${glsl(bone.hole[0])}, uCoatEye.w * ${glsl(bone.hole[1])}, coatDeep));`,
  `    totalEmissiveRadiance += uCoatGlow * ((1.0 - smoothstep(uCoatEye.w, uCoatEye.w * ${glsl(bone.hole[1])}, coatDeep)) * ${glsl(bone.halo)} * uInnerLevel);`,
  `    coatLift = ${glsl(bone.lift)};`,
  `    roughnessFactor = mix(${glsl(bone.clean)}, ${glsl(bone.dirty)}, max(coatSoil, coatSplit));`,
].join('\n');

export const COAT_SHADE: string = [
  '  {',
  '  vec3 p = vDread;',
  '  float coatH = coatRelief(p);',
  '  float coatLift = 0.0;',
  '  float coatBack = smoothstep(-0.25, 0.85, vCoatUp);',
  `  vec3 coatSkin = diffuseColor.rgb * ${glsl(BEAST_COAT.gain)};`,
  '  if (uCoat.y > 1.5) {',
  '    float coatFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
  `    coatSkin = vec3(${glsl(eye.black)});`,
  `    totalEmissiveRadiance += uCoatGlow * (mix(${glsl(eye.dim)}, ${glsl(eye.bright)}, coatFacing * coatFacing * coatFacing) * mix(0.45, 1.2, coatH) * uInnerLevel);`,
  `    roughnessFactor = ${glsl(eye.rough)};`,
  '  } else if (uCoat.y > 0.5) {',
  `    coatSkin *= ${vec3(bare.tone)} * mix(${glsl(bare.dark)}, ${glsl(bare.light)}, coatH);`,
  `    coatLift = ${glsl(bare.lift)};`,
  `    roughnessFactor = ${glsl(bare.rough)};`,
  '  } else if (uCoat.x < 0.5) {',
  FUR,
  '  } else if (uCoat.x < 1.5) {',
  SHELL,
  '  } else if (uCoat.x < 2.5) {',
  FUNGUS,
  '  } else {',
  BONE,
  '  }',
  '  if (uCoatEye.w > 0.0) {',
  '    float coatGap = length(vec3(abs(p.x), p.yz) - uCoatEye.xyz);',
  `    coatSkin *= 1.0 - ${glsl(eye.socket)} * (1.0 - smoothstep(uCoatEye.w, uCoatEye.w * ${glsl(eye.lid)}, coatGap));`,
  `    totalEmissiveRadiance += uCoatGlow * ((1.0 - smoothstep(uCoatEye.w * 0.8, uCoatEye.w, coatGap)) * ${glsl(eye.spot)} * uInnerLevel);`,
  '  }',
  '  vec3 coatAcross = dFdx(-vViewPosition);',
  '  vec3 coatDown = dFdy(-vViewPosition);',
  '  vec3 coatR1 = cross(coatDown, normal);',
  '  vec3 coatR2 = cross(normal, coatAcross);',
  '  float coatSide = dot(coatAcross, coatR1);',
  '  vec3 coatSlope = sign(coatSide) * (dFdx(coatH) * coatR1 + dFdy(coatH) * coatR2);',
  '  normal = normalize(max(abs(coatSide), 0.000000001) * normal - coatLift * coatSlope);',
  '  diffuseColor.rgb = coatSkin;',
  '  }',
].join('\n');
