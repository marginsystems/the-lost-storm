import type { Color, IUniform, Scene, Vector3 } from 'three';
import { Box3, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial, Sphere, UniformsLib, UniformsUtils, Vector2 } from 'three';
import type { FlameLight, PropDef } from '../../sim/content/types.ts';
import type { BurstOptions } from './particles.ts';
import { windAt } from './rain.ts';
import { liftHere } from './terrain-lift.ts';

export const TORCH_FLAMES = {
  cullMargin: 3,
  flameOrder: 6,
  bedOrder: 2,
  hearthBaseIntensity: 50,
  hearthIntensityMin: 0.55,
  hearthIntensityMax: 1.25,
  hearthScaleFactor: 0.72,
  hearthCoalFactor: 0.49,
  hearthBedHeightFactor: 0.21,
  brazierScaleFactor: 0.94,
  brazierCoalFactor: 0.35,
  brazierBedDrop: -0.02,
  torchScaleFactor: 0.58,
  lanternBaseIntensity: 28,
  lanternScaleFactor: 0.36,
  lanternScaleMin: 0.28,
  lanternScaleMax: 0.65,
  windLean: 0.13,
  windBoostDivisor: 4.5,
  viewPullBase: 0.16,
  viewPullStep: 0.035,
  hearthSparkRate: 7.5,
  brazierSparkRate: 2.6,
  maxSparksPerFrame: 6,
  sparkLiftOffset: 0.16,
  sparkWindScale: 0.24,
  hearthTongues: [
    { radius: 0, angle: 0, y: 0, width: 1.06, height: 1.28, speed: 3.5, strength: 1.05, lean: 1 },
    { radius: 0.17, angle: 0.9, y: 0.01, width: 0.74, height: 0.96, speed: 4.1, strength: 0.96, lean: 0.95 },
    { radius: 0.17, angle: 3.9, y: 0.01, width: 0.72, height: 0.92, speed: 4.5, strength: 0.94, lean: 0.92 },
    { radius: 0.06, angle: 2.4, y: 0, width: 0.66, height: 0.78, speed: 3.9, strength: 1.12, lean: 0.84 },
  ],
  brazierTongues: [
    { radius: 0, angle: 0, y: 0, width: 0.76, height: 0.98, speed: 4.2, strength: 1.08, lean: 0.96 },
    { radius: 0.09, angle: 1.3, y: 0.01, width: 0.54, height: 0.74, speed: 4.9, strength: 0.95, lean: 0.92 },
    { radius: 0.09, angle: 4.4, y: 0, width: 0.52, height: 0.7, speed: 5.2, strength: 0.92, lean: 0.9 },
  ],
  lanternTongues: [
    { radius: 0, angle: 0, y: -0.05, width: 0.34, height: 0.5, speed: 3.2, strength: 1.0, lean: 0.2 },
  ],
} as const;

export type FlameKind = 'hearth' | 'brazier' | 'lantern';

export interface FlameProfile {
  readonly kind: FlameKind;
  readonly scale: number;
  readonly coal: number;
  readonly bedDrop: number;
}

export interface FlameSite {
  readonly point: Vector3;
  readonly color: Color;
  readonly kind: FlameKind;
  readonly scale: number;
  readonly coal: number;
  readonly bedDrop: number;
  readonly shown?: () => number;
}

interface TongueSpec {
  readonly radius: number;
  readonly angle: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly speed: number;
  readonly strength: number;
  readonly lean: number;
}

const EMBER_SPRAY: Partial<BurstOptions> = { speed: { min: 0.25, max: 0.95 }, lift: { min: 1.2, max: 3.0 }, life: { min: 0.6, max: 1.55 }, size: { min: 0.14, max: 0.32 }, gravity: -0.45, drag: 0.7, spread: 1.5, jitter: 0.24 };

const QUAD_INDEX: readonly number[] = [0, 1, 2, 2, 1, 3];
const FLAME_QUAD: Float32Array = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]);
const BED_QUAD: Float32Array = new Float32Array([-1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, -1]);

const NOISE_GLSL: string = `
float fireHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float fireNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fireHash(i), fireHash(i + vec2(1.0, 0.0)), u.x),
    mix(fireHash(i + vec2(0.0, 1.0)), fireHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fireFbm(vec2 p) {
  return fireNoise(p) * 0.54 + fireNoise(p * 2.13 + vec2(5.2, 1.3)) * 0.30 + fireNoise(p * 4.37 + vec2(1.7, 9.2)) * 0.16;
}
`;

export const FLAME_VERTEX: string = `
#include <fog_pars_vertex>
attribute vec3 aOrigin;
attribute vec4 aShape;
attribute vec4 aMotion;
attribute vec3 aColor;
attribute float aVis;
uniform float uTime;
uniform vec2 uWind;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vMotion;
varying float vVis;
void main() {
  float h = position.y;
  float phase = aMotion.x;
  float pulse = 0.90 + 0.10 * sin(uTime * 10.5 + phase * 6.2831853) + 0.045 * sin(uTime * 23.0 + phase * 13.0);
  float width = aShape.x * (0.95 + 0.05 * pulse);
  float height = aShape.y * pulse;
  float curl = sin(uTime * 5.8 + phase * 6.2831853 + h * 3.4) * 0.07 * aShape.w;
  vec2 drift = uWind * (${TORCH_FLAMES.windLean.toFixed(3)} * aShape.w * height) + vec2(curl, -curl * 0.65);
  vec3 worldBase = aOrigin + vec3(drift.x * h * h, 0.0, drift.y * h * h);
  vec4 mvPosition = modelViewMatrix * vec4(worldBase, 1.0);
  mvPosition.x += position.x * width * 0.5;
  mvPosition.y += h * height;
  mvPosition.z += aShape.z;
  vUv = position.xy;
  vColor = aColor;
  vMotion = vec4(phase, aMotion.y, aMotion.z * (0.92 + 0.12 * pulse), aMotion.w);
  vVis = aVis;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const FLAME_FRAGMENT: string = `
#include <fog_pars_fragment>
${NOISE_GLSL}
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vMotion;
varying float vVis;
void main() {
  if (vVis < 0.005) discard;
  vec2 uv = vUv;
  float phase = vMotion.x;
  float rise = uTime * vMotion.y + phase * 17.3;
  float multi = vMotion.w;
  float nSlow = fireFbm(vec2(uv.x * 2.1 + phase * 5.3, uv.y * 2.4 - rise * 0.72));
  float nFast = fireFbm(vec2(uv.x * 3.6 - phase * 7.1 + (nSlow - 0.5) * 0.75, uv.y * 4.2 - rise * 1.28));
  float warpX = (nSlow - 0.5) * (0.34 + 0.58 * uv.y) + (nFast - 0.5) * (0.18 + 0.42 * uv.y * uv.y);
  float x = uv.x + warpX;
  float lobeWave = multi * (0.20 * cos(x * 6.2 + (nSlow - 0.5) * 3.8 + phase * 6.283) * smoothstep(0.16, 0.78, uv.y));
  float yShaped = uv.y + (nFast - 0.5) * (0.14 + 0.24 * uv.y) - lobeWave;
  float belly = smoothstep(0.0, 0.26, yShaped) * (1.0 - smoothstep(0.24, 0.98, yShaped));
  float radius = mix(0.22, 0.76, belly) * (1.0 - 0.52 * smoothstep(0.50, 0.98, yShaped));
  float radial = abs(x) / max(radius, 0.05);
  float baseRound = smoothstep(0.0, 0.22, uv.y + (nSlow - 0.5) * 0.12 - uv.x * uv.x * 0.18);
  float topSoft = 1.0 - smoothstep(0.70, 0.99, yShaped);
  float edgeSoft = 1.0 - smoothstep(0.76, 1.0, abs(uv.x));
  float wisps = (1.0 - nFast) * (0.18 + 0.68 * smoothstep(0.18, 0.92, uv.y));
  float density = (1.0 - smoothstep(0.08, 1.08, radial + wisps)) * baseRound * topSoft * edgeSoft;
  if (density < 0.015) discard;
  float inner = smoothstep(0.32, 0.88, density) * (1.0 - smoothstep(0.14, 0.62, uv.y));
  float mid = smoothstep(0.08, 0.62, density) * (1.0 - smoothstep(0.40, 0.92, uv.y));
  vec3 crimson = vec3(0.88, 0.08, 0.01);
  vec3 orange = mix(vec3(1.85, 0.40, 0.025), vColor * 1.8, 0.30);
  vec3 gold = vec3(2.45, 1.15, 0.14);
  vec3 heart = vec3(2.95, 2.02, 0.52);
  vec3 rgb = mix(crimson, orange, mid);
  rgb = mix(rgb, gold, smoothstep(0.15, 0.72, inner));
  rgb = mix(rgb, heart, smoothstep(0.62, 0.98, inner));
  float alpha = clamp(smoothstep(0.02, 0.52, density) * (0.72 + 0.24 * inner), 0.0, 0.94) * vVis;
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(rgb * vMotion.z, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const COAL_VERTEX: string = `
#include <fog_pars_vertex>
attribute vec3 aOrigin;
attribute vec4 aBed;
attribute vec3 aColor;
attribute float aVis;
varying vec2 vUv;
varying vec4 vBed;
varying vec3 vColor;
varying float vVis;
void main() {
  vec3 worldPos = aOrigin + vec3(position.x * aBed.x, 0.0, position.z * aBed.x);
  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  vUv = position.xz;
  vBed = aBed;
  vColor = aColor;
  vVis = aVis;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const COAL_FRAGMENT: string = `
#include <fog_pars_fragment>
${NOISE_GLSL}
uniform float uTime;
uniform float uWindBoost;
varying vec2 vUv;
varying vec4 vBed;
varying vec3 vColor;
varying float vVis;
void main() {
  if (vVis < 0.005) discard;
  float phase = vBed.y;
  float r = length(vUv);
  float edgeWarp = (fireFbm(vUv * 2.6 + vec2(phase * 3.1, phase * 5.7)) - 0.5) * 0.20;
  float disc = 1.0 - smoothstep(0.66, 0.98, r + edgeWarp);
  if (disc < 0.008) discard;
  float n1 = fireFbm(vUv * 5.6 + vec2(phase * 7.3, -phase * 4.1));
  float n2 = fireNoise(vUv * 12.5 + vec2(-phase * 5.2, phase * 8.9));
  float ridge = 1.0 - abs(n1 * 2.0 - 1.0);
  float cracks = smoothstep(0.46, 0.92, ridge) * (0.55 + 0.45 * n2);
  float center = 1.0 - smoothstep(0.08, 0.92, r);
  float breathe = 0.84 + 0.16 * sin(uTime * 2.4 + phase * 6.2831853 + n1 * 4.2) + uWindBoost * 0.25;
  float heat = clamp((cracks * 1.15 + center * center * 0.72) * center * breathe, 0.0, 1.35);
  vec3 soot = vec3(0.022, 0.016, 0.015);
  vec3 deepRed = vec3(1.15, 0.10, 0.01);
  vec3 brightOrange = mix(vec3(2.1, 0.52, 0.04), vColor * 2.0, 0.28);
  vec3 hotCore = vec3(2.75, 1.55, 0.28);
  vec3 emberCol = mix(deepRed, brightOrange, smoothstep(0.16, 0.76, heat));
  emberCol = mix(emberCol, hotCore, smoothstep(0.76, 1.28, heat));
  float heatMix = clamp(heat * 1.05, 0.0, 1.0);
  float sootAlpha = (1.0 - smoothstep(0.54, 0.98, r + edgeWarp * 0.6)) * 0.94 * vBed.z;
  vec3 finalRgb = mix(soot, emberCol, heatMix);
  float alpha = disc * clamp(sootAlpha + heatMix * (0.68 + 0.28 * (1.0 - vBed.z)), 0.0, 0.98) * vBed.w * vVis;
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(finalRgb, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function flameProfile(def: Pick<PropDef, 'model' | 'scale'>, light: FlameLight): FlameProfile {
  if (def.model.endsWith('/fire_pit.glb')) {
    const intensityFactor: number = Math.min(TORCH_FLAMES.hearthIntensityMax, Math.max(TORCH_FLAMES.hearthIntensityMin, Math.sqrt(light.intensity / TORCH_FLAMES.hearthBaseIntensity)));
    const scale: number = Number((def.scale * TORCH_FLAMES.hearthScaleFactor * intensityFactor).toFixed(3));
    const coal: number = Number((def.scale * TORCH_FLAMES.hearthCoalFactor).toFixed(3));
    const bedDrop: number = Number((light.height - Math.min(light.height, def.scale * TORCH_FLAMES.hearthBedHeightFactor)).toFixed(3));
    return { kind: 'hearth', scale, coal, bedDrop };
  }
  if (def.model.endsWith('/brazier.glb')) {
    return {
      kind: 'brazier',
      scale: Number((def.scale * TORCH_FLAMES.brazierScaleFactor).toFixed(3)),
      coal: Number((def.scale * TORCH_FLAMES.brazierCoalFactor).toFixed(3)),
      bedDrop: TORCH_FLAMES.brazierBedDrop,
    };
  }
  if (def.model.endsWith('/torch.glb')) {
    return { kind: 'brazier', scale: Number((def.scale * TORCH_FLAMES.torchScaleFactor).toFixed(3)), coal: 0, bedDrop: 0 };
  }
  const lanternScale: number = Math.min(TORCH_FLAMES.lanternScaleMax, Math.max(TORCH_FLAMES.lanternScaleMin, Math.sqrt(light.intensity / TORCH_FLAMES.lanternBaseIntensity) * TORCH_FLAMES.lanternScaleFactor));
  return { kind: 'lantern', scale: Number(lanternScale.toFixed(3)), coal: 0, bedDrop: 0 };
}

function tonguesFor(kind: FlameKind): readonly TongueSpec[] {
  if (kind === 'hearth') return TORCH_FLAMES.hearthTongues;
  if (kind === 'brazier') return TORCH_FLAMES.brazierTongues;
  return TORCH_FLAMES.lanternTongues;
}

function siteHash(x: number, z: number, salt: number): number {
  const value: number = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function emptyQuadGeometry(quad: Float32Array): InstancedBufferGeometry {
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setIndex([...QUAD_INDEX]);
  geometry.setAttribute('position', new BufferAttribute(quad, 3));
  geometry.instanceCount = 0;
  return geometry;
}

interface DynamicVisibilitySlot {
  readonly shown: () => number;
  readonly flameStart: number;
  readonly flameCount: number;
  readonly bedIndex: number;
  last: number;
}

interface BuiltLayer {
  readonly geometry: InstancedBufferGeometry;
  readonly visibility: InstancedBufferAttribute | null;
}

function siteVisibility(site: FlameSite): number {
  const raw: number = site.shown === undefined ? 1 : site.shown();
  return Math.min(1, Math.max(0, raw));
}

function buildFlameLayer(sites: readonly FlameSite[]): { readonly flames: BuiltLayer; readonly beds: BuiltLayer; readonly dynamic: DynamicVisibilitySlot[] } {
  const flameGeometry: InstancedBufferGeometry = emptyQuadGeometry(FLAME_QUAD);
  const bedGeometry: InstancedBufferGeometry = emptyQuadGeometry(BED_QUAD);
  if (sites.length === 0) {
    return {
      flames: { geometry: flameGeometry, visibility: null },
      beds: { geometry: bedGeometry, visibility: null },
      dynamic: [],
    };
  }
  const origins: number[] = [];
  const shapes: number[] = [];
  const motions: number[] = [];
  const colors: number[] = [];
  const flameVis: number[] = [];
  const bedOrigins: number[] = [];
  const bedData: number[] = [];
  const bedColors: number[] = [];
  const bedVis: number[] = [];
  const dynamic: DynamicVisibilitySlot[] = [];
  const flameBounds: Box3 = new Box3();
  const bedBounds: Box3 = new Box3();
  let flameCount: number = 0;
  let bedCount: number = 0;

  sites.forEach((site: FlameSite, siteIndex: number): void => {
    const baseY: number = site.point.y - site.bedDrop;
    const basePhase: number = siteHash(site.point.x, site.point.z, siteIndex + 1);
    const spin: number = basePhase * Math.PI * 2;
    const vis: number = siteVisibility(site);
    flameBounds.expandByPoint(site.point);
    const tongues: readonly TongueSpec[] = tonguesFor(site.kind);
    const multiFlag: number = site.kind === 'lantern' ? 0 : 1;
    const pullBase: number = site.kind === 'lantern' ? 0.04 : TORCH_FLAMES.viewPullBase * site.scale;
    const flameStart: number = flameCount;
    tongues.forEach((tongue: TongueSpec, tongueIndex: number): void => {
      const azimuth: number = tongue.angle + spin;
      const offsetX: number = Math.cos(azimuth) * tongue.radius * site.scale;
      const offsetZ: number = Math.sin(azimuth) * tongue.radius * site.scale;
      const phase: number = (basePhase + tongueIndex * 0.61803398875) % 1;
      origins.push(site.point.x + offsetX, baseY + tongue.y * site.scale, site.point.z + offsetZ);
      shapes.push(tongue.width * site.scale, tongue.height * site.scale, pullBase + tongueIndex * TORCH_FLAMES.viewPullStep, tongue.lean);
      motions.push(phase, tongue.speed, tongue.strength, multiFlag);
      colors.push(site.color.r, site.color.g, site.color.b);
      flameVis.push(vis);
      flameCount += 1;
    });
    let bedIndex: number = -1;
    if (site.coal > 0) {
      const bedPhase: number = siteHash(site.point.x, site.point.z, siteIndex + 19);
      const hasSoot: number = site.kind === 'hearth' ? 1 : 0;
      bedBounds.expandByPoint(site.point);
      bedOrigins.push(site.point.x, baseY, site.point.z);
      bedData.push(site.coal, bedPhase, hasSoot, 1);
      bedColors.push(site.color.r, site.color.g, site.color.b);
      bedVis.push(vis);
      bedIndex = bedCount;
      bedCount += 1;
    }
    if (site.shown !== undefined) {
      dynamic.push({ shown: site.shown, flameStart, flameCount: tongues.length, bedIndex, last: vis });
    }
  });

  const flameVisAttr: InstancedBufferAttribute = new InstancedBufferAttribute(new Float32Array(flameVis), 1);
  flameGeometry.setAttribute('aOrigin', new InstancedBufferAttribute(new Float32Array(origins), 3));
  flameGeometry.setAttribute('aShape', new InstancedBufferAttribute(new Float32Array(shapes), 4));
  flameGeometry.setAttribute('aMotion', new InstancedBufferAttribute(new Float32Array(motions), 4));
  flameGeometry.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(colors), 3));
  flameGeometry.setAttribute('aVis', flameVisAttr);
  flameGeometry.instanceCount = flameCount;
  flameGeometry.boundingSphere = flameBounds.expandByScalar(TORCH_FLAMES.cullMargin).getBoundingSphere(new Sphere());

  let bedVisAttr: InstancedBufferAttribute | null = null;
  if (bedCount > 0) {
    bedVisAttr = new InstancedBufferAttribute(new Float32Array(bedVis), 1);
    bedGeometry.setAttribute('aOrigin', new InstancedBufferAttribute(new Float32Array(bedOrigins), 3));
    bedGeometry.setAttribute('aBed', new InstancedBufferAttribute(new Float32Array(bedData), 4));
    bedGeometry.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(bedColors), 3));
    bedGeometry.setAttribute('aVis', bedVisAttr);
    bedGeometry.instanceCount = bedCount;
    bedGeometry.boundingSphere = bedBounds.expandByScalar(TORCH_FLAMES.cullMargin).getBoundingSphere(new Sphere());
  }

  return {
    flames: { geometry: flameGeometry, visibility: flameVisAttr },
    beds: { geometry: bedGeometry, visibility: bedVisAttr },
    dynamic,
  };
}

function sparkRate(kind: FlameKind): number {
  if (kind === 'hearth') return TORCH_FLAMES.hearthSparkRate;
  if (kind === 'brazier') return TORCH_FLAMES.brazierSparkRate;
  return 0;
}

export interface TorchFlames {
  readonly flames: Mesh;
  readonly beds: Mesh;
  place(sites: readonly FlameSite[]): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

export function createTorchFlames(scene: Scene, ember: Color, spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void): TorchFlames {
  const clock: IUniform<number> = { value: 0 };
  const windUniform: IUniform<Vector2> = { value: new Vector2() };
  const windBoost: IUniform<number> = { value: 0 };

  const flameMaterial: ShaderMaterial = new ShaderMaterial({
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: clock, uWind: windUniform },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: NormalBlending,
  });
  const bedMaterial: ShaderMaterial = new ShaderMaterial({
    vertexShader: COAL_VERTEX,
    fragmentShader: COAL_FRAGMENT,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: clock, uWindBoost: windBoost },
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: NormalBlending,
  });

  const flames: Mesh = new Mesh(emptyQuadGeometry(FLAME_QUAD), flameMaterial);
  flames.renderOrder = TORCH_FLAMES.flameOrder;
  flames.visible = false;
  scene.add(flames);

  const beds: Mesh = new Mesh(emptyQuadGeometry(BED_QUAD), bedMaterial);
  beds.renderOrder = TORCH_FLAMES.bedOrder;
  beds.visible = false;
  scene.add(beds);

  const localWind: Vector2 = new Vector2();
  let emitters: readonly FlameSite[] = [];
  let accumulators: number[] = [];
  let flameVisAttr: InstancedBufferAttribute | null = null;
  let bedVisAttr: InstancedBufferAttribute | null = null;
  let dynamicSlots: DynamicVisibilitySlot[] = [];

  return {
    flames,
    beds,
    place(sites: readonly FlameSite[]): void {
      flames.geometry.dispose();
      beds.geometry.dispose();
      const built = buildFlameLayer(sites);
      flames.geometry = built.flames.geometry;
      beds.geometry = built.beds.geometry;
      flameVisAttr = built.flames.visibility;
      bedVisAttr = built.beds.visibility;
      dynamicSlots = built.dynamic;
      flames.visible = built.flames.geometry.instanceCount > 0;
      beds.visible = built.beds.geometry.instanceCount > 0;
      emitters = sites.filter((site: FlameSite): boolean => sparkRate(site.kind) > 0);
      accumulators = emitters.map((site: FlameSite, index: number): number => siteHash(site.point.x, site.point.z, index + 31));
    },
    update(dt: number, time: number): void {
      clock.value = time;
      windAt(time, localWind);
      windUniform.value.copy(localWind);
      windBoost.value = Math.min(1, localWind.length() / TORCH_FLAMES.windBoostDivisor);
      if (dynamicSlots.length > 0 && flameVisAttr !== null) {
        let flamesDirty: boolean = false;
        let bedsDirty: boolean = false;
        for (const slot of dynamicSlots) {
          const next: number = Math.min(1, Math.max(0, slot.shown()));
          if (Math.abs(next - slot.last) < 1e-4) continue;
          slot.last = next;
          for (let offset: number = 0; offset < slot.flameCount; offset += 1) flameVisAttr.setX(slot.flameStart + offset, next);
          flamesDirty = true;
          if (slot.bedIndex >= 0 && bedVisAttr !== null) {
            bedVisAttr.setX(slot.bedIndex, next);
            bedsDirty = true;
          }
        }
        if (flamesDirty) flameVisAttr.needsUpdate = true;
        if (bedsDirty && bedVisAttr !== null) bedVisAttr.needsUpdate = true;
      }
      if (dt <= 0 || emitters.length === 0) return;
      let spawned: number = 0;
      for (let index: number = 0; index < emitters.length && spawned < TORCH_FLAMES.maxSparksPerFrame; index += 1) {
        const site: FlameSite | undefined = emitters[index];
        if (site === undefined) continue;
        const vis: number = siteVisibility(site);
        if (vis < 0.25) continue;
        const rate: number = sparkRate(site.kind) * vis;
        const next: number = (accumulators[index] ?? 0) + dt * rate;
        if (next < 1) {
          accumulators[index] = next;
          continue;
        }
        accumulators[index] = next - Math.floor(next);
        spawned += 1;
        const spread: number = Math.max(0.12, site.coal * 0.55);
        const angle: number = Math.random() * Math.PI * 2;
        const radius: number = Math.random() * spread;
        const x: number = site.point.x + Math.cos(angle) * radius;
        const z: number = site.point.z + Math.sin(angle) * radius;
        const baseY: number = site.point.y - site.bedDrop + TORCH_FLAMES.sparkLiftOffset;
        const dirX: number = localWind.x * TORCH_FLAMES.sparkWindScale;
        const dirZ: number = localWind.y * TORCH_FLAMES.sparkWindScale;
        spray(x, baseY - liftHere(x, z), z, ember, 1, { ...EMBER_SPRAY, dirX, dirZ });
      }
    },
    dispose(): void {
      flames.removeFromParent();
      beds.removeFromParent();
      flames.geometry.dispose();
      beds.geometry.dispose();
      flameMaterial.dispose();
      bedMaterial.dispose();
      emitters = [];
      accumulators = [];
      flameVisAttr = null;
      bedVisAttr = null;
      dynamicSlots = [];
    },
  };
}
