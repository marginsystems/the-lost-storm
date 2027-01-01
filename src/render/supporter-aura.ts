import type { BufferGeometry as Geometry, IUniform, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from 'three';
import { disposeObject, lightningLine } from './effect-shapes.ts';
import { glsl } from './glsl.ts';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import { skipRainMirror } from './rain-mirror.ts';

export const SUPPORTER_AURA = {
  color: 0x86dcff,
  most: 16,
  motes: 52,
  inner: 0.5,
  outer: 0.78,
  low: 0.12,
  high: 1.75,
  spin: 0.85,
  bob: 0.09,
  size: 0.19,
  pointScale: 520,
  glow: 4.2,
  fadeRate: 2.6,
  gone: 0.004,
  floorRadius: 1.25,
  floorGlow: 0.3,
  floorFill: 0.7,
  floorWidth: 0.9,
  floorWobble: 0.5,
  floorLift: 0.05,
  arcEvery: { min: 0.35, max: 1.3 },
  arcLasts: 0.26,
  arcReach: 0.6,
  arcSpan: 1.1,
  arcRise: 0.55,
  arcJitter: 0.24,
  arcWidth: 0.034,
} as const;

const VERTEX: string = `
attribute vec4 seed;
uniform float uTime;
uniform vec3 uCentre;
uniform float uScale;
uniform float uStrength;
varying float vAlpha;
void main() {
  float lane = seed.y;
  float turn = seed.x * 6.2832 + uTime * ${glsl(SUPPORTER_AURA.spin)} * (0.7 + seed.w * 0.6);
  float reach = mix(${glsl(SUPPORTER_AURA.inner)}, ${glsl(SUPPORTER_AURA.outer)}, seed.z) * (1.0 - 0.25 * lane);
  float height = mix(${glsl(SUPPORTER_AURA.low)}, ${glsl(SUPPORTER_AURA.high)}, lane) + sin(uTime * 1.3 + seed.x * 25.0) * ${glsl(SUPPORTER_AURA.bob)};
  vec3 at = uCentre + vec3(cos(turn) * reach, height, sin(turn) * reach);
  float spark = pow(0.5 + 0.5 * sin(uTime * (1.5 + seed.w * 2.5) + seed.z * 40.0), 3.0);
  vAlpha = uStrength * (0.22 + 0.78 * spark) * (1.0 - 0.55 * lane);
  vec4 view = modelViewMatrix * vec4(at, 1.0);
  gl_PointSize = ${glsl(SUPPORTER_AURA.size)} * (0.5 + seed.w * 0.8) * uScale / max(0.1, -view.z);
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT: string = `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float falloff = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - vec2(0.5)));
  gl_FragColor = vec4(uColor * ${glsl(SUPPORTER_AURA.glow)} * falloff * vAlpha, falloff * vAlpha);
}
`;

export interface AuraBearer {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface SupporterAuras {
  update(dt: number, bearers: readonly AuraBearer[], still: boolean): void;
  clear(): void;
  count(): number;
}

interface Arc {
  readonly line: Mesh<Geometry, MeshBasicMaterial>;
  age: number;
}

interface Aura {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  readonly light: GroundLight;
  readonly centre: IUniform<Vector3>;
  readonly time: IUniform<number>;
  readonly strength: IUniform<number>;
  arc: Arc | null;
  arcIn: number;
}

export function createSupporterAuras(parent: Object3D, random: () => number = Math.random): SupporterAuras {
  const color: Color = new Color(SUPPORTER_AURA.color);
  const auras: Map<string, Aura> = new Map<string, Aura>();
  const seeds: Float32Array = Float32Array.from({ length: SUPPORTER_AURA.motes * 4 }, random);
  let clock: number = 0;

  const nextArc = (): number => SUPPORTER_AURA.arcEvery.min + random() * (SUPPORTER_AURA.arcEvery.max - SUPPORTER_AURA.arcEvery.min);

  const build = (): Aura => {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(SUPPORTER_AURA.motes * 3), 3));
    geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
    const centre: IUniform<Vector3> = { value: new Vector3() };
    const time: IUniform<number> = { value: 0 };
    const strength: IUniform<number> = { value: 0 };
    const material: ShaderMaterial = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: time, uCentre: centre, uScale: { value: SUPPORTER_AURA.pointScale }, uStrength: strength, uColor: { value: color } }, transparent: true, depthWrite: false, blending: AdditiveBlending });
    const points: Points<BufferGeometry, ShaderMaterial> = new Points(geometry, material);
    points.frustumCulled = false;
    skipRainMirror(points);
    points.renderOrder = 9;
    const light: GroundLight = createGroundLight(color.clone(), { kind: 'round', radius: SUPPORTER_AURA.floorRadius, inner: 0, arc: Math.PI * 2 }, { fill: SUPPORTER_AURA.floorFill, band: 0, width: SUPPORTER_AURA.floorWidth, wobble: SUPPORTER_AURA.floorWobble });
    parent.add(points, light.mesh);
    return { points, light, centre, time, strength, arc: null, arcIn: nextArc() };
  };

  const dropArc = (aura: Aura): void => {
    if (aura.arc === null) return;
    disposeObject(aura.arc.line);
    aura.arc.line.removeFromParent();
    aura.arc = null;
  };

  const drop = (aura: Aura): void => {
    dropArc(aura);
    aura.points.geometry.dispose();
    aura.points.material.dispose();
    aura.points.removeFromParent();
    aura.light.dispose();
    aura.light.mesh.removeFromParent();
  };

  const throwArc = (aura: Aura): void => {
    const from: number = random() * Math.PI * 2;
    const to: number = from + SUPPORTER_AURA.arcSpan * (0.6 + random() * 0.6);
    const low: number = SUPPORTER_AURA.low + random() * SUPPORTER_AURA.high * 0.6;
    const reach: number = SUPPORTER_AURA.arcReach;
    const line: Mesh<Geometry, MeshBasicMaterial> = lightningLine(new Vector3(Math.cos(from) * reach, low, Math.sin(from) * reach), new Vector3(Math.cos(to) * reach, low + SUPPORTER_AURA.arcRise, Math.sin(to) * reach), color, SUPPORTER_AURA.arcJitter, SUPPORTER_AURA.arcWidth);
    line.position.copy(aura.centre.value);
    parent.add(line);
    aura.arc = { line, age: 0 };
  };

  const stepArc = (aura: Aura, dt: number, still: boolean): void => {
    if (aura.arc !== null) {
      aura.arc.age += dt;
      const left: number = 1 - aura.arc.age / SUPPORTER_AURA.arcLasts;
      if (left <= 0 || still) {
        dropArc(aura);
        return;
      }
      aura.arc.line.position.copy(aura.centre.value);
      aura.arc.line.material.opacity = left * aura.strength.value;
      return;
    }
    aura.arcIn -= dt;
    if (aura.arcIn > 0 || still) return;
    aura.arcIn = nextArc();
    throwArc(aura);
  };

  return {
    update(dt: number, bearers: readonly AuraBearer[], still: boolean): void {
      clock += still ? dt * 0.35 : dt;
      const wanted: Map<string, AuraBearer> = new Map<string, AuraBearer>(bearers.slice(0, SUPPORTER_AURA.most).map((bearer: AuraBearer): [string, AuraBearer] => [bearer.id, bearer]));
      for (const id of wanted.keys()) if (!auras.has(id) && auras.size < SUPPORTER_AURA.most) auras.set(id, build());
      for (const [id, aura] of auras) {
        const bearer: AuraBearer | undefined = wanted.get(id);
        aura.strength.value += ((bearer === undefined ? 0 : 1) - aura.strength.value) * Math.min(1, dt * SUPPORTER_AURA.fadeRate);
        if (bearer === undefined && aura.strength.value < SUPPORTER_AURA.gone) {
          drop(aura);
          auras.delete(id);
          continue;
        }
        if (bearer !== undefined) {
          aura.centre.value.set(bearer.x, bearer.y, bearer.z);
          aura.light.mesh.position.set(bearer.x, bearer.y + SUPPORTER_AURA.floorLift, bearer.z);
        }
        aura.time.value = clock;
        aura.light.pose(SUPPORTER_AURA.floorGlow * aura.strength.value, clock);
        stepArc(aura, dt, still);
      }
    },
    clear(): void {
      for (const aura of auras.values()) drop(aura);
      auras.clear();
    },
    count: (): number => auras.size,
  };
}
