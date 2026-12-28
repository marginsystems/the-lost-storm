import type { IUniform, Matrix4 } from 'three';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, NormalBlending, ShaderMaterial } from 'three';
import type { BladeFrame, BladePath } from './blade-path.ts';
import { FLAME_FRAGMENT, FLAME_VERTEX } from './spin-flame.ts';
import { BLADE_PATH } from './blade-path.ts';

export const BLADE_TRAIL = {
  rows: 5,
  diffusion: 6,
  inner: 0.02,
  outer: 1.2,
  outerHeavy: 1.34,
  span: 0.6,
  spanHeavy: 0.8,
  lag: 0.012,
  lagHeavy: 0.04,
  drain: 0.18,
  drainHeavy: 0.24,
  released: 0.07,
  cooling: 0.167,
  part: 0.028,
  point: 0.19,
  glow: 0.78,
  glowHeavy: 1.19,
  heat: 1.63,
  heatHeavy: 2.18,
  whiten: 0.33,
  front: 0.13,
  taper: 0.058,
  cover: 0.36,
  second: 0.45,
  secondIn: 0.8,
  secondThin: 0.7,
  coreWide: 0.022,
  coreThin: 0.009,
  gilt: 0xffad51,
  silverFrom: 0.33,
  silverTo: 0.69,
  inlayCount: 16,
  inlayWidth: 0.009,
  order: 8,
} as const;

const GILT: Color = new Color(BLADE_TRAIL.gilt);

export function bladeTint(base: Color, out: Color): void {
  const peak: number = Math.max(base.r, base.g, base.b, Number.EPSILON);
  const silver: number = Math.min(base.r, base.g, base.b) / peak;
  out.copy(base).lerp(GILT, smooth((silver - BLADE_TRAIL.silverFrom) / (BLADE_TRAIL.silverTo - BLADE_TRAIL.silverFrom)));
  out.multiplyScalar(peak / Math.max(out.r, out.g, out.b, Number.EPSILON));
}

const VERTEX: string = `
attribute vec2 blade;
varying vec2 vBlade;
void main() {
  vBlade = blade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT: string = `
uniform vec3 uColor;
uniform float uHead;
uniform float uTail;
uniform float uEdge;
uniform float uDrain;
uniform float uPart;
uniform float uGlow;
uniform float uHeat;
uniform float uSeed;
varying vec2 vBlade;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float span = max(uHead - uTail, 0.0001);
  float age = clamp((uHead - vBlade.x) / span, 0.0, 1.0);
  float drawn = 1.0 - smoothstep(uHead - 0.002, uHead + 0.004, vBlade.x);
  float closing = 1.0 - smoothstep(0.5, 1.0, age);
  float left = uPart * (1.0 - smoothstep(0.0, ${BLADE_TRAIL.point.toFixed(2)}, uHead - vBlade.x));
  float inner = mix(0.1, uEdge - 0.05, max(pow(age, 0.62), left));
  float outer = mix(1.0, uEdge + 0.04, max(sqrt(age), left));
  float v = vBlade.y;
  float share = clamp((v - inner) / max(uEdge - inner, 0.001), 0.0, 1.0);
  float body = share * share * (2.0 - share) * (1.0 - smoothstep(uEdge, outer, v));
  float streak = noise(vec2(vBlade.x * 4.0 + uSeed, v * 24.0)) * 0.6 + noise(vec2(vBlade.x * 9.0 - uSeed, v * 52.0)) * 0.4;
  float worn = max(age * 0.55, uDrain * 0.95);
  float whole = smoothstep(worn - 0.2, worn + 0.16, streak);
  float pixel = max(fwidth(v), 0.0001);
  float width = max(pixel * 0.7, mix(${BLADE_TRAIL.coreWide.toFixed(3)}, ${BLADE_TRAIL.coreThin.toFixed(3)}, max(max(age, uDrain), left)));
  float off = (v - uEdge) / width;
  float core = exp(-off * off) * (1.0 - age * 0.75) * (1.0 - uDrain);
  float front = exp(-(uHead - vBlade.x) * 11.0) * (1.0 - uDrain) * smoothstep(0.0, uEdge, v) * (1.0 - smoothstep(uEdge, 1.0, v));
  float cloth = body * whole * (0.08 + 0.78 * streak * streak) * (1.0 - age * 0.45);
  float behind = (v - mix(uEdge * ${BLADE_TRAIL.secondIn.toFixed(2)}, uEdge - 0.02, max(age, left))) / (width * ${BLADE_TRAIL.secondThin.toFixed(2)});
  float second = exp(-behind * behind) * (1.0 - age) * (1.0 - uDrain) * whole * ${BLADE_TRAIL.second.toFixed(2)};
  float hollow = abs(v - uEdge);
  float nib = min(span * 0.33, ${BLADE_TRAIL.taper.toFixed(3)}) * (0.22 + smoothstep(0.0, 0.19, hollow));
  float lip = smoothstep(-0.001, nib + 0.001, uHead - vBlade.x);
  float shown = drawn * closing * lip * (1.0 - left);
  float cell = vBlade.x * ${BLADE_TRAIL.inlayCount.toFixed(1)};
  float facet = abs(fract(cell) - 0.5);
  float tip = (1.0 - age) * (1.0 - left);
  float notch = abs(v - uEdge + (0.076 + facet * 0.16) * tip);
  float bevel = 1.0 - smoothstep(0.0, max(pixel * 1.6, ${BLADE_TRAIL.inlayWidth.toFixed(3)} * 2.0), notch);
  bevel *= smoothstep(0.22, 0.65, streak) * (1.0 - smoothstep(0.18, 0.46, fwidth(cell))) * tip * (1.0 - uDrain);
  vec3 hot = mix(uColor, vec3(1.0), ${BLADE_TRAIL.whiten.toFixed(2)});
  vec3 light = uColor * uColor * cloth * uGlow + (hot * (core + front * ${BLADE_TRAIL.front.toFixed(2)}) + uColor * (second + bevel * 0.47)) * uHeat;
  float cover = clamp(cloth * 0.8 + core, 0.0, 1.0) * ${BLADE_TRAIL.cover.toFixed(2)};
  gl_FragColor = vec4(light * shown, cover * shown * min(1.0, uGlow / ${BLADE_TRAIL.glow.toFixed(2)}));
}
`;

export interface BladeStrike {
  readonly path: BladePath;
  readonly color: Color;
  readonly weight: number;
}

export interface BladeTrail {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  start(strike: BladeStrike): void;
  trace(frames: readonly BladeFrame[], head?: number): void;
  spin(path: BladePath, tint: Color, strength: number, reached: number, time?: number): void;
  follow(place: Matrix4): void;
  step(dt: number, head: number): void;
  release(): void;
  clear(): void;
  live(): boolean;
  head(): number;
  dispose(): void;
}

interface TrailState {
  live: boolean;
  parted: boolean;
  head: number;
  since: number;
  span: number;
  lag: number;
  drain: number;
}

function smooth(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

function mixed(light: number, heavy: number, weight: number): number {
  return light + (heavy - light) * weight;
}

export function tailShare(since: number, lag: number, drain: number): number {
  return smooth((since - lag) / drain);
}

function stripGeometry(): BufferGeometry {
  const across: number = BLADE_TRAIL.rows;
  const along: number = BLADE_PATH.segments;
  const share: Float32Array = new Float32Array((along + 1) * across * 2);
  const indices: number[] = [];
  for (let segment: number = 0; segment <= along; segment += 1) {
    for (let row: number = 0; row < across; row += 1) {
      const at: number = segment * across + row;
      share[at * 2] = segment / along;
      share[at * 2 + 1] = row / (across - 1);
      if (segment < along && row + 1 < across) indices.push(at, at + 1, at + across, at + 1, at + across + 1, at + across);
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array((along + 1) * across * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('blade', new BufferAttribute(share, 2));
  geometry.setIndex(indices);
  return geometry;
}

function roundWake(geometry: BufferGeometry, head: number): void {
  const points = geometry.getAttribute('position');
  const across: number = BLADE_TRAIL.rows;
  const end: number = Math.floor(head * BLADE_PATH.segments) * across;
  for (let pass: number = 0; pass < BLADE_TRAIL.diffusion; pass++) {
    for (let start: number = 0; start < across; start++) {
      let u: number = points.getX(start);
      let v: number = points.getY(start);
      let w: number = points.getZ(start);
      for (let i: number = start + across; i < end; i += across) {
        const x: number = points.getX(i);
        const y: number = points.getY(i);
        const z: number = points.getZ(i);
        points.setXYZ(i, (u + 2 * x + points.getX(i + across)) / 4, (v + 2 * y + points.getY(i + across)) / 4, (w + 2 * z + points.getZ(i + across)) / 4);
        u = x;
        v = y;
        w = z;
      }
    }
  }
}

function layStrip(geometry: BufferGeometry, frames: readonly BladeFrame[], reach: number): void {
  const positions = geometry.getAttribute('position');
  const across: number = BLADE_TRAIL.rows;
  frames.forEach((frame: BladeFrame, segment: number): void => {
    for (let row: number = 0; row < across; row += 1) {
      const share: number = BLADE_TRAIL.inner + ((reach - BLADE_TRAIL.inner) * row) / (across - 1);
      positions.setXYZ(segment * across + row, frame.hilt.x + (frame.tip.x - frame.hilt.x) * share, frame.hilt.y + (frame.tip.y - frame.hilt.y) * share, frame.hilt.z + (frame.tip.z - frame.hilt.z) * share);
    }
  });
  positions.needsUpdate = true;
}

export function createBladeTrail(seed: () => number = Math.random, burning: boolean = false): BladeTrail {
  const color: IUniform<Color> = { value: new Color() };
  const head: IUniform<number> = { value: 0 };
  const tail: IUniform<number> = { value: 0 };
  const edge: IUniform<number> = { value: 1 };
  const drained: IUniform<number> = { value: 0 };
  const parted: IUniform<number> = { value: 0 };
  const glow: IUniform<number> = { value: BLADE_TRAIL.glow };
  const heat: IUniform<number> = { value: BLADE_TRAIL.heat };
  const flow: IUniform<number> = { value: 0 };
  const grain: IUniform<number> = { value: 0 };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: burning ? FLAME_VERTEX : VERTEX,
    fragmentShader: burning ? FLAME_FRAGMENT : FRAGMENT,
    uniforms: { uFireTime: flow, uColor: color, uHead: head, uTail: tail, uEdge: edge, uDrain: drained, uPart: parted, uGlow: glow, uHeat: heat, uSeed: grain },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: NormalBlending,
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(stripGeometry(), material);
  mesh.renderOrder = BLADE_TRAIL.order;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  const state: TrailState = { live: false, parted: false, head: 0, since: 0, span: BLADE_TRAIL.span, lag: BLADE_TRAIL.lag, drain: BLADE_TRAIL.drain };
  let reach: number = BLADE_TRAIL.outer;
  const clear = (): void => {
    state.live = false;
    mesh.visible = false;
  };
  return {
    mesh,
    start(strike: BladeStrike): void {
      reach = mixed(BLADE_TRAIL.outer, BLADE_TRAIL.outerHeavy, strike.weight);
      layStrip(mesh.geometry, strike.path.frames, reach);
      color.value.copy(strike.color);
      edge.value = (1 - BLADE_TRAIL.inner) / (reach - BLADE_TRAIL.inner);
      glow.value = mixed(BLADE_TRAIL.glow, BLADE_TRAIL.glowHeavy, strike.weight);
      heat.value = mixed(BLADE_TRAIL.heat, BLADE_TRAIL.heatHeavy, strike.weight);
      grain.value = seed() * 40;
      head.value = 0;
      tail.value = 0;
      drained.value = 0;
      parted.value = 0;
      state.live = true;
      state.parted = false;
      state.head = 0;
      state.since = 0;
      state.span = mixed(BLADE_TRAIL.span, BLADE_TRAIL.spanHeavy, strike.weight);
      state.lag = mixed(BLADE_TRAIL.lag, BLADE_TRAIL.lagHeavy, strike.weight);
      state.drain = mixed(BLADE_TRAIL.drain, BLADE_TRAIL.drainHeavy, strike.weight);
      mesh.visible = false;
    },
    spin(path: BladePath, tint: Color, strength: number, reached: number, time: number = 0): void {
      flow.value = time;
      layStrip(mesh.geometry, path.frames, BLADE_TRAIL.outer);
      bladeTint(tint, color.value);
      edge.value = (1 - BLADE_TRAIL.inner) / (BLADE_TRAIL.outer - BLADE_TRAIL.inner);
      glow.value = BLADE_TRAIL.glow * strength;
      heat.value = BLADE_TRAIL.heat * strength;
      head.value = state.head = reached;
      tail.value = drained.value = parted.value = state.since = 0;
      state.span = reached;
      state.parted = false;
      state.live = mesh.visible = true;
    },
    follow(place: Matrix4): void {
      mesh.matrix.copy(place);
      mesh.matrixWorldNeedsUpdate = true;
    },
    trace(frames: readonly BladeFrame[], at: number = 0): void {
      layStrip(mesh.geometry, frames, reach);
      if (at > 0) roundWake(mesh.geometry, Math.min(1, at));
    },
    step(dt: number, reached: number): void {
      if (!state.live) return;
      if (burning) flow.value += dt;
      if (!state.parted) state.head = Math.max(state.head, reached);
      if (state.head <= 0) return;
      if (state.parted || state.head >= 1) state.since += dt;
      const gone: number = tailShare(state.since, state.lag, state.drain);
      head.value = state.head;
      const behind: number = Math.max(0, state.head - state.span);
      tail.value = behind + gone * (state.head - behind);
      drained.value = gone;
      parted.value = smooth(state.since / BLADE_TRAIL.part);
      mesh.visible = gone < 1;
      if (gone >= 1) clear();
    },
    release(): void {
      if (!state.live) return;
      if (state.head <= 0) {
        clear();
        return;
      }
      if (state.head >= 1) return;
      state.parted = true;
      state.lag = 0;
      state.drain = burning ? BLADE_TRAIL.cooling : BLADE_TRAIL.released;
    },
    clear,
    live: (): boolean => state.live,
    head: (): number => state.head,
    dispose(): void {
      clear();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

export function bladeTrailKeeper(color: Color, burning: boolean = false): Mesh {
  const { mesh } = createBladeTrail((): number => 0, burning);
  const tint: unknown = mesh.material.uniforms['uColor']?.value;
  if (tint instanceof Color) tint.copy(color);
  mesh.matrixAutoUpdate = true;
  mesh.visible = true;
  return mesh;
}
