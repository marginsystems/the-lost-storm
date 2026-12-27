import type { IUniform } from 'three';
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CustomBlending, CylinderGeometry, DoubleSide, Mesh, OctahedronGeometry, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VfxBody } from '../../sim/content/vfx-types.ts';
import { sharedGeometry } from './ground-decal.ts';
import { stoneShape } from './shot-stone.ts';
import { SOLID_LIGHT, SOLID_LIGHT_DECLARE, SOLID_LIGHT_READ } from './solid-light.ts';

export type SolidBody = Exclude<VfxBody, 'comet' | 'ember'>;

export const SHOT_BODIES = {
  stoneSize: 0.28,
  stoneGrain: 1,
  grainSize: 34,
  grainFine: 2.7,
  grainBump: 0.45,
  grainShade: 0.45,
  grainSpeck: 0.6,
  boneLength: 0.56,
  boneGirth: 0.05,
  boneKnob: 0.09,
  boneKnobLean: 0.62,
  boneNeck: 0.78,
  boneNeckSpan: 0.3,
  needleLength: 0.95,
  needleGirth: 0.05,
  needlePoint: 0.62,
  quarrelLength: 0.84,
  quarrelGirth: 0.024,
  quarrelRows: 24,
  quarrelNock: 0.8,
  quarrelHead: { wide: 2.1, tall: 1.5, long: 5.4, forward: 2.6, dark: 0.2, pale: 0.8, ridge: 0.5 },
  quarrelSocket: { fore: 1.1, aft: 1.4, long: 3.2 },
  quarrelCord: { fore: 0.36, aft: -0.17, half: 0.03 },
  quarrelVane: { tall: 4.4, long: 0.3, tip: 0.17, tipTall: 0.8, bars: 34, bar: 0.45 },
  thornLength: 0.64,
  thornGirth: 0.08,
  thornCurve: 0.09,
  tailRows: 14,
  tailAhead: 2.4,
  tailHalf: 2.6,
  tipLength: 1.55,
  flarePower: 1.74,
  wakeWidth: 0.126,
  wakeStrength: 0.72,
  order: 8,
} as const;

const ALBEDO = {
  bone: new Color(0xbdb08e),
  boneDark: new Color(0x7a6846),
  steel: new Color(0xaeb6bf),
  steelDark: new Color(0x3b4148),
  wood: new Color(0x4e3622),
  woodDark: new Color(0x2c1e14),
  cord: new Color(0x8f7c5b),
  feather: new Color(0x9c907c),
  featherDark: new Color(0x40382f),
  thorn: new Color(0xb8a878),
  thornDark: new Color(0x4a3a22),
} as const;

export interface SolidLook {
  readonly gloss: number;
  readonly shine: number;
  readonly rim: number;
}

export const SOLID_LOOKS: Readonly<Record<SolidBody, SolidLook>> = {
  stone: { gloss: 10, shine: 0.07, rim: 0.5 },
  bone: { gloss: 18, shine: 0.22, rim: 0.3 },
  needle: { gloss: 46, shine: 0.95, rim: 0.5 },
  quarrel: { gloss: 40, shine: 0.3, rim: 0.2 },
  thorn: { gloss: 24, shine: 0.32, rim: 0.36 },
};

const GRAINS: Readonly<Partial<Record<SolidBody, number>>> = { stone: SHOT_BODIES.stoneGrain };

export interface TailLook {
  readonly head: number;
  readonly core: number;
  readonly body: number;
  readonly tail: number;
  readonly churn: number;
}

export const TAIL_LOOKS: Readonly<Record<VfxBody, TailLook>> = {
  stone: { head: 0.2, core: 0, body: 0, tail: 0.5, churn: 0.8 },
  bone: { head: 0.14, core: 0, body: 0, tail: 0.38, churn: 0.7 },
  needle: { head: 0.085, core: 0, body: 0, tail: 1, churn: 0.25 },
  quarrel: { head: 0.075, core: 0, body: 0, tail: 0.6, churn: 0.3 },
  thorn: { head: 0.1, core: 0, body: 0, tail: 0.5, churn: 0.5 },
  comet: { head: 0.17, core: 0.95, body: 0.8, tail: 0.7, churn: 0.6 },
  ember: { head: 0.2, core: 1, body: 0.9, tail: 0.95, churn: 0.95 },
};

const glsl = (value: number): string => value.toFixed(4);

export const SOLID_VERTEX: string = `
attribute vec3 albedo;
attribute float crevice;
varying vec3 vNormalW;
varying vec3 vToEye;
varying vec3 vAlbedo;
varying float vCrevice;
varying vec3 vSpot;
void main() {
  vSpot = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormalW = mat3(modelMatrix) * normal;
  vToEye = cameraPosition - world.xyz;
  vAlbedo = albedo;
  vCrevice = crevice;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const SOLID_FRAGMENT: string = `
uniform vec3 uTint;
uniform float uGloss;
uniform float uShine;
uniform float uRim;
uniform float uGrain;
${SOLID_LIGHT_DECLARE}varying vec3 vNormalW;
varying vec3 vToEye;
varying vec3 vAlbedo;
varying float vCrevice;
varying vec3 vSpot;
float grainHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grainNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float low = mix(mix(grainHash(i), grainHash(i + vec3(1.0, 0.0, 0.0)), u.x), mix(grainHash(i + vec3(0.0, 1.0, 0.0)), grainHash(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);
  float high = mix(mix(grainHash(i + vec3(0.0, 0.0, 1.0)), grainHash(i + vec3(1.0, 0.0, 1.0)), u.x), mix(grainHash(i + vec3(0.0, 1.0, 1.0)), grainHash(i + vec3(1.0)), u.x), u.y);
  return mix(low, high, u.z) - 0.5;
}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 albedo = vAlbedo;
  if (uGrain > 0.0) {
    vec3 at = vSpot * ${glsl(SHOT_BODIES.grainSize)};
    vec3 bump = vec3(grainNoise(at), grainNoise(at + vec3(7.3, 1.7, 4.1)), grainNoise(at + vec3(2.9, 9.2, 6.4)));
    n = normalize(n + bump * uGrain * ${glsl(SHOT_BODIES.grainBump)});
    albedo *= 1.0 + uGrain * (bump.x * ${glsl(SHOT_BODIES.grainShade)} + grainNoise(at * ${glsl(SHOT_BODIES.grainFine)}) * ${glsl(SHOT_BODIES.grainSpeck)});
  }
  vec3 v = normalize(vToEye);
  vec3 key = normalize(vec3(0.42, 0.82, 0.38));
  float lit = max(dot(n, key), 0.0);
  float sky = n.y * 0.5 + 0.5;
${SOLID_LIGHT_READ}  vec3 light = mix(groundLight, skyLight, sky) + keyLight * lit;
  float spark = pow(max(dot(n, normalize(key + v)), 0.0), uGloss) * uShine;
  float edge = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  vec3 tone = albedo * light * vCrevice + keyLight * spark * vCrevice + uTint * keyLight * edge * edge * edge * uRim;
  gl_FragColor = vec4(tone, 1.0);
}
`;

export const TAIL_VERTEX: string = `
attribute float along;
attribute float side;
uniform float uHead;
uniform float uLength;
varying float vBack;
varying float vAcross;
varying float vSide;
void main() {
  float back = along < 0.0 ? along * uHead * ${glsl(SHOT_BODIES.tailAhead)} : along * uLength;
  vec4 view = modelViewMatrix * vec4(0.0, 0.0, -back, 1.0);
  vec2 axis = (modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xy;
  float span = length(axis);
  vec2 across = span > 0.0001 ? vec2(-axis.y, axis.x) / span : vec2(1.0, 0.0);
  vAcross = side * uHead * ${glsl(SHOT_BODIES.tailHalf)};
  view.xy += across * vAcross;
  vBack = back;
  vSide = side;
  gl_Position = projectionMatrix * view;
}
`;

export const TAIL_FRAGMENT: string = `
uniform vec3 uColor;
uniform vec3 uHot;
uniform vec3 uCool;
uniform float uHead;
uniform float uLength;
uniform float uCore;
uniform float uBody;
uniform float uTail;
uniform float uChurn;
uniform float uShow;
uniform float uTime;
uniform float uSeed;
varying float vBack;
varying float vAcross;
varying float vSide;
float tailHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float tailNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tailHash(i), tailHash(i + vec2(1.0, 0.0)), u.x), mix(tailHash(i + vec2(0.0, 1.0)), tailHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float t = clamp(vBack / max(uLength, 0.001), 0.0, 1.0);
  float churn = tailNoise(vec2(vBack * 3.2 - uTime * 7.0 + uSeed, vAcross * 7.0 + uSeed * 1.7));
  float bend = (churn - 0.5) * uChurn * uHead * (0.2 + t * 1.6);
  float across = vAcross + bend;
  vec2 spot = vec2(vBack, across) / uHead;
  float longAxis = abs(spot.x) * (spot.x < 0.0 ? 1.0 / ${glsl(SHOT_BODIES.tipLength)} : 0.46);
  float cut = longAxis + abs(spot.y) * 1.6;
  float aa = clamp(fwidth(spot.y), 0.04, 0.36);
  float core = (1.0 - smoothstep(0.22, 0.62 + aa, cut)) * ${glsl(SHOT_BODIES.flarePower)};
  float body = exp(-cut * cut * 0.75);
  float wide = uHead * mix(0.8, 0.16, t);
  float streak = exp(-(across * across) / (wide * wide) * 1.6) * (1.0 - t) * (1.0 - t) * smoothstep(-uHead, uHead * 0.5, vBack);
  streak *= 1.0 - uChurn * 0.6 * (1.0 - churn);
  float edge = 1.0 - smoothstep(0.7, 1.0, abs(vSide));
  float plume = (1.0 - smoothstep(0.05, 0.88, t)) * smoothstep(-1.1, 0.5, spot.x);
  float split = (0.82 + 0.6 * churn) * (1.0 - t) * smoothstep(-1.3, 0.75, spot.x);
  float seam = (abs(spot.y) - split) / max(aa, ${glsl(SHOT_BODIES.wakeWidth)});
  float wake = exp(-seam * seam) * plume * (0.18 + churn * churn) * ${glsl(SHOT_BODIES.wakeStrength)};
  vec3 light = uHot * core * uCore + uColor * (body + wake) * uBody + mix(uColor, uCool, smoothstep(0.0, 0.7, t)) * streak * uTail;
  light *= uShow * edge;
  float cover = clamp(max(light.r, max(light.g, light.b)) * 0.62, 0.0, 0.9);
  gl_FragColor = vec4(light, cover);
}
`;

function paint(geometry: BufferGeometry, tone: (at: Vector3) => { readonly albedo: Color; readonly crevice: number }): BufferGeometry {
  const flat: BufferGeometry = geometry.index === null ? geometry : geometry.toNonIndexed();
  const position = flat.getAttribute('position');
  const albedo: Float32Array = new Float32Array(position.count * 3);
  const crevice: Float32Array = new Float32Array(position.count);
  const at: Vector3 = new Vector3();
  for (let index: number = 0; index < position.count; index += 1) {
    at.set(position.getX(index), position.getY(index), position.getZ(index));
    const baked = tone(at);
    baked.albedo.toArray(albedo, index * 3);
    crevice[index] = baked.crevice;
  }
  flat.setAttribute('albedo', new BufferAttribute(albedo, 3));
  flat.setAttribute('crevice', new BufferAttribute(crevice, 1));
  flat.deleteAttribute('uv');
  return flat;
}

function joined(parts: readonly BufferGeometry[]): BufferGeometry {
  return mergeGeometries([...parts]);
}

const CLAY: Color = new Color();

function blend(dark: Color, light: Color, share: number): Color {
  return CLAY.copy(dark).lerp(light, Math.min(1, Math.max(0, share)));
}

function bone(): BufferGeometry {
  const half: number = SHOT_BODIES.boneLength / 2;
  const shaft: BufferGeometry = new CylinderGeometry(SHOT_BODIES.boneGirth, SHOT_BODIES.boneGirth, SHOT_BODIES.boneLength, 8, 5).rotateX(Math.PI / 2);
  const parts: BufferGeometry[] = [shaft];
  for (const end of [-1, 1]) for (const lean of [-1, 1]) parts.push(new SphereGeometry(SHOT_BODIES.boneKnob, 9, 7).translate(lean * SHOT_BODIES.boneKnob * SHOT_BODIES.boneKnobLean, 0, end * half));
  return joined(parts.map((part: BufferGeometry): BufferGeometry => paint(part, (spot: Vector3) => {
    const neck: number = Math.abs(Math.abs(spot.z) - half * SHOT_BODIES.boneNeck) / (half * SHOT_BODIES.boneNeckSpan);
    return { albedo: blend(ALBEDO.boneDark, ALBEDO.bone, 0.35 + neck * 0.6), crevice: Math.min(1, 0.55 + neck * 0.45) };
  })));
}

function needle(): BufferGeometry {
  const length: number = SHOT_BODIES.needleLength;
  const ahead: number = length * SHOT_BODIES.needlePoint;
  const behind: number = length - ahead;
  const point: BufferGeometry = new ConeGeometry(SHOT_BODIES.needleGirth, ahead, 7, 3).rotateX(Math.PI / 2).translate(0, 0, (length - ahead) / 2);
  const butt: BufferGeometry = new ConeGeometry(SHOT_BODIES.needleGirth, behind, 7, 2).rotateX(Math.PI / 2).rotateY(Math.PI).translate(0, 0, (behind - length) / 2);
  return joined([point, butt].map((part: BufferGeometry): BufferGeometry => paint(part, (spot: Vector3) => {
    const forward: number = spot.z / length + 0.5;
    return { albedo: blend(ALBEDO.steelDark, ALBEDO.steel, 0.25 + forward), crevice: 0.6 + 0.4 * Math.min(1, forward * 1.4) };
  })));
}

function quarrelShaft(length: number, girth: number): BufferGeometry {
  const { fore, aft, half } = SHOT_BODIES.quarrelCord;
  const rod: BufferGeometry = new CylinderGeometry(girth, girth * SHOT_BODIES.quarrelNock, length, 7, SHOT_BODIES.quarrelRows).rotateX(Math.PI / 2);
  return paint(rod, (spot: Vector3) => {
    const along: number = spot.z / length;
    const bound: boolean = Math.abs(along - fore) < half || Math.abs(along - aft) < half;
    return { albedo: bound ? ALBEDO.cord : blend(ALBEDO.woodDark, ALBEDO.wood, along + 0.7), crevice: 0.7 + 0.3 * (along + 0.5) };
  });
}

function quarrelHead(length: number, girth: number): BufferGeometry[] {
  const { wide, tall, long, forward, dark, pale, ridge } = SHOT_BODIES.quarrelHead;
  const socket = SHOT_BODIES.quarrelSocket;
  const point: BufferGeometry = new OctahedronGeometry(1).scale(girth * wide, girth * tall, girth * long).translate(0, 0, length / 2 + girth * forward);
  const sleeve: BufferGeometry = new CylinderGeometry(girth * socket.fore, girth * socket.aft, girth * socket.long, 7, 1).rotateX(Math.PI / 2).translate(0, 0, length / 2 - (girth * socket.long) / 2);
  return [
    paint(point, (spot: Vector3) => ({ albedo: blend(ALBEDO.steelDark, ALBEDO.steel, spot.z > length / 2 + girth * (forward + ridge) ? pale : dark), crevice: 0.85 })),
    paint(sleeve, () => ({ albedo: ALBEDO.steelDark, crevice: 0.8 })),
  ];
}

function quarrelVane(length: number, girth: number, turn: number): BufferGeometry {
  const { tall, long, tip, tipTall, bars, bar } = SHOT_BODIES.quarrelVane;
  const back: number = -length / 2;
  const root: number = girth * SHOT_BODIES.quarrelNock;
  const high: number = girth * tall;
  const fin: BufferGeometry = new BufferGeometry();
  fin.setAttribute('position', new BufferAttribute(new Float32Array([0, root, back + length * long, 0, root, back, 0, high, back - girth, 0, root, back + length * long, 0, high, back - girth, 0, high * tipTall, back + length * tip]), 3));
  fin.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
  fin.computeVertexNormals();
  fin.rotateZ(turn);
  return paint(fin, (spot: Vector3) => {
    const out: number = Math.min(1, Math.hypot(spot.x, spot.y) / high);
    return { albedo: blend(ALBEDO.featherDark, ALBEDO.feather, out - bar * Math.max(0, Math.sin(spot.z * bars))), crevice: 0.6 + 0.4 * out };
  });
}

function quarrel(): BufferGeometry {
  const length: number = SHOT_BODIES.quarrelLength;
  const girth: number = SHOT_BODIES.quarrelGirth;
  const vanes: BufferGeometry[] = [0, 1, 2].map((vane: number): BufferGeometry => quarrelVane(length, girth, (vane / 3) * Math.PI * 2));
  return joined([quarrelShaft(length, girth), ...quarrelHead(length, girth), ...vanes]);
}

function thorn(): BufferGeometry {
  const length: number = SHOT_BODIES.thornLength;
  const spike: BufferGeometry = new ConeGeometry(SHOT_BODIES.thornGirth, length, 6, 6).rotateX(Math.PI / 2);
  const position = spike.getAttribute('position');
  for (let index: number = 0; index < position.count; index += 1) {
    const forward: number = position.getZ(index) / length + 0.5;
    position.setY(index, position.getY(index) + Math.sin(forward * Math.PI) * length * SHOT_BODIES.thornCurve);
  }
  spike.computeVertexNormals();
  return paint(spike, (spot: Vector3) => {
    const forward: number = spot.z / length + 0.5;
    return { albedo: blend(ALBEDO.thornDark, ALBEDO.thorn, forward * 1.3), crevice: 0.55 + 0.45 * forward };
  });
}

const SOLID_SHAPES: Readonly<Record<SolidBody, BufferGeometry>> = {
  stone: sharedGeometry(stoneShape(SHOT_BODIES.stoneSize)),
  bone: sharedGeometry(bone()),
  needle: sharedGeometry(needle()),
  quarrel: sharedGeometry(quarrel()),
  thorn: sharedGeometry(thorn()),
};

function ribbon(): BufferGeometry {
  const rows: number = SHOT_BODIES.tailRows;
  const along: number[] = [-1];
  for (let row: number = 0; row <= rows; row += 1) along.push((row / rows) ** 1.5);
  const count: number = along.length * 2;
  const alongs: Float32Array = new Float32Array(count);
  const sides: Float32Array = new Float32Array(count);
  const indices: number[] = [];
  for (const [row, at] of along.entries()) {
    alongs[row * 2] = at;
    alongs[row * 2 + 1] = at;
    sides[row * 2] = -1;
    sides[row * 2 + 1] = 1;
    if (row + 1 < along.length) indices.push(row * 2, row * 2 + 1, row * 2 + 2, row * 2 + 1, row * 2 + 3, row * 2 + 2);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('along', new BufferAttribute(alongs, 1));
  geometry.setAttribute('side', new BufferAttribute(sides, 1));
  geometry.setIndex(indices);
  return geometry;
}

const RIBBON: BufferGeometry = sharedGeometry(ribbon());

const HEAD = SHOT_BODIES.quarrelHead;

const NOSES: Readonly<Record<SolidBody, number>> = {
  stone: SHOT_BODIES.stoneSize,
  bone: SHOT_BODIES.boneLength / 2,
  needle: SHOT_BODIES.needleLength / 2,
  quarrel: SHOT_BODIES.quarrelLength / 2 + SHOT_BODIES.quarrelGirth * (HEAD.forward + HEAD.long),
  thorn: SHOT_BODIES.thornLength / 2,
};

export function noseOf(body: SolidBody): number {
  return NOSES[body];
}

export function isSolid(body: VfxBody): body is SolidBody {
  return body !== 'comet' && body !== 'ember';
}

export function solidShot(body: SolidBody, tint: Color): Mesh<BufferGeometry, ShaderMaterial> {
  const look: SolidLook = SOLID_LOOKS[body];
  return new Mesh(SOLID_SHAPES[body], new ShaderMaterial({ vertexShader: SOLID_VERTEX, fragmentShader: SOLID_FRAGMENT, side: DoubleSide, forceSinglePass: true, uniforms: { ...SOLID_LIGHT, uTint: { value: tint.clone() }, uGloss: { value: look.gloss }, uShine: { value: look.shine }, uRim: { value: look.rim }, uGrain: { value: GRAINS[body] ?? 0 } } }));
}

export interface TailTone {
  readonly color: Color;
  readonly hot: Color;
  readonly cool: Color;
}

export interface ShotTail {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  pose(length: number, show: number, time: number): void;
}

export function shotTail(look: TailLook, tone: TailTone, size: number): ShotTail {
  const length: IUniform<number> = { value: 0.01 };
  const show: IUniform<number> = { value: 0 };
  const clock: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: TAIL_VERTEX,
    fragmentShader: TAIL_FRAGMENT,
    uniforms: { uColor: { value: tone.color.clone() }, uHot: { value: tone.hot.clone() }, uCool: { value: tone.cool.clone() }, uHead: { value: look.head * size }, uLength: length, uCore: { value: look.core }, uBody: { value: look.body }, uTail: { value: look.tail }, uChurn: { value: look.churn }, uShow: show, uTime: clock, uSeed: { value: Math.random() * 40 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(RIBBON, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = SHOT_BODIES.order;
  return {
    mesh,
    pose(long: number, shown: number, time: number): void {
      length.value = Math.max(0.01, long);
      show.value = shown;
      clock.value = time;
    },
  };
}

export function shotBodyKeepers(color: Color): Mesh[] {
  return [solidShot('stone', color), shotTail(TAIL_LOOKS.comet, { color, hot: color, cool: color }, 1).mesh];
}
