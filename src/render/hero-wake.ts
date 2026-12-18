import { AdditiveBlending, Color, DoubleSide, InstancedMesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import type { Object3D } from 'three';
import type { World } from '../../sim/world/types.ts';
import { floorUp } from './terrain-lift.ts';

const WAKE = {
  strands: 5,
  clouds: 6,
  segments: 56,
  gold: 0xffbd54,
  mist: 0x93d5ee,
  ascent: 2.25,
  sustain: 0.66,
  pulseRise: 8,
  follow: 5,
  trail: 1.65,
  snap: 5,
  order: 8,
} as const;

const VERTEX: string = `
uniform float clock;
uniform float pulse;
uniform vec2 trail;
varying vec2 st;
varying float energy;
varying float cloud;
void main() {
  float id = float(gl_InstanceID);
  st = uv;
  cloud = step(${WAKE.strands}.0, id);
  float phase = id * 2.4;
  vec3 p;
  if (cloud > 0.5) {
    float age = fract(clock * 0.78 + id / ${WAKE.clouds}.0);
    float a = phase + clock * 1.45;
    float reach = 0.44 + 0.26 * sin(age * 3.14);
    p = vec3(cos(a) * reach, 0.17 + age * 1.34, sin(a) * reach);
    p.xz += trail * age;
    float drift = min(1.0, length(trail));
    energy = sin(age * 3.14159) * (0.12 + 0.21 * drift + 0.06 * pulse);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    view.xy += position.xy * vec2(1.56, 1.06) * (0.65 + age);
    gl_Position = projectionMatrix * view;
  } else {
    float u = uv.x;
    float a = phase + clock * 4.1 - u * (3.7 + id * 0.44);
    float lift = id < 2.0 ? 0.0 : 1.0;
    float reach = 0.94 + 0.12 * sin(a * 2.0 + phase) - lift * 0.19 * (1.0 - u);
    float h = 0.13 + 0.045 * sin(a * 3.0) + lift * (0.17 + (1.0-u) * 1.55 + 0.24 * sin(a + phase));
    p = vec3(cos(a) * reach, h, sin(a) * reach);
    p.y += position.y * (0.35 + 0.24 * lift);
    p.xz += position.y * p.xz * 0.23 + trail * u * 0.22;
    energy = pulse * smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.2, 1.0, u));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
}
`;

const FRAGMENT: string = `
uniform float clock;
uniform vec3 tint;
uniform vec3 mist;
varying vec2 st;
varying float energy;
varying float cloud;
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+1.0), f.x), f.y);
}
void main() {
  vec2 q = st * 2.0 - 1.0;
  vec2 p = st * vec2(7.0, 4.0) - vec2(clock * 0.65, clock);
  float flow = noise(p + 1.8 * noise(p * 0.63 + clock * 0.52));
  float grain = noise(p * 2.8 + flow);
  if (cloud > 0.5) {
    float veil = (1.0 - smoothstep(0.05, 1.0, dot(q,q))) * smoothstep(0.23, 0.85, flow * 0.74 + grain * 0.26);
    gl_FragColor = vec4(mist, energy * veil);
  } else {
    float d = abs(q.y + (flow - 0.5) * 0.38);
    float thread = 1.0 - smoothstep(0.0, 0.105, d);
    float halo = 1.0 - smoothstep(0.0, 0.8, d);
    float sparks = smoothstep(0.78, 0.96, grain) * halo;
    gl_FragColor = vec4(tint * (0.46 * halo * halo + 2.8 * thread + 1.8 * sparks) + vec3(0.55 * thread), energy * (0.28 + flow));
  }
}
`;

export interface HeroWake {
  ascend(): void;
  clear(): void;
  update(dt: number, world: World): void;
}

export function createHeroWake(parent: Object3D): HeroWake {
  const clock = { value: 0 };
  const pulse = { value: 0 };
  const trail: Vector2 = new Vector2();
  const material: ShaderMaterial = new ShaderMaterial({
    uniforms: { clock, pulse, trail: { value: trail }, tint: { value: new Color(WAKE.gold) }, mist: { value: new Color(WAKE.mist) } },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  material.forceSinglePass = true;
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1, WAKE.segments), material, WAKE.strands + WAKE.clouds);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = WAKE.order;
  parent.add(mesh);
  let remaining: number = 0;
  function clear(): void {
    mesh.visible = false;
    remaining = 0;
    trail.set(0, 0);
  }
  return {
    clear,
    ascend(): void {
      remaining = WAKE.ascent;
    },
    update(dt: number, world: World): void {
      if (!world.player.alive) {
        clear();
        return;
      }
      remaining = Math.max(0, remaining - dt);
      let hearth: boolean = false;
      let mist: boolean = false;
      for (const area of world.areas) {
        if (area.ownerId !== world.player.id || area.timeLeft <= 0) continue;
        if (area.skill.id === 'hearth_aura') hearth = true;
        if (area.skill.id === 'held_breath') mist = true;
      }
      if (!hearth && !mist && remaining === 0) {
        clear();
        return;
      }
      mesh.count = mist ? WAKE.strands + WAKE.clouds : WAKE.strands;
      const { x, z } = world.player.pos;
      if (mesh.visible) {
        const dx: number = mesh.position.x - x;
        const dz: number = mesh.position.z - z;
        if (Math.hypot(dx, dz) > WAKE.snap) trail.set(0, 0);
        else trail.set(trail.x + dx, trail.y + dz).multiplyScalar(Math.exp(-WAKE.follow * dt)).clampLength(0, WAKE.trail);
      }
      mesh.visible = true;
      mesh.position.set(x, floorUp(x, 0, z), z);
      clock.value += dt;
      const age: number = 1 - remaining / WAKE.ascent;
      const ascent: number = Math.min(1, age * WAKE.pulseRise) * (1 - age * age);
      pulse.value = Math.max(ascent, hearth ? WAKE.sustain : 0);
    },
  };
}
