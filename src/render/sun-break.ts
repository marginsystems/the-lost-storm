import type { IUniform } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, Points, ShaderMaterial } from 'three';
import type { Causeway, SunShaft } from '../../sim/content/causeways.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { CAUSEWAYS, SHAFT, tickShafts } from './causeway.ts';
import { glsl } from './glsl.ts';
import { landscapePalette } from './landscape.ts';
import { skipRainMirror } from './rain-mirror.ts';
import { liftAt } from './terrain-lift.ts';
import { placeHash } from './zone-placements.ts';

const SUN = {
  height: 9.5,
  topWidth: 0.4,
  slices: [-0.55, 0, 0.55],
  motes: 58,
  speckReach: 0.86,
  moteHeight: 4.2,
  seed: 207,
  spill: 0.079,
} as const;

export interface SunBreak {
  readonly group: Group;
  update(time: number, density: number): void;
  dispose(): void;
}

interface Veil {
  readonly positions: number[];
  readonly weights: number[];
  readonly indices: number[];
}

function addShaft(cloud: Veil, site: SunShaft, floor: number): void {
  for (const offset of SUN.slices) {
    const shift: number = offset * site.radius;
    const base: number = cloud.positions.length / 3;
    for (const height of [0, 1]) {
      const y: number = height * SUN.height;
      const light: number = site.gain * (site.mist ?? 1) * (1 - Math.abs(offset));
      const taper: number = height === 0 ? 1 : SUN.topWidth;
      const width: number = site.radius * taper * Math.sqrt(1 - offset * offset);
      for (const side of [-1, 1]) {
        cloud.positions.push(site.x + SHAFT.leanX * y + Math.SQRT1_2 * (shift + side * width), floor + y, site.z + SHAFT.leanZ * y + Math.SQRT1_2 * (shift - side * width));
        cloud.weights.push(side * taper, height, site.x, light);
      }
    }
    cloud.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
}

function addMotes(dust: Veil, site: SunShaft, floor: number): void {
  for (let i: number = 0; i < SUN.motes; ++i) {
    const turn: number = placeHash(site.z, i, SUN.seed) * Math.PI * 2;
    const radius: number = site.radius * Math.sqrt(placeHash(site.x, i, SUN.seed)) * SUN.speckReach;
    dust.positions.push(site.x + Math.cos(turn) * radius, floor, site.z + Math.sin(turn) * radius);
    dust.weights.push(placeHash(i, site.x, SUN.seed), placeHash(i, site.z, SUN.seed), site.x, site.gain * (site.mist ?? 1));
  }
}

function shape(points: Veil): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(points.positions), 3));
  geometry.setAttribute('veil', new BufferAttribute(Float32Array.from(points.weights), 4));
  if (points.indices.length > 0) geometry.setIndex(points.indices);
  return geometry;
}

const LIGHT: string = `
attribute vec4 veil;
uniform float uTime;
varying float vGain;
float sunStrength() {
  return veil.w * (1.0 - ${glsl(SHAFT.depth)} * (1.0 + sin(uTime * ${glsl(SHAFT.rate)} + veil.z)));
}
`;

const CLOUD_VERTEX: string = LIGHT + `
varying vec3 vVeil;
void main() {
  vGain = sunStrength();
  vVeil = veil.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const CLOUD_FRAGMENT: string = `
uniform vec3 uTint;
uniform float uTime;
varying float vGain;
varying vec3 vVeil;
void main() {
  float y = vVeil.y;
  float x = vVeil.x / mix(1., ${glsl(SUN.topWidth)}, y);
  float slide = x + 0.055 * sin(0.37 * uTime + vVeil.z) + 0.007 * sin(y * 14. + uTime);
  float sweep = 0.54 + 0.2 * sin(slide * 14. + vVeil.z) + 0.16 * sin(slide * 37. - uTime * 0.12) + 0.1 * sin(slide * 58.);
  float feather = (1. - smoothstep(0.05, 1., abs(x))) * smoothstep(0., 0.085, y) * (1. - smoothstep(0.42, 1., y));
  gl_FragColor = vec4(uTint * sweep * feather * vGain * ${glsl(SUN.spill)}, 1.);
  #include <colorspace_fragment>
}
`;

const MOTE_VERTEX: string = LIGHT + `
uniform float uDensity;
void main() {
  float life = fract(veil.x + uTime * (0.093 + veil.y * 0.08));
  float seed = veil.y * 42.;
  float h = life * ${glsl(SUN.moteHeight)} + 0.06;
  vec3 p = position + vec3(h * ${glsl(SHAFT.leanX)}, h, h * ${glsl(SHAFT.leanZ)});
  p.xz += 0.27 * vec2(sin(seed + uTime * 1.4), cos(seed + uTime * 0.78));
  vec4 local = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * local;
  gl_PointSize = clamp((33. + 31. * veil.y) / max(1., -local.z), 1., 5.);
  vGain = sunStrength() * smoothstep(0., 0.17, life) * (1. - smoothstep(0.65, 1., life)) * step(veil.x, uDensity);
  vGain *= 0.44 + 0.39 * sin(uTime * 1.6 + seed);
}
`;

const MOTE_FRAGMENT: string = `
uniform vec3 uTint;
varying float vGain;
void main() {
  float soft = 1. - smoothstep(0.01, 0.5, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(uTint * soft * vGain, 1.);
  #include <colorspace_fragment>
}
`;

export function createSunBreak(zone: ZoneDef): SunBreak | null {
  const road: Causeway | undefined = CAUSEWAYS.get(zone.id);
  if (road === undefined || road.shafts.length === 0) return null;
  const cloud: Veil = { positions: [], weights: [], indices: [] };
  const dust: Veil = { positions: [], weights: [], indices: [] };
  for (const site of road.shafts) {
    const floor: number = zone.floorHeight + liftAt(zone, site.x, site.z);
    addShaft(cloud, site, floor);
    addMotes(dust, site, floor);
  }
  const clock: IUniform<number> = { value: 0 };
  const share: IUniform<number> = { value: 1 };
  const tint: IUniform<Color> = { value: new Color(landscapePalette(zone).shaft) };
  const material = (name: string, vertexShader: string, fragmentShader: string): ShaderMaterial =>
    new ShaderMaterial({ name, vertexShader, fragmentShader, uniforms: { uTime: clock, uDensity: share, uTint: tint }, transparent: true, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending, depthWrite: false });
  const shafts: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(shape(cloud), material('sun-break', CLOUD_VERTEX, CLOUD_FRAGMENT));
  const motes: Points<BufferGeometry, ShaderMaterial> = new Points(shape(dust), material('sun-dust', MOTE_VERTEX, MOTE_FRAGMENT));
  skipRainMirror(motes);
  motes.geometry.computeBoundingSphere();
  if (motes.geometry.boundingSphere !== null) motes.geometry.boundingSphere.radius += SUN.height;
  const group: Group = new Group();
  group.add(shafts, motes);
  return {
    group,
    update(time: number, density: number): void {
      tickShafts(road, time);
      clock.value = time;
      share.value = density;
      motes.visible = density > 0;
    },
    dispose(): void {
      for (const object of [shafts, motes]) {
        object.geometry.dispose();
        object.material.dispose();
      }
    },
  };
}
