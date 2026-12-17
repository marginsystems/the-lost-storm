import type { IUniform, Object3D } from 'three';
import { AdditiveBlending, Color, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { VfxFlare } from '../../sim/content/vfx-types.ts';
import type { AreaState, GroundLane, World } from '../../sim/world/types.ts';
import { renderBudget } from '../mobile/quality.ts';
import { flareLevel, walled } from './fire-burst.ts';
import { floorUp } from './terrain-lift.ts';

export const CURTAIN = {
  height: 2.1,
  overlap: 0.35,
  leans: [0, 0.17, -0.17],
  seeds: [0, 7.3, 13.9],
  fadeIn: 0.15,
  fadeOut: 0.5,
  strength: 0.85,
  sheetShare: 0.42,
  flareGain: 0.25,
  flareRise: 0.2,
  noiseScale: 1.7,
  stretch: 1.25,
  scroll: 1.9,
  sway: 0.9,
  bend: 0.45,
  base: 1.25,
  taper: 0.4,
  contrast: 1.8,
  tongue: 0.75,
  tongueDrift: 0.35,
  edge: 0.0,
  feather: 0.4,
  flicker: 0.55,
  hollow: 0.45,
  groundFeather: 0.05,
  topFrom: 0.86,
  core: 0xfff0b8,
  tip: 0xa8200c,
  renderOrder: 3,
  octaves: { desktop: 4, mobile: 2 },
} as const;

const VERTEX: string = `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT: string = `
uniform vec3 uColor;
uniform vec3 uCore;
uniform vec3 uTip;
uniform float uTime;
uniform float uLevel;
uniform float uFlare;
uniform float uSpan;
uniform float uOverlap;
uniform float uScale;
uniform float uStretch;
uniform float uScroll;
uniform float uSway;
uniform float uBend;
uniform float uBase;
uniform float uTaper;
uniform float uEdge;
uniform float uFeather;
uniform float uSeed;
uniform float uContrast;
uniform float uTongue;
uniform float uTongueDrift;
uniform float uFlicker;
uniform float uHollow;
uniform float uRise;
uniform float uGround;
uniform float uTop;
varying vec2 vUv;
varying vec3 vWorld;
float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);
  float b = mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    sum += amp * noise(p);
    norm += amp;
    p = p * 2.03 + vec3(1.7, 9.2, 4.1);
    amp *= 0.5;
  }
  return sum / norm;
}
void main() {
  float h = vUv.y;
  float along = vUv.x * (uSpan + 2.0 * uOverlap) - uOverlap;
  vec3 p = vec3(vWorld.x * uScale + uSeed, vWorld.z * uScale - uSeed, h * uStretch - uTime * uScroll);
  float bend = noise(p * 0.5 + vec3(0.0, 0.0, uTime * uBend));
  float n = fbm(p + vec3(bend * uSway, -bend * uSway, 0.0));
  float tall = noise(vec3(vWorld.x * uTongue + uSeed, vWorld.z * uTongue, uTime * uTongueDrift));
  float reach = mix(1.0 - uTaper, 1.0, tall) + uFlare * uRise;
  float shape = (reach - h) * uBase + (n - 0.5) * uContrast;
  float body = smoothstep(uEdge, uEdge + uFeather, shape);
  float inner = smoothstep(0.15, 1.1, shape);
  float flick = mix(1.0 - uFlicker, 1.0, fbm(p * 1.7 + vec3(3.1, 5.7, uTime * 0.7)));
  float ground = smoothstep(0.0, uGround, h);
  float top = 1.0 - smoothstep(uTop, 1.0, h);
  float ends = clamp((along + uOverlap) / (2.0 * uOverlap), 0.0, 1.0) * clamp((uSpan + uOverlap - along) / (2.0 * uOverlap), 0.0, 1.0);
  float heat = clamp(1.0 - inner - uFlare * 0.15, 0.0, 1.0);
  vec3 colour = mix(uCore, uColor, smoothstep(0.0, 0.45, heat));
  colour = mix(colour, uTip, smoothstep(0.45, 1.0, heat));
  float fill = mix(1.0 - uHollow, 1.0, smoothstep(0.2, 0.9, abs(n - 0.5) * 2.0 + h));
  gl_FragColor = vec4(colour, body * fill * flick * ground * top * ends * uLevel);
}
`;

export interface CurtainFrame {
  readonly x: number;
  readonly z: number;
  readonly midX: number;
  readonly midZ: number;
  readonly span: number;
  readonly length: number;
  readonly angle: number;
}

interface CurtainUniforms {
  readonly [name: string]: IUniform<Color | number>;
  readonly uColor: IUniform<Color>;
  readonly uCore: IUniform<Color>;
  readonly uTip: IUniform<Color>;
  readonly uTime: IUniform<number>;
  readonly uLevel: IUniform<number>;
  readonly uFlare: IUniform<number>;
  readonly uSpan: IUniform<number>;
  readonly uOverlap: IUniform<number>;
  readonly uScale: IUniform<number>;
  readonly uStretch: IUniform<number>;
  readonly uScroll: IUniform<number>;
  readonly uSway: IUniform<number>;
  readonly uBend: IUniform<number>;
  readonly uBase: IUniform<number>;
  readonly uTaper: IUniform<number>;
  readonly uEdge: IUniform<number>;
  readonly uFeather: IUniform<number>;
  readonly uSeed: IUniform<number>;
  readonly uContrast: IUniform<number>;
  readonly uTongue: IUniform<number>;
  readonly uTongueDrift: IUniform<number>;
  readonly uFlicker: IUniform<number>;
  readonly uHollow: IUniform<number>;
  readonly uRise: IUniform<number>;
  readonly uGround: IUniform<number>;
  readonly uTop: IUniform<number>;
}

interface Curtain {
  readonly areaId: number;
  readonly group: Group;
  readonly geometry: PlaneGeometry;
  readonly materials: readonly ShaderMaterial[];
  readonly uniforms: readonly CurtainUniforms[];
  readonly flares: readonly VfxFlare[];
  age: number;
  left: number;
}

export interface FireCurtains {
  update(dt: number, world: World): void;
  count(): number;
  clear(): void;
}

export function curtainFrame(lane: GroundLane): CurtainFrame | null {
  const size: number = Math.hypot(lane.toward.x, lane.toward.z);
  if (lane.reach <= 0 || size === 0) return null;
  const tx: number = lane.toward.x / size;
  const tz: number = lane.toward.z / size;
  return {
    x: lane.pos.x - tx * CURTAIN.overlap,
    z: lane.pos.z - tz * CURTAIN.overlap,
    midX: lane.pos.x + (tx * lane.reach) / 2,
    midZ: lane.pos.z + (tz * lane.reach) / 2,
    span: lane.reach,
    length: lane.reach + 2 * CURTAIN.overlap,
    angle: Math.atan2(-tz, tx),
  };
}

export function curtainOf(area: AreaState): CurtainFrame | null {
  return walled(area.skill) ? curtainFrame(area) : null;
}

function ease(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function curtainFade(age: number, left: number): number {
  if (age <= 0 || left <= 0) return 0;
  return ease(age / CURTAIN.fadeIn) * ease(left / CURTAIN.fadeOut);
}

export function curtainLevel(age: number, left: number, flare: number): number {
  return CURTAIN.strength * CURTAIN.sheetShare * curtainFade(age, left) * (1 + flare * CURTAIN.flareGain);
}

function curtainUniforms(color: Color, span: number, seed: number): CurtainUniforms {
  return {
    uColor: { value: color.clone() },
    uCore: { value: new Color(CURTAIN.core) },
    uTip: { value: new Color(CURTAIN.tip) },
    uTime: { value: 0 },
    uLevel: { value: 0 },
    uFlare: { value: 0 },
    uSpan: { value: span },
    uOverlap: { value: CURTAIN.overlap },
    uScale: { value: CURTAIN.noiseScale },
    uStretch: { value: CURTAIN.stretch },
    uScroll: { value: CURTAIN.scroll },
    uSway: { value: CURTAIN.sway },
    uBend: { value: CURTAIN.bend },
    uBase: { value: CURTAIN.base },
    uTaper: { value: CURTAIN.taper },
    uEdge: { value: CURTAIN.edge },
    uFeather: { value: CURTAIN.feather },
    uSeed: { value: seed },
    uContrast: { value: CURTAIN.contrast },
    uTongue: { value: CURTAIN.tongue },
    uTongueDrift: { value: CURTAIN.tongueDrift },
    uFlicker: { value: CURTAIN.flicker },
    uHollow: { value: CURTAIN.hollow },
    uRise: { value: CURTAIN.flareRise },
    uGround: { value: CURTAIN.groundFeather },
    uTop: { value: CURTAIN.topFrom },
  };
}

function curtainMaterial(uniforms: CurtainUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    defines: { OCTAVES: CURTAIN.octaves[renderBudget().name] },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
    fog: false,
  });
}

function sheetGeometry(length: number): PlaneGeometry {
  const geometry: PlaneGeometry = new PlaneGeometry(length, CURTAIN.height, 1, 1);
  geometry.translate(length / 2, CURTAIN.height / 2, 0);
  return geometry;
}

export function fireCurtainKeeper(color: Color): Mesh<PlaneGeometry, ShaderMaterial> {
  return new Mesh(sheetGeometry(1), curtainMaterial(curtainUniforms(color, 1, 0)));
}

function raise(parent: Object3D, area: AreaState, frame: CurtainFrame): Curtain {
  const geometry: PlaneGeometry = sheetGeometry(frame.length);
  const color: Color = new Color(area.skill.vfx.color);
  const group: Group = new Group();
  const materials: ShaderMaterial[] = [];
  const uniforms: CurtainUniforms[] = [];
  CURTAIN.leans.forEach((lean: number, index: number): void => {
    const own: CurtainUniforms = curtainUniforms(color, frame.span, CURTAIN.seeds[index] ?? 0);
    const material: ShaderMaterial = curtainMaterial(own);
    const sheet: Mesh = new Mesh(geometry, material);
    sheet.rotation.x = lean;
    sheet.renderOrder = CURTAIN.renderOrder;
    group.add(sheet);
    materials.push(material);
    uniforms.push(own);
  });
  group.position.set(frame.x, floorUp(frame.midX, 0, frame.midZ), frame.z);
  group.rotation.y = frame.angle;
  parent.add(group);
  return { areaId: area.id, group, geometry, materials, uniforms, flares: area.skill.vfx.burn?.flares ?? [], age: 0, left: area.timeLeft };
}

function lower(curtain: Curtain): void {
  curtain.group.removeFromParent();
  curtain.geometry.dispose();
  for (const material of curtain.materials) material.dispose();
}

export function createFireCurtains(parent: Object3D): FireCurtains {
  const curtains: Map<number, Curtain> = new Map<number, Curtain>();
  return {
    update(dt: number, world: World): void {
      const live: Set<number> = new Set<number>();
      for (const area of world.areas) {
        if (area.timeLeft <= 0) continue;
        const held: Curtain | undefined = curtains.get(area.id);
        if (held !== undefined) {
          held.left = area.timeLeft;
          live.add(area.id);
          continue;
        }
        const frame: CurtainFrame | null = curtainOf(area);
        if (frame === null) continue;
        curtains.set(area.id, raise(parent, area, frame));
        live.add(area.id);
      }
      for (const [id, curtain] of curtains) {
        curtain.age += dt;
        if (!live.has(id)) curtain.left = Math.min(curtain.left, CURTAIN.fadeOut) - dt;
        if (curtain.left <= 0) {
          lower(curtain);
          curtains.delete(id);
          continue;
        }
        const flare: number = flareLevel(curtain.flares, curtain.age);
        const level: number = curtainLevel(curtain.age, curtain.left, flare);
        for (const own of curtain.uniforms) {
          own.uTime.value = world.time;
          own.uFlare.value = flare;
          own.uLevel.value = level;
        }
      }
    },
    count(): number {
      return curtains.size;
    },
    clear(): void {
      for (const curtain of curtains.values()) lower(curtain);
      curtains.clear();
    },
  };
}
