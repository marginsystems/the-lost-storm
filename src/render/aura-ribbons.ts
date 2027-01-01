import type { IUniform, Object3D } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, PointLight, Points, ShaderMaterial, Vector3 } from 'three';
import { areaOf } from '../../sim/world/areas.ts';
import type { VfxLightning } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import type { AuraFront } from './aura-front.ts';
import { AURA_FRONT, createAuraFront } from './aura-front.ts';
import type { EffectKit } from './effect-kit.ts';
import type { AddTransient } from './effects-transients.ts';
import { EMBER_FLIGHT } from './fire-embers.ts';
import { skipRainMirror } from './rain-mirror.ts';
import type { Spray } from './spark-spray.ts';
import { floorUp } from './terrain-lift.ts';
import { glsl } from './glsl.ts';

export const AURA_RIBBONS = {
  ribbons: 7,
  segments: 56,
  radius: 0.95,
  radiusSpread: 0.4,
  narrowing: 0.42,
  height: 2.35,
  heightSpread: 0.35,
  turns: 1.15,
  spin: 1.35,
  sweepRate: 0.62,
  sweepSpread: 0.5,
  tail: 0.55,
  width: 0.1,
  leastWidth: 0.0022,
  flare: 0.11,
  flareRate: 2.3,
  coreGain: 2.6,
  hotTint: 0xfff1c8,
  hotShare: 0.45,
  embers: 150,
  emberReach: 1.55,
  emberSize: 0.16,
  emberTwinkleRate: 5.5,
  emberOrbit: 0.18,
  emberGain: 3.4,
  sparks: 44,
  sparkReach: 0.9,
  sparkRise: 2.8,
  sparkRiseRate: 0.42,
  sparkSpin: 1.1,
  sparkSize: 0.15,
  sparkGain: 3.6,
  pointScale: 540,
  sustain: 0.85,
  surge: 0.8,
  surgeDecay: 1.5,
  fadeRate: 3.5,
  goneBelow: 0.004,
  fadeOut: 0.35,
  lightIntensity: 8,
  lightHeight: 2.1,
  lightRange: 7,
  lightDecay: 1.8,
  lightFlickerRate: 7.0,
  lightFlickerDepth: 0.12,
  onsetSparks: 26,
  emberRate: 14,
  emberHeight: 0.3,
  emberSpread: 0.95,
  onsetLight: 30,
  refreshSurge: 0.85,
  crawlForks: 6,
  crawlReach: 1.15,
} as const;

const CRAWL: VfxLightning = { forks: 2, glow: 0.7, afterglow: 0.34, jitter: 0.9, width: 1.15, core: 0.75 };

export const AURA_RIBBON_VERTEX: string = `
attribute vec2 strip;
attribute vec4 seed;
uniform float uTime;
uniform vec3 uCentre;
uniform float uStrength;
varying float vAcross;
varying float vAlpha;
varying float vHeat;
void main() {
  float u = strip.x;
  float rate = ${glsl(AURA_RIBBONS.sweepRate)} * (1.0 - ${glsl(AURA_RIBBONS.sweepSpread)} * 0.5 + seed.w * ${glsl(AURA_RIBBONS.sweepSpread)});
  float sweep = fract(seed.y + uTime * rate) * (1.0 + ${glsl(AURA_RIBBONS.tail)});
  float behind = sweep - u;
  float headEdge = smoothstep(-0.02, 0.06, behind);
  float tailEdge = 1.0 - smoothstep(${glsl(AURA_RIBBONS.tail * 0.35)}, ${glsl(AURA_RIBBONS.tail)}, behind);
  float ends = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.82, 1.0, u));
  float streak = headEdge * tailEdge * ends;
  float turn = seed.x * 6.2832 + u * ${glsl(AURA_RIBBONS.turns)} * 6.2832 + uTime * ${glsl(AURA_RIBBONS.spin)} * (0.75 + seed.z * 0.5);
  float flare = ${glsl(AURA_RIBBONS.flare)} * sin(u * 9.0 + uTime * ${glsl(AURA_RIBBONS.flareRate)} + seed.x * 17.0);
  float reach = ${glsl(AURA_RIBBONS.radius)} * (1.0 - ${glsl(AURA_RIBBONS.radiusSpread)} * 0.5 + seed.z * ${glsl(AURA_RIBBONS.radiusSpread)}) * (1.0 - ${glsl(AURA_RIBBONS.narrowing)} * u) + flare;
  float tall = ${glsl(AURA_RIBBONS.height)} * (1.0 - ${glsl(AURA_RIBBONS.heightSpread)} * 0.5 + seed.w * ${glsl(AURA_RIBBONS.heightSpread)});
  vec3 radial = vec3(cos(turn), 0.0, sin(turn));
  vec3 along = normalize(vec3(-sin(turn) * reach * 6.2832 * ${glsl(AURA_RIBBONS.turns)}, tall, cos(turn) * reach * 6.2832 * ${glsl(AURA_RIBBONS.turns)}));
  float head = 1.0 - smoothstep(0.0, ${glsl(AURA_RIBBONS.tail)}, behind);
  float width = ${glsl(AURA_RIBBONS.width)} * (0.35 + 0.65 * head) * (0.6 + 0.4 * seed.w);
  vec3 spine = uCentre + radial * reach + vec3(0.0, 0.06 + u * tall, 0.0);
  vec3 toEye = cameraPosition - spine;
  float seen = max(width, length(toEye) * ${glsl(AURA_RIBBONS.leastWidth)});
  vec3 across = normalize(cross(along, toEye));
  vec3 at = spine + across * strip.y * seen;
  vAcross = strip.y;
  vAlpha = streak * uStrength * width / seen;
  vHeat = head;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}
`;

export const AURA_RIBBON_FRAGMENT: string = `
uniform vec3 uColor;
uniform vec3 uHot;
varying float vAcross;
varying float vAlpha;
varying float vHeat;
void main() {
  float edge = clamp(1.0 - abs(vAcross), 0.0, 1.0);
  float halo = edge * edge;
  float core = halo * halo * halo * halo;
  vec3 deep = uColor * uColor;
  vec3 tone = mix(deep, uHot, clamp(core * vHeat, 0.0, 1.0));
  float alpha = (halo * 0.55 + core * 0.8) * vAlpha;
  gl_FragColor = vec4(tone * alpha * ${glsl(AURA_RIBBONS.coreGain)} * (0.55 + 0.45 * vHeat), alpha);
}
`;

export const AURA_GLINT_VERTEX: string = `
attribute vec4 seed;
attribute float kind;
uniform float uTime;
uniform vec3 uCentre;
uniform float uScale;
uniform float uStrength;
varying float vAlpha;
varying float vHeat;
void main() {
  vec3 at;
  float alpha;
  float size;
  float heat;
  if (kind < 0.5) {
    float share = sqrt(seed.z);
    float turn = seed.x * 6.2832 + uTime * ${glsl(AURA_RIBBONS.emberOrbit)} * (0.5 + seed.w);
    float reach = share * ${glsl(AURA_RIBBONS.emberReach)};
    at = uCentre + vec3(cos(turn) * reach, 0.03 + seed.y * 0.06, sin(turn) * reach);
    float twinkle = 0.5 + 0.5 * sin(uTime * ${glsl(AURA_RIBBONS.emberTwinkleRate)} * (0.6 + seed.w * 0.8) + seed.y * 40.0);
    float fall = 1.0 - smoothstep(0.25, 1.0, share);
    alpha = fall * (0.25 + 0.75 * twinkle * twinkle) * ${glsl(AURA_RIBBONS.emberGain)};
    size = ${glsl(AURA_RIBBONS.emberSize)} * (0.5 + seed.w * 0.8);
    heat = twinkle;
  } else {
    float rise = fract(seed.y + uTime * ${glsl(AURA_RIBBONS.sparkRiseRate)} * (0.6 + seed.w * 0.8));
    float turn = seed.x * 6.2832 + uTime * ${glsl(AURA_RIBBONS.sparkSpin)} * (0.6 + seed.w * 0.8) + rise * 2.5;
    float reach = ${glsl(AURA_RIBBONS.sparkReach)} * (0.35 + 0.65 * seed.z) * (1.0 - rise * 0.45);
    at = uCentre + vec3(cos(turn) * reach, 0.1 + rise * ${glsl(AURA_RIBBONS.sparkRise)}, sin(turn) * reach);
    alpha = smoothstep(0.0, 0.12, rise) * (1.0 - smoothstep(0.5, 1.0, rise)) * ${glsl(AURA_RIBBONS.sparkGain)};
    size = ${glsl(AURA_RIBBONS.sparkSize)} * (0.55 + seed.w * 0.8) * (1.0 - rise * 0.5);
    heat = 1.0 - rise;
  }
  vAlpha = alpha * uStrength;
  vHeat = heat;
  vec4 view = modelViewMatrix * vec4(at, 1.0);
  gl_PointSize = size * uScale / max(0.1, -view.z);
  gl_Position = projectionMatrix * view;
}
`;

export const AURA_GLINT_FRAGMENT: string = `
uniform vec3 uColor;
uniform vec3 uHot;
varying float vAlpha;
varying float vHeat;
void main() {
  float dist = length(gl_PointCoord - vec2(0.5));
  float glow = clamp(1.0 - dist * 2.0, 0.0, 1.0);
  float core = glow * glow * glow;
  vec3 tone = mix(uColor * uColor, uHot, clamp(core * vHeat, 0.0, 1.0));
  float alpha = glow * glow * vAlpha;
  gl_FragColor = vec4(tone * alpha, alpha);
}
`;

export function auraSurge(age: number): number {
  return AURA_RIBBONS.sustain + AURA_RIBBONS.surge * Math.exp(-Math.max(0, age) * AURA_RIBBONS.surgeDecay);
}

export function isCasterAura(area: AreaState): boolean {
  const delivery = areaOf(area.skill);
  return delivery !== null && delivery.aura !== null && delivery.anchor === 'caster';
}

export interface AuraRibbons {
  readonly group: Group;
  readonly strength: number;
  setTarget(level: number): void;
  renew(): void;
  moveTo(x: number, z: number): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

interface RibbonUniforms {
  readonly [name: string]: IUniform<Color | Vector3 | number>;
  readonly uColor: IUniform<Color>;
  readonly uHot: IUniform<Color>;
  readonly uTime: IUniform<number>;
  readonly uCentre: IUniform<Vector3>;
  readonly uStrength: IUniform<number>;
}

interface GlintUniforms extends RibbonUniforms {
  readonly uScale: IUniform<number>;
}

function hotOf(color: Color): Color {
  return color.clone().lerp(new Color(AURA_RIBBONS.hotTint), AURA_RIBBONS.hotShare);
}

export function ribbonGeometry(random: () => number): BufferGeometry {
  const perRibbon: number = (AURA_RIBBONS.segments + 1) * 2;
  const count: number = AURA_RIBBONS.ribbons * perRibbon;
  const strip: Float32Array = new Float32Array(count * 2);
  const seeds: Float32Array = new Float32Array(count * 4);
  const index: number[] = [];
  for (let ribbon: number = 0; ribbon < AURA_RIBBONS.ribbons; ribbon += 1) {
    const seed: readonly number[] = [(ribbon + random() * 0.6) / AURA_RIBBONS.ribbons, random(), random(), random()];
    for (let step: number = 0; step <= AURA_RIBBONS.segments; step += 1) {
      for (let side: number = 0; side < 2; side += 1) {
        const vertex: number = ribbon * perRibbon + step * 2 + side;
        strip[vertex * 2] = step / AURA_RIBBONS.segments;
        strip[vertex * 2 + 1] = side === 0 ? -1 : 1;
        for (let part: number = 0; part < 4; part += 1) seeds[vertex * 4 + part] = seed[part] ?? 0;
      }
      if (step < AURA_RIBBONS.segments) {
        const base: number = ribbon * perRibbon + step * 2;
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('strip', new BufferAttribute(strip, 2));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
  geometry.setIndex(index);
  return geometry;
}

function createRibbons(color: Color, random: () => number): { readonly mesh: Mesh<BufferGeometry, ShaderMaterial>; readonly uniforms: RibbonUniforms } {
  const uniforms: RibbonUniforms = {
    uColor: { value: color.clone() },
    uHot: { value: hotOf(color) },
    uTime: { value: 0 },
    uCentre: { value: new Vector3() },
    uStrength: { value: 0 },
  };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: AURA_RIBBON_VERTEX,
    fragmentShader: AURA_RIBBON_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const mesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(ribbonGeometry(random), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return { mesh, uniforms };
}

function createGlints(color: Color, random: () => number, climbing: number = AURA_RIBBONS.sparks): { readonly points: Points<BufferGeometry, ShaderMaterial>; readonly uniforms: GlintUniforms } {
  const count: number = AURA_RIBBONS.embers + climbing;
  const seeds: Float32Array = new Float32Array(count * 4);
  const kinds: Float32Array = new Float32Array(count);
  for (let index: number = 0; index < seeds.length; index += 1) seeds[index] = random();
  for (let index: number = AURA_RIBBONS.embers; index < count; index += 1) kinds[index] = 1;
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
  geometry.setAttribute('kind', new BufferAttribute(kinds, 1));
  const uniforms: GlintUniforms = {
    uColor: { value: color.clone() },
    uHot: { value: hotOf(color) },
    uTime: { value: 0 },
    uCentre: { value: new Vector3() },
    uStrength: { value: 0 },
    uScale: { value: AURA_RIBBONS.pointScale },
  };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: AURA_GLINT_VERTEX,
    fragmentShader: AURA_GLINT_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points: Points<BufferGeometry, ShaderMaterial> = new Points(geometry, material);
  points.frustumCulled = false;
  skipRainMirror(points);
  points.renderOrder = 9;
  return { points, uniforms };
}

export function createAuraRibbons(color: Color, random: () => number = Math.random, fiery: boolean = false): AuraRibbons {
  const ribbons = createRibbons(color, random);
  const glints = createGlints(color, random, fiery ? 0 : AURA_RIBBONS.sparks);
  const group: Group = new Group();
  group.add(ribbons.mesh, glints.points);
  let target: number = 1;
  let level: number = 0;
  let age: number = 0;
  let atX: number = 0;
  let atZ: number = 0;

  return {
    group,
    get strength(): number {
      return level;
    },
    setTarget(next: number): void {
      target = Math.max(0, Math.min(1, next));
    },
    renew(): void {
      age = Math.min(age, -Math.log(AURA_RIBBONS.refreshSurge) / AURA_RIBBONS.surgeDecay);
    },
    moveTo(x: number, z: number): void {
      atX = x;
      atZ = z;
      const base: number = floorUp(x, 0, z);
      ribbons.uniforms.uCentre.value.set(x, base, z);
      glints.uniforms.uCentre.value.set(x, base, z);
    },
    update(dt: number, time: number): void {
      age += dt;
      level += (target - level) * Math.min(1, dt * AURA_RIBBONS.fadeRate);
      if (target === 0 && level < AURA_RIBBONS.goneBelow) level = 0;
      const shown: number = level * auraSurge(age);
      ribbons.uniforms.uTime.value = time;
      ribbons.uniforms.uStrength.value = shown;
      glints.uniforms.uTime.value = time;
      glints.uniforms.uStrength.value = shown;
      const base: number = floorUp(atX, 0, atZ);
      ribbons.uniforms.uCentre.value.set(atX, base, atZ);
      glints.uniforms.uCentre.value.set(atX, base, atZ);
    },
    dispose(): void {
      ribbons.mesh.geometry.dispose();
      ribbons.mesh.material.dispose();
      glints.points.geometry.dispose();
      glints.points.material.dispose();
      group.removeFromParent();
    },
  };
}

export function auraRibbonKeeper(color: Color): Mesh<BufferGeometry, ShaderMaterial> {
  const { mesh } = createRibbons(color, Math.random);
  mesh.add(createGlints(color, Math.random).points);
  return mesh;
}

export interface AuraRibbonKit {
  readonly kit?: Pick<EffectKit, 'crawl'>;
  readonly add: AddTransient;
  readonly addObject: (object: Object3D) => void;
  readonly spray: Spray;
  readonly embers: Spray;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
}

export interface AuraRibbonSet {
  start(area: AreaState, color: Color): boolean;
  drop(id: number): boolean;
  update(dt: number, world: World): void;
  clear(): void;
}

interface ActiveAura {
  readonly aura: AuraRibbons;
  readonly color: Color;
  readonly fiery: boolean;
  timeLeft: number;
  owed: number;
}

export function createAuraRibbonSet(kit: AuraRibbonKit): AuraRibbonSet {
  const active: Map<number, ActiveAura> = new Map<number, ActiveAura>();
  const fading: AuraRibbons[] = [];
  const glow: PointLight = new PointLight(0xffa850, 0, AURA_RIBBONS.lightRange, AURA_RIBBONS.lightDecay);
  kit.addObject(glow);

  const flourish = (area: AreaState, color: Color): void => {
    const { x, z } = area.pos;
    const radius: number = areaOf(area.skill)?.radius ?? 0;
    const storm: boolean = area.skill.vfx.style === 'storm';
    const front: AuraFront = createAuraFront(color, radius, Math.random() * Math.PI * 2, storm);
    if (storm) kit.kit?.crawl(x, z, color, CRAWL, radius * AURA_RIBBONS.crawlReach, AURA_RIBBONS.crawlForks, 0);
    front.place(x, floorUp(x, AURA_FRONT.height, z), z);
    for (const mesh of front.meshes) kit.add(mesh, AURA_FRONT.time, front.pose, null);
    if (area.skill.vfx.style === 'fire') kit.embers(x, 0.4, z, color, AURA_RIBBONS.onsetSparks, EMBER_FLIGHT);
    else kit.spray(x, 0.4, z, color, AURA_RIBBONS.onsetSparks, { speed: { min: 0.8, max: 2.6 }, lift: { min: 2.2, max: 4.6 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.12, max: 0.3 }, gravity: -1.2, drag: 1.6, jitter: 0.35 });
    kit.flashLight(x, AURA_RIBBONS.lightHeight, z, color, AURA_RIBBONS.onsetLight);
  };

  const shed = (entry: ActiveAura, at: Vec2, dt: number): void => {
    entry.owed += AURA_RIBBONS.emberRate * entry.aura.strength * dt;
    if (entry.owed < 1) return;
    entry.owed -= 1;
    const angle: number = Math.random() * Math.PI * 2;
    const reach: number = Math.sqrt(Math.random()) * AURA_RIBBONS.emberSpread;
    kit.embers(at.x + Math.sin(angle) * reach, AURA_RIBBONS.emberHeight, at.z + Math.cos(angle) * reach, entry.color, 1, EMBER_FLIGHT);
  };

  const release = (id: number): boolean => {
    const entry: ActiveAura | undefined = active.get(id);
    if (entry === undefined) return false;
    entry.aura.setTarget(0);
    fading.push(entry.aura);
    active.delete(id);
    return true;
  };

  return {
    start(area: AreaState, color: Color): boolean {
      if (!isCasterAura(area)) return false;
      const fiery: boolean = area.skill.vfx.style === 'fire';
      const aura: AuraRibbons = createAuraRibbons(color, Math.random, fiery);
      aura.moveTo(area.pos.x, area.pos.z);
      kit.addObject(aura.group);
      flourish(area, color);
      active.set(area.id, { aura, color, fiery, timeLeft: area.timeLeft, owed: 0 });
      return true;
    },
    drop(id: number): boolean {
      return release(id);
    },
    update(dt: number, world: World): void {
      let lead: { readonly x: number; readonly z: number; readonly color: Color; readonly strength: number } | null = null;
      for (const area of world.areas) {
        const entry: ActiveAura | undefined = active.get(area.id);
        if (entry === undefined) continue;
        if (area.timeLeft > entry.timeLeft + dt) {
          entry.aura.renew();
          flourish(area, entry.color);
        }
        entry.timeLeft = area.timeLeft;
        entry.aura.setTarget(area.timeLeft > AURA_RIBBONS.fadeOut ? 1 : 0);
        entry.aura.moveTo(area.pos.x, area.pos.z);
        entry.aura.update(dt, world.time);
        if (entry.fiery) shed(entry, area.pos, dt);
        if (lead === null || entry.aura.strength > lead.strength) lead = { x: area.pos.x, z: area.pos.z, color: entry.color, strength: entry.aura.strength };
      }
      for (const id of active.keys()) if (!world.areas.some((area: AreaState): boolean => area.id === id)) release(id);
      for (let index: number = fading.length - 1; index >= 0; index -= 1) {
        const gone: AuraRibbons | undefined = fading[index];
        if (gone === undefined) continue;
        gone.update(dt, world.time);
        if (gone.strength < AURA_RIBBONS.goneBelow) {
          gone.dispose();
          fading.splice(index, 1);
        }
      }
      if (lead === null) glow.intensity = 0;
      else {
        const flicker: number = 1 - AURA_RIBBONS.lightFlickerDepth * (0.5 + 0.5 * Math.sin(world.time * AURA_RIBBONS.lightFlickerRate) * Math.sin(world.time * AURA_RIBBONS.lightFlickerRate * 0.61 + 1.3));
        glow.color.copy(lead.color);
        glow.position.set(lead.x, floorUp(lead.x, AURA_RIBBONS.lightHeight, lead.z), lead.z);
        glow.intensity = AURA_RIBBONS.lightIntensity * lead.strength * flicker;
      }
    },
    clear(): void {
      for (const entry of active.values()) entry.aura.dispose();
      active.clear();
      for (const gone of fading.splice(0, fading.length)) gone.dispose();
      glow.intensity = 0;
    },
  };
}
