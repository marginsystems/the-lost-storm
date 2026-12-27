import { BufferAttribute, Box3, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, UniformsLib, UniformsUtils, Vector2 } from 'three';
import type { IUniform, Vector3 } from 'three';

const SMOKE = {
  wisps: 12,
  cullMargin: 9,
  base: '#91817e',
  cloud: '#7a8290',
  steam: '#9fb3b6',
  steamPhaseX: 0.372,
  steamPhaseZ: 0.419,
} as const;

export interface CampSmoke {
  readonly mesh: Mesh;
  update(time: number, wind: Readonly<Vector2>, density: number): void;
  dispose(): void;
}

const VERTEX: string = `
#include <fog_pars_vertex>
attribute vec3 aFire;
attribute vec4 aWisp;
uniform vec2 uWind;
uniform float uTime;
uniform float uDensity;
varying vec2 vWisp;
varying vec3 vShape;
varying float vSteam;
void main() {
  vSteam = aWisp.w;
  float age = fract(uTime / (3.2 + aWisp.z * 0.8 - 0.75 * vSteam) + aWisp.x);
  float curl = sin(age * 5.2 + aWisp.y * 6.2831853 + uTime * 0.65);
  vec2 crosswind = vec2(-uWind.y, uWind.x);
  vec2 drift = uWind * (age * age * 0.83 + age * 0.12) + crosswind * (curl * age * 0.13);
  vec3 lift = vec3(drift.x, 0.22 + age * (2.2 + aWisp.z * 0.65), drift.y);
  float breath = 0.5 + 0.5 * sin(1.36 * uTime + aFire.x * 3.1 - aFire.z);
  lift.xz *= 1.0 + vSteam * 0.38;
  lift.y *= mix(1.0, 0.39 + 0.28 * breath, vSteam);
  vec4 mvPosition = modelViewMatrix * vec4(aFire + lift, 1.0);
  float size = (0.48 + age * 1.7) * (0.8 + aWisp.z * 0.4);
  size *= mix(1.0, 0.64 + age * 0.36, vSteam);
  float turn = aWisp.y * 6.2831853 + curl * 0.35;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  mvPosition.xy += spin * (position.xy * vec2(1.0, 0.82)) * size;
  vWisp = position.xy;
  float fade = smoothstep(0.0, 0.16, age) * (1.0 - smoothstep(0.38, 1.0, age));
  vShape = vec3(age, fade * uDensity * (0.16 + aWisp.z * 0.05), aWisp.y);
  vShape.y *= mix(1.0, 0.38 + breath * 0.55, vSteam);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT: string = `
#include <fog_pars_fragment>
uniform vec3 uBase;
uniform vec3 uCloud;
uniform vec3 uSteam;
varying vec2 vWisp;
varying vec3 vShape;
varying float vSteam;
void main() {
  vec2 p = vWisp;
  p += vec2(sin(p.y * 7.0 + vShape.z * 8.0), cos(p.x * 6.0 + vShape.z * 11.0)) * 0.12;
  float soft = 1.0 - smoothstep(0.05, 0.86, length(p));
  float edge = 1.0 - smoothstep(0.72, 1.0, length(vWisp));
  float grain = 0.83 + sin((p.x + p.y) * 7.4 + vShape.z * 12.0) * 0.17;
  vec3 tint = mix(mix(uBase, uCloud, vShape.x), uSteam, vSteam);
  gl_FragColor = vec4(tint, soft * edge * grain * vShape.y);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function createCampSmoke(fires: readonly Vector3[], vents: readonly Vector3[] = []): CampSmoke | null {
  if (fires.length + vents.length === 0) return null;
  const geometry: InstancedBufferGeometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  const points: number[] = [];
  const wisps: number[] = [];
  const bounds: Box3 = new Box3();
  const emit = (fire: Vector3, steam: number): void => {
    bounds.expandByPoint(fire);
    const offset: number = (fire.x * SMOKE.steamPhaseX + fire.z * SMOKE.steamPhaseZ) * steam;
    for (let index: number = 0; index < SMOKE.wisps; index += 1) {
      points.push(fire.x, fire.y, fire.z);
      wisps.push(index / SMOKE.wisps + offset, (index * 0.61803398875) % 1, (index * 0.75487766625) % 1, steam);
    }
  };
  for (const fire of fires) emit(fire, 0);
  for (const vent of vents) emit(vent, 1);
  geometry.setAttribute('aFire', new InstancedBufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('aWisp', new InstancedBufferAttribute(new Float32Array(wisps), 4));
  geometry.instanceCount = (fires.length + vents.length) * SMOKE.wisps;
  geometry.boundingSphere = bounds.expandByScalar(SMOKE.cullMargin).getBoundingSphere(new Sphere());

  const clock: IUniform<number> = { value: 0 };
  const air: IUniform<Vector2> = { value: new Vector2() };
  const strength: IUniform<number> = { value: 1 };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: clock, uWind: air, uDensity: strength, uBase: { value: new Color(SMOKE.base) }, uCloud: { value: new Color(SMOKE.cloud) }, uSteam: { value: new Color(SMOKE.steam) } },
    fog: true,
    transparent: true,
    depthWrite: false,
  });
  const mesh: Mesh = new Mesh(geometry, material);
  return {
    mesh,
    update(time: number, wind: Readonly<Vector2>, density: number): void {
      clock.value = time;
      air.value.set(wind.x, wind.y);
      strength.value = density;
      mesh.visible = density > 0;
    },
    dispose(): void {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
