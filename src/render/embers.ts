import type { IUniform, WebGLRenderer } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3, Vector4 } from 'three';
import { glsl } from './glsl.ts';

export const EMBERS = {
  most: 420,
  span: 34,
  height: 7.5,
  rise: 0.75,
  sway: 0.5,
  swayRate: 1.1,
  curl: 0.16,
  curlRate: 3.7,
  wind: 0.35,
  gust: 1.1,
  gustRate: 0.31,
  gustWave: 0.09,
  edgeFade: 0.16,
  core: 0.0095,
  leastCore: 0.7,
  mostCore: 6,
  trail: 0.24,
  longest: 40,
  small: 0.6,
  large: 1.7,
  tip: 0.12,
  nose: 0.8,
  halo: 5,
  haloGain: 0.1,
  flickerRate: 9,
  cooling: 0.85,
  color: '#ff7a2a',
  hot: '#ffd9a0',
  cold: '#a8210a',
  glow: 3.2,
} as const;

export interface Embers {
  readonly points: Points | null;
  update(time: number, x: number, y: number, z: number): void;
  fit(pictureHeight: number): void;
  dispose(): void;
}

export function emberCount(density: number): number {
  return Math.round(Math.min(1, Math.max(0, density)) * EMBERS.most);
}

const VERTEX: string = `
attribute vec4 seed;
uniform float uTime;
uniform vec3 uFocus;
uniform float uHalfHeight;
varying vec2 vAlong;
varying float vHalf;
varying float vCore;
varying float vSize;
varying float vHeat;
varying float vAlpha;
float wrapAround(float home, float focus) {
  return focus + (fract((home - focus) / ${glsl(EMBERS.span)} + 0.5) - 0.5) * ${glsl(EMBERS.span)};
}
void main() {
  float pace = ${glsl(EMBERS.rise)} * (0.55 + seed.w * 0.9);
  float climb = fract(seed.y + uTime * pace / ${glsl(EMBERS.height)});
  float swayRate = ${glsl(EMBERS.swayRate)} * (0.5 + seed.w);
  float swayTurn = uTime * swayRate + seed.z * 6.2832;
  float curlRate = ${glsl(EMBERS.curlRate)} * (0.7 + seed.x * 0.6);
  float curlTurn = uTime * curlRate + seed.y * 6.2832;
  vec2 home = seed.xz * ${glsl(EMBERS.span)};
  float gustTurn = uTime * ${glsl(EMBERS.gustRate)} + (home.x + home.y) * ${glsl(EMBERS.gustWave)};
  float blown = uTime * ${glsl(EMBERS.wind)} + sin(gustTurn) * ${glsl(EMBERS.gust)};
  float wind = ${glsl(EMBERS.wind)} + cos(gustTurn) * ${glsl(EMBERS.gust * EMBERS.gustRate)};
  vec2 off = vec2(sin(swayTurn), -0.6 * sin(swayTurn)) * ${glsl(EMBERS.sway)} + vec2(cos(curlTurn), sin(curlTurn)) * ${glsl(EMBERS.curl)} + vec2(blown, -blown * 0.4);
  vec2 drift = vec2(cos(swayTurn), -0.6 * cos(swayTurn)) * ${glsl(EMBERS.sway)} * swayRate + vec2(-sin(curlTurn), cos(curlTurn)) * ${glsl(EMBERS.curl)} * curlRate + vec2(wind, -wind * 0.4);
  vec3 at = vec3(wrapAround(home.x + off.x, uFocus.x), uFocus.y + climb * ${glsl(EMBERS.height)}, wrapAround(home.y + off.y, uFocus.z));
  vec3 velocity = vec3(drift.x, pace, drift.y);
  vec2 reach = abs(at.xz - uFocus.xz) / (${glsl(EMBERS.span)} * 0.5);
  float edge = 1.0 - smoothstep(1.0 - ${glsl(EMBERS.edgeFade * 2)}, 1.0, max(reach.x, reach.y));
  float life = smoothstep(0.0, 0.06, climb) * (1.0 - smoothstep(0.6, 1.0, climb));
  float flicker = 0.72 + 0.28 * sin(uTime * ${glsl(EMBERS.flickerRate)} * (0.7 + seed.w) + seed.x * 40.0);
  vHeat = clamp(1.0 - climb * ${glsl(EMBERS.cooling)} - (1.0 - flicker) * 0.5, 0.0, 1.0);
  vAlpha = edge * life * flicker;
  vec4 head = modelViewMatrix * vec4(at, 1.0);
  vec4 tail = modelViewMatrix * vec4(at - velocity * ${glsl(EMBERS.trail)}, 1.0);
  float focal = projectionMatrix[1][1] * uHalfHeight;
  float near = max(0.1, -head.z);
  vec2 streak = (head.xy / near - tail.xy / max(0.1, -tail.z)) * focal;
  float stretch = max(0.001, length(streak));
  vAlong = vec2(streak.x, -streak.y) / stretch;
  vHalf = min(stretch, ${glsl(EMBERS.longest)}) * 0.5;
  float rank = clamp(seed.w, 0.0, 1.0);
  vCore = clamp(${glsl(EMBERS.core)} * (${glsl(EMBERS.small)} + pow(rank, 5.0) * ${glsl(EMBERS.large)}) * focal / near, ${glsl(EMBERS.leastCore)}, ${glsl(EMBERS.mostCore)});
  vSize = 2.0 * (vHalf + vCore * ${glsl(EMBERS.halo)});
  gl_PointSize = vAlpha > 0.004 ? vSize : 0.0;
  gl_Position = projectionMatrix * mix(head, tail, min(1.0, 2.0 * vHalf / stretch) * 0.5);
}
`;

function shade(color: Color): string {
  return `vec3(${glsl(color.r)}, ${glsl(color.g)}, ${glsl(color.b)})`;
}

const FRAGMENT: string = `
varying vec2 vAlong;
varying float vHalf;
varying float vCore;
varying float vSize;
varying float vHeat;
varying float vAlpha;
void main() {
  vec2 spot = (gl_PointCoord - vec2(0.5)) * vSize;
  float along = dot(spot, vAlong);
  float share = clamp((along + vHalf) / max(0.001, 2.0 * vHalf), 0.0, 1.0);
  float width = vCore * mix(${glsl(EMBERS.tip)}, 1.0, smoothstep(0.0, ${glsl(EMBERS.nose)}, share)) * (1.0 - 0.5 * smoothstep(${glsl(EMBERS.nose)}, 1.0, share));
  float away = length(spot - vAlong * clamp(along, -vHalf, vHalf));
  float body = (1.0 - smoothstep(width * 0.4, width + 0.5, away)) * share * share;
  float ring = clamp(1.0 - length(spot - vAlong * vHalf) / (vCore * ${glsl(EMBERS.halo)}), 0.0, 1.0);
  float halo = ring * ring * ${glsl(EMBERS.haloGain)};
  float heat = clamp(vHeat * (0.35 + 0.65 * share), 0.0, 1.0);
  vec3 tone = mix(${shade(new Color(EMBERS.cold))}, ${shade(new Color(EMBERS.color))}, smoothstep(0.0, 0.5, heat));
  tone = mix(tone, ${shade(new Color(EMBERS.hot))}, smoothstep(0.55, 1.0, heat) * body);
  float light = (body + halo) * vAlpha;
  gl_FragColor = vec4(tone * ${glsl(EMBERS.glow)} * light, light);
}
`;

export function emberSeeds(count: number, random: () => number): Float32Array {
  const seeds: Float32Array = new Float32Array(count * 4);
  for (let index: number = 0; index < seeds.length; index += 1) seeds[index] = random();
  return seeds;
}

export function createEmbers(density: number, random: () => number = Math.random): Embers {
  const count: number = emberCount(density);
  if (count === 0) return { points: null, update(): void {}, fit(): void {}, dispose(): void {} };
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(emberSeeds(count, random), 4));
  const time: IUniform<number> = { value: 0 };
  const focus: IUniform<Vector3> = { value: new Vector3() };
  const halfHeight: IUniform<number> = { value: 1 };
  const viewport: Vector4 = new Vector4();
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: time, uFocus: focus, uHalfHeight: halfHeight },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points: Points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 9;
  const fit = (pictureHeight: number): void => {
    halfHeight.value = pictureHeight * 0.5;
  };
  points.onBeforeRender = (renderer: WebGLRenderer): void => fit(renderer.getCurrentViewport(viewport).w);
  return {
    points,
    update(now: number, x: number, y: number, z: number): void {
      time.value = now;
      focus.value.set(x, y, z);
    },
    fit,
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
