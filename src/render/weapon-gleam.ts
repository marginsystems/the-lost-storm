import type { IUniform } from 'three';
import { AdditiveBlending, Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { Blade } from './blade-sampler.ts';
import { glsl } from './glsl.ts';

export const WEAPON_GLEAM = {
  wait: 0.14,
  sweep: 0.32,
  flareAt: 0.38,
  flareRise: 0.07,
  flareFall: 0.34,
  half: 0.46,
  before: 0.12,
  past: 0.46,
  toEye: 0.14,
  core: 0.012,
  glow: 0.042,
  band: 0.11,
  soft: 0.14,
  heat: 2.6,
  flare: 1.7,
  halo: 0.075,
  ray: 0.013,
  reach: 0.17,
  tint: 0xcfe2ff,
  order: 9,
} as const;

const VERTEX: string = `
uniform vec3 uHilt;
uniform vec3 uTip;
varying vec2 vAt;
varying float vLength;
void main() {
  vec3 along = uTip - uHilt;
  float span = max(length(along), 0.001);
  along /= span;
  vec3 eye = normalize(cameraPosition - mix(uHilt, uTip, 0.5));
  vec3 across = cross(along, eye);
  across /= max(length(across), 0.001);
  vAt = vec2(position.x * ${glsl(WEAPON_GLEAM.half * 2)}, mix(${glsl(-WEAPON_GLEAM.before)}, span + ${glsl(WEAPON_GLEAM.past)}, uv.y));
  vLength = span;
  vec3 place = uHilt + along * vAt.y + across * vAt.x + eye * ${glsl(WEAPON_GLEAM.toEye)};
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}
`;

const FRAGMENT: string = `
uniform vec3 uColor;
uniform float uSweep;
uniform float uFlare;
varying vec2 vAt;
varying float vLength;
void main() {
  float side = abs(vAt.x);
  float on = smoothstep(-0.04, 0.08, vAt.y / vLength) * (1.0 - smoothstep(0.96, 1.02, vAt.y / vLength));
  float gap = (vAt.y + ${glsl(WEAPON_GLEAM.band)} - uSweep * (vLength + ${glsl(WEAPON_GLEAM.band * 2)})) / ${glsl(WEAPON_GLEAM.band)};
  float thin = exp(-(side * side) / ${glsl(WEAPON_GLEAM.core * WEAPON_GLEAM.core)});
  float wide = exp(-(side * side) / ${glsl(WEAPON_GLEAM.glow * WEAPON_GLEAM.glow)});
  float run = exp(-gap * gap) * on * (thin + wide * ${glsl(WEAPON_GLEAM.soft)});
  vec2 off = vec2(side, abs(vAt.y - vLength));
  float star = exp(-off.x / ${glsl(WEAPON_GLEAM.ray)} - off.y / ${glsl(WEAPON_GLEAM.reach)}) + exp(-off.y / ${glsl(WEAPON_GLEAM.ray)} - off.x / ${glsl(WEAPON_GLEAM.reach)});
  star += 0.16 * exp(-dot(off, off) / ${glsl(WEAPON_GLEAM.halo * WEAPON_GLEAM.halo)});
  float edge = (1.0 - smoothstep(0.55, 1.0, side / ${glsl(WEAPON_GLEAM.half)})) * (1.0 - smoothstep(0.55, 1.0, (vAt.y - vLength) / ${glsl(WEAPON_GLEAM.past)}));
  vec3 light = mix(uColor, vec3(1.0), 0.6 * thin) * run * ${glsl(WEAPON_GLEAM.heat)} + mix(uColor, vec3(1.0), 0.5) * star * uFlare * ${glsl(WEAPON_GLEAM.flare)};
  vec3 glow = light * edge;
  gl_FragColor = vec4(glow, clamp(max(glow.r, max(glow.g, glow.b)), 0.0, 1.0));
}
`;

export interface WeaponGleam {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  start(blade: Blade): void;
  step(dt: number): void;
  signal(blade: Blade, color: Color, progress: number): void;
  clear(): void;
  dispose(): void;
}

function smooth(share: number): number {
  const t: number = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
}

export function sweepShare(clock: number): number {
  return smooth((clock - WEAPON_GLEAM.wait) / WEAPON_GLEAM.sweep);
}

export function flareShare(clock: number): number {
  const since: number = clock - WEAPON_GLEAM.flareAt;
  return smooth(since / WEAPON_GLEAM.flareRise) * (1 - smooth((since - WEAPON_GLEAM.flareRise) / WEAPON_GLEAM.flareFall));
}

export function gleamTime(): number {
  return WEAPON_GLEAM.flareAt + WEAPON_GLEAM.flareRise + WEAPON_GLEAM.flareFall;
}

export function createWeaponGleam(): WeaponGleam {
  const hilt: IUniform<Vector3> = { value: new Vector3() };
  const tip: IUniform<Vector3> = { value: new Vector3(0, 1, 0) };
  const sweep: IUniform<number> = { value: 0 };
  const flare: IUniform<number> = { value: 0 };
  const tint: Color = new Color(WEAPON_GLEAM.tint);
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uHilt: hilt, uTip: tip, uColor: { value: tint }, uSweep: sweep, uFlare: flare },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    premultipliedAlpha: true,
    blending: AdditiveBlending,
  });
  const mesh: Mesh<PlaneGeometry, ShaderMaterial> = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = WEAPON_GLEAM.order;
  mesh.visible = false;
  let shown: Blade | null = null;
  let clock: number = 0;
  const clear = (): void => {
    shown = null;
    mesh.visible = false;
  };
  const place = (blade: Blade, time: number): void => {
    mesh.visible = time >= WEAPON_GLEAM.wait && time < gleamTime() && blade.holder.parent !== null;
    if (!mesh.visible) return;
    sweep.value = sweepShare(time);
    flare.value = flareShare(time);
    blade.holder.updateWorldMatrix(true, false);
    hilt.value.copy(blade.hilt).applyMatrix4(blade.holder.matrixWorld);
    tip.value.copy(blade.tip).applyMatrix4(blade.holder.matrixWorld);
  };
  return {
    mesh,
    start(blade: Blade): void {
      tint.setHex(WEAPON_GLEAM.tint);
      shown = blade;
      clock = 0;
      mesh.visible = false;
    },
    step(dt: number): void {
      if (shown === null) return;
      clock += dt;
      if (clock >= gleamTime() || shown.holder.parent === null) {
        clear();
        return;
      }
      place(shown, clock);
    },
    signal(blade: Blade, color: Color, progress: number): void {
      tint.copy(color);
      place(blade, progress * gleamTime());
    },
    clear,
    dispose(): void {
      clear();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

export function weaponGleamKeeper(): Mesh {
  const { mesh } = createWeaponGleam();
  mesh.visible = true;
  return mesh;
}
