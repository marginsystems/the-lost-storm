import type { IUniform, Ray, Scene, Texture } from 'three';
import { Color, CustomBlending, DataTexture, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, Plane, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { Vec2 } from '../../sim/math.ts';
import { isWayHome, portalEndHere } from '../../sim/world/portal.ts';
import type { PortalEnd, PortalEndKind } from '../../sim/world/portal-types.ts';
import type { World } from '../../sim/world/types.ts';
import { assetUrl } from './asset-url.ts';
import type { GroundLight } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import { CAMERA } from './iso-camera.ts';
import type { ParticleSystem } from './particles.ts';
import type { PortalLook } from './portal-look.ts';
import { PORTAL_LOOKS } from './portal-look.ts';
import { PORTAL_TRACERY } from './portal-tracery.ts';
import { floorUp } from './terrain-lift.ts';
import { glsl } from './glsl.ts';

export const PORTAL_VIEW = {
  glimpse: 'textures/portal/hideout-glimpse.webp',
  paneWidth: 3.0,
  paneHeight: 4.6,
  centre: 1.95,
  radiusX: 0.95,
  radiusY: 1.7,
  spring: 0.63,
  least: 0.00001,
  slit: 0.07,
  lean: 22,
  dressRate: 3,
  paneOrder: 7,
  glow: 1.5,
  flashFade: 3.2,
  mirrorFade: 1.6,
  hitX: 1.15,
  hitY: 1.1,
  hitOpen: 0.4,
  floorRadius: 1.5,
  floorFill: 0.34,
  floorWidth: 1.5,
  floorWobble: 0.5,
  floorPeak: 0.6,
  channelFloor: 0.3,
  lift: 0.05,
  gone: 0.01,
  moteEvery: 0.05,
  moteLift: { min: 0.05, max: 0.35 },
  moteLife: { min: 0.7, max: 1.3 },
  moteSize: { min: 0.06, max: 0.14 },
  moteSpeed: { min: 0.15, max: 0.45 },
  moteGravity: -0.2,
  moteDrag: 1.6,
  bloomMotes: 46,
  bloomSpeed: { min: 0.8, max: 2.2 },
  bloomLift: { min: 0.2, max: 1.6 },
  bloomLife: { min: 0.5, max: 1.1 },
  bloomSize: { min: 0.08, max: 0.2 },
} as const;

const PANE_VERTEX: string = ['varying vec2 vUv;', 'void main() {', '  vUv = uv;', '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);', '}'].join('\n');

export const PANE_FRAGMENT: string = [
  'uniform float uTime;',
  'uniform float uStrength;',
  'uniform float uOpenX;',
  'uniform float uOpenY;',
  'uniform float uFlash;',
  'uniform float uMirror;',
  'uniform float uSeed;',
  'uniform float uVein;',
  'uniform sampler2D uGlimpse;',
  'uniform vec3 uCore;',
  'uniform vec3 uEdge;',
  'uniform vec3 uDeep;',
  'uniform vec3 uStorm;',
  'uniform vec3 uTint;',
  'varying vec2 vUv;',
  PORTAL_TRACERY,
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }',
  'vec2 onCircle(float angle) { return vec2(cos(angle), sin(angle)); }',
  'float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }',
  'void main() {',
  `  vec2 metres = (vUv - vec2(0.5, 0.0)) * vec2(${glsl(PORTAL_VIEW.paneWidth)}, ${glsl(PORTAL_VIEW.paneHeight)}) - vec2(0.0, ${glsl(PORTAL_VIEW.centre)});`,
  `  vec2 q = metres / vec2(${glsl(PORTAL_VIEW.radiusX)} * uOpenX, ${glsl(PORTAL_VIEW.radiusY)} * uOpenY);`,
  '  float r = length(q);',
  `  float a = atan(q.y, q.x == 0.0 ? ${glsl(PORTAL_VIEW.least)} : q.x);`,
  '  float t = uTime;',
  '  float wob = (noise(onCircle(a) * 1.4 + vec2(uSeed + t * 0.7, uSeed)) - 0.5) * 0.11 + sin(a * 7.0 - t * 2.3 + uSeed) * 0.018;',
  '  float d = r / (1.0 + wob);',
  '  float inside = 1.0 - smoothstep(0.88, 1.0, d);',
  '  float twist = 1.1 * (1.0 - d) * (1.0 - d) + 0.12 * sin(t * 0.55 + uSeed);',
  '  float bend = pow(clamp(d, 0.0, 1.0), 1.3) + 0.01 * sin(d * 19.0 - t * 2.6);',
  '  vec2 swirl = bend * vec2(cos(a + twist), sin(a + twist));',
  '  swirl += (vec2(noise(swirl * 4.0 + t * 0.35), noise(swirl * 4.0 - t * 0.31 + 7.0)) - 0.5) * 0.05;',
  '  vec2 frame = swirl * 0.48;',
  '  float split = 0.012 * d;',
  '  vec2 out1 = 0.5 + frame * (1.0 + split);',
  '  vec2 out2 = 0.5 + frame;',
  '  vec2 out3 = 0.5 + frame * (1.0 - split);',
  '  vec3 seen = vec3(texture2D(uGlimpse, out1).r, texture2D(uGlimpse, out2).g, texture2D(uGlimpse, out3).b);',
  '  seen = mix(seen, seen * uTint, 0.15) * (2.6 - 1.1 * d * d);',
  '  float cloud = fbm(onCircle(a + twist * 2.4) * (0.6 + d * 2.2) + vec2(uSeed, -t * 0.45));',
  '  float vein = pow(max(1.0 - abs(fbm(onCircle(a - twist * 3.0) * (1.0 + d * 3.0) + vec2(t * 0.3, uSeed)) * 2.0 - 1.0), 0.0), 8.0);',
  '  vec3 storm = mix(uDeep, uStorm, cloud) + uEdge * vein * uVein * (0.6 + 0.4 * noise(vec2(t * 2.0, uSeed)));',
  '  vec3 inner = mix(storm, seen, uMirror);',
  '  inner += uEdge * smoothstep(0.7, 1.0, d) * 0.4;',
  '  inner += uCore * uFlash * (1.0 - d * 0.6) * 1.4;',
  `  vec2 windowPoint = vec2(q.x, q.y * ${glsl(PORTAL_VIEW.radiusY / PORTAL_VIEW.radiusX)} - ${glsl(PORTAL_VIEW.spring)});`,
  '  inner = tracery(inner, uCore, windowPoint, t);',
  '  float streak = noise(onCircle(a + t * 0.4 - d * 1.75) * 2.6 + vec2(d * 3.0, uSeed));',
  '  float gap = (d - 1.0) / 0.06;',
  '  float rim = exp(-gap * gap) * (0.55 + 0.75 * streak);',
  '  float halo = exp(-max(d - 1.0, 0.0) * 4.2) * (1.0 - inside) * 0.28;',
  '  float arms = pow(noise(onCircle(a - t * 0.45 + d * 2.25) * 1.6 + vec2(t * 0.25, uSeed)), 3.0) * (1.0 - smoothstep(1.0, 1.45, d)) * smoothstep(0.9, 1.02, d) * 1.6;',
  '  float frameFade = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x)) * smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));',
  '  float alpha = inside * uStrength * 0.97;',
  `  vec3 light = (rim * mix(uEdge, uCore, rim) * ${glsl(PORTAL_VIEW.glow)} + (halo + arms) * uEdge + rim * uCore * uFlash) * uStrength * frameFade;`,
  '  gl_FragColor = vec4(inner * alpha + light, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

interface PaneUniforms {
  readonly [name: string]: IUniform<Color | number | Texture>;
  readonly uTime: IUniform<number>;
  readonly uStrength: IUniform<number>;
  readonly uOpenX: IUniform<number>;
  readonly uOpenY: IUniform<number>;
  readonly uFlash: IUniform<number>;
  readonly uMirror: IUniform<number>;
  readonly uSeed: IUniform<number>;
  readonly uVein: IUniform<number>;
  readonly uGlimpse: IUniform<Texture>;
  readonly uCore: IUniform<Color>;
  readonly uEdge: IUniform<Color>;
  readonly uDeep: IUniform<Color>;
  readonly uStorm: IUniform<Color>;
  readonly uTint: IUniform<Color>;
}

interface PortalEntry {
  readonly zone: string;
  readonly pos: Vec2;
  kind: PortalEndKind | null;
  readonly group: Group;
  readonly floor: GroundLight;
  readonly fill: Color;
  readonly pane: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly uniforms: PaneUniforms;
  readonly open: Spring;
  readonly rise: Spring;
  mirror: number;
  flash: number;
  moteIn: number;
}

export interface PortalView {
  update(dt: number, world: World): void;
  hit(ray: Ray): boolean;
  dress(look: PortalLook): void;
  clear(): void;
}

export interface PaneShape {
  readonly openX: number;
  readonly openY: number;
  readonly strength: number;
}

export function channelShare(left: number, total: number): number {
  return total <= 0 ? 0 : Math.min(1, Math.max(0, 1 - left / total));
}

export function samePortal(entry: { readonly zone: string; readonly pos: Vec2 }, end: PortalEnd | null): boolean {
  return end !== null && end.zone === entry.zone && end.pos.x === entry.pos.x && end.pos.z === entry.pos.z;
}

export function paneShape(open: number, rise: number): PaneShape {
  const width: number = Math.max(0, open);
  const height: number = Math.min(1, Math.max(0, rise));
  return { openX: PORTAL_VIEW.slit + (1 - PORTAL_VIEW.slit) * width, openY: 0.25 + 0.75 * height, strength: height };
}

export function paneHolds(x: number, y: number, shape: PaneShape): boolean {
  if (shape.strength < PORTAL_VIEW.hitOpen) return false;
  const across: number = x / (PORTAL_VIEW.radiusX * PORTAL_VIEW.hitX * Math.max(shape.openX, PORTAL_VIEW.hitOpen));
  const up: number = (y - PORTAL_VIEW.centre) / (PORTAL_VIEW.radiusY * PORTAL_VIEW.hitY * shape.openY);
  return across * across + up * up <= 1;
}

const GLIMPSE_BY_KIND: Readonly<Record<PortalEndKind, boolean>> = { out: true, home: false };

export function glimpseFor(kind: PortalEndKind | null): boolean {
  return kind === null ? false : GLIMPSE_BY_KIND[kind];
}

const YAW: number = (CAMERA.yawDegrees * Math.PI) / 180;
const RIGHT: Vector3 = new Vector3(Math.cos(YAW), 0, -Math.sin(YAW));
const FACING: Vector3 = new Vector3(Math.sin(YAW), 0, Math.cos(YAW));

export function createPortalView(scene: Scene, particles: ParticleSystem): PortalView {
  const paneGeometry: PlaneGeometry = new PlaneGeometry(PORTAL_VIEW.paneWidth, PORTAL_VIEW.paneHeight);
  paneGeometry.translate(0, PORTAL_VIEW.paneHeight / 2, 0);
  const blank: DataTexture = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  let glimpse: Texture | null = null;
  let asked: boolean = false;
  let look: PortalLook = PORTAL_LOOKS.plain;
  const moteColor: Color = new Color(look.core);
  const edgeColor: Color = new Color(look.edge);
  const plane: Plane = new Plane();
  const goal: Color = new Color();
  const point: Vector3 = new Vector3();
  const local: Vector3 = new Vector3();
  const normal: Vector3 = new Vector3();
  let shown: PortalEntry | null = null;
  let channel: PortalEntry | null = null;
  const fading: PortalEntry[] = [];
  let channelTotal: number = 0;
  let clock: number = 0;

  const askGlimpse = (): void => {
    if (asked) return;
    asked = true;
    void new TextureLoader()
      .loadAsync(assetUrl(PORTAL_VIEW.glimpse))
      .then((texture: Texture): Texture => {
        texture.colorSpace = SRGBColorSpace;
        glimpse = texture;
        return texture;
      })
      .catch((): null => {
        glimpse = null;
        return null;
      });
  };

  const build = (zone: string, pos: Vec2, kind: PortalEndKind | null): PortalEntry => {
    if (glimpseFor(kind)) askGlimpse();
    const round = { kind: 'round', radius: PORTAL_VIEW.floorRadius, inner: 0, arc: Math.PI * 2 } as const;
    const floor: GroundLight = createGroundLight(new Color(look.fill), round, { fill: PORTAL_VIEW.floorFill, band: 0, width: PORTAL_VIEW.floorWidth, wobble: PORTAL_VIEW.floorWobble });
    floor.mesh.position.y = PORTAL_VIEW.lift;
    const uniforms: PaneUniforms = {
      uTime: { value: 0 },
      uStrength: { value: 0 },
      uOpenX: { value: PORTAL_VIEW.slit },
      uOpenY: { value: 0.25 },
      uFlash: { value: 0 },
      uMirror: { value: 0 },
      uSeed: { value: Math.random() * 40 },
      uVein: { value: look.vein },
      uGlimpse: { value: glimpse ?? blank },
      uCore: { value: new Color(look.core) },
      uEdge: { value: new Color(look.edge) },
      uDeep: { value: new Color(look.deep) },
      uStorm: { value: new Color(look.storm) },
      uTint: { value: new Color(look.tint) },
    };
    const material: ShaderMaterial = new ShaderMaterial({ vertexShader: PANE_VERTEX, fragmentShader: PANE_FRAGMENT, uniforms, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true });
    const pane: Mesh<PlaneGeometry, ShaderMaterial> = new Mesh(paneGeometry, material);
    pane.rotation.order = 'YXZ';
    pane.rotation.y = YAW;
    pane.rotation.x = (-PORTAL_VIEW.lean * Math.PI) / 180;
    pane.renderOrder = PORTAL_VIEW.paneOrder;
    pane.frustumCulled = false;
    const group: Group = new Group();
    group.position.set(pos.x, floorUp(pos.x, 0, pos.z), pos.z);
    group.add(floor.mesh, pane);
    scene.add(group);
    return { zone, pos: { x: pos.x, z: pos.z }, kind, group, floor, fill: new Color(look.fill), pane, uniforms, open: { value: 0, velocity: 0, target: 0 }, rise: { value: 0, velocity: 0, target: 0 }, mirror: 0, flash: 0, moteIn: 0 };
  };

  const drop = (entry: PortalEntry): void => {
    entry.floor.dispose();
    entry.pane.material.dispose();
    entry.group.removeFromParent();
  };

  const rimPoint = (entry: PortalEntry, shape: PaneShape, angle: number): Vector3 => {
    entry.pane.updateWorldMatrix(true, false);
    return entry.pane.localToWorld(point.set(Math.cos(angle) * PORTAL_VIEW.radiusX * shape.openX, PORTAL_VIEW.centre + Math.sin(angle) * PORTAL_VIEW.radiusY * shape.openY, 0));
  };

  const mote = (entry: PortalEntry, shape: PaneShape): void => {
    const angle: number = Math.random() * Math.PI * 2;
    const at: Vector3 = rimPoint(entry, shape, angle);
    const inward: number = Math.cos(angle) > 0 ? -1 : 1;
    particles.burst({ x: at.x, y: at.y, z: at.z, count: 1, color: moteColor.clone().multiplyScalar(shape.strength), speed: PORTAL_VIEW.moteSpeed, lift: PORTAL_VIEW.moteLift, life: PORTAL_VIEW.moteLife, size: PORTAL_VIEW.moteSize, gravity: PORTAL_VIEW.moteGravity, drag: PORTAL_VIEW.moteDrag, dirX: RIGHT.x * inward, dirZ: RIGHT.z * inward, spread: 0.9, jitter: 0.15 });
  };

  const bloom = (entry: PortalEntry): void => {
    entry.pane.updateWorldMatrix(true, false);
    const at: Vector3 = entry.pane.localToWorld(point.set(0, PORTAL_VIEW.centre, 0));
    particles.burst({ x: at.x, y: at.y, z: at.z, count: PORTAL_VIEW.bloomMotes, color: edgeColor, speed: PORTAL_VIEW.bloomSpeed, lift: PORTAL_VIEW.bloomLift, life: PORTAL_VIEW.bloomLife, size: PORTAL_VIEW.bloomSize, gravity: PORTAL_VIEW.moteGravity, drag: PORTAL_VIEW.moteDrag, dirX: FACING.x, dirZ: FACING.z, spread: Math.PI * 2, jitter: 0.3 });
  };

  const pose = (entry: PortalEntry, dt: number, floorPeak: number): boolean => {
    stepSpring(entry.open, dt);
    stepSpring(entry.rise, dt);
    blend(entry, dt);
    const shape: PaneShape = paneShape(entry.open.value, entry.rise.value);
    const wantMirror: number = glimpseFor(entry.kind) && glimpse !== null ? 1 : 0;
    entry.mirror += Math.sign(wantMirror - entry.mirror) * Math.min(Math.abs(wantMirror - entry.mirror), dt * PORTAL_VIEW.mirrorFade);
    entry.flash *= Math.exp(-dt * PORTAL_VIEW.flashFade);
    if (glimpse !== null) entry.uniforms.uGlimpse.value = glimpse;
    entry.uniforms.uTime.value = clock;
    entry.uniforms.uStrength.value = shape.strength;
    entry.uniforms.uOpenX.value = shape.openX;
    entry.uniforms.uOpenY.value = shape.openY;
    entry.uniforms.uFlash.value = entry.flash;
    entry.uniforms.uMirror.value = entry.mirror;
    entry.floor.pose(floorPeak * shape.strength * Math.max(0.35, Math.min(1, entry.open.value)), clock);
    entry.moteIn -= dt;
    if (entry.moteIn <= 0 && shape.strength > PORTAL_VIEW.gone) {
      entry.moteIn = PORTAL_VIEW.moteEvery;
      mote(entry, shape);
    }
    return entry.rise.target === 0 && shape.strength <= PORTAL_VIEW.gone && entry.rise.velocity <= 0;
  };

  const fade = (entry: PortalEntry): void => {
    springTo(entry.open, 0);
    springTo(entry.rise, 0);
    fading.push(entry);
  };

  const blend = (entry: PortalEntry, dt: number): void => {
    const share: number = Math.min(1, dt * PORTAL_VIEW.dressRate);
    const { uCore, uEdge, uDeep, uStorm, uTint, uVein } = entry.uniforms;
    uCore.value.lerp(goal.set(look.core), share);
    uEdge.value.lerp(goal.set(look.edge), share);
    uDeep.value.lerp(goal.set(look.deep), share);
    uStorm.value.lerp(goal.set(look.storm), share);
    uTint.value.lerp(goal.set(look.tint), share);
    uVein.value += (look.vein - uVein.value) * share;
    entry.floor.tint(entry.fill.lerp(goal.set(look.fill), share));
  };

  const openUp = (entry: PortalEntry, kind: PortalEndKind): void => {
    entry.kind = kind;
    if (glimpseFor(kind)) askGlimpse();
    springTo(entry.open, 1);
    springTo(entry.rise, 1);
    entry.flash = 1;
    bloom(entry);
  };

  const stepChannel = (world: World): void => {
    const intent = world.player.intent;
    if (intent.type !== 'portal_channel') {
      channelTotal = 0;
      if (channel !== null) fade(channel);
      channel = null;
      return;
    }
    if (channel !== null && (channel.pos.x !== intent.at.x || channel.pos.z !== intent.at.z || channel.zone !== world.zone.id)) {
      fade(channel);
      channel = null;
    }
    if (channel === null) {
      channel = build(world.zone.id, intent.at, null);
      channelTotal = intent.left;
    }
    channelTotal = Math.max(channelTotal, intent.left);
    channel.rise.target = channelShare(intent.left, channelTotal);
  };

  return {
    update(dt: number, world: World): void {
      clock += dt;
      const here: PortalEnd | null = portalEndHere(world);
      const end: PortalEnd | null = isWayHome(here) ? null : here;
      if (shown !== null && !samePortal(shown, end)) {
        fade(shown);
        shown = null;
      }
      if (shown === null && end !== null) {
        if (channel !== null && samePortal(channel, end)) {
          shown = channel;
          channel = null;
          channelTotal = 0;
        } else shown = build(end.zone, end.pos, null);
        openUp(shown, end.kind);
      }
      stepChannel(world);
      if (shown !== null) pose(shown, dt, PORTAL_VIEW.floorPeak);
      if (channel !== null) pose(channel, dt, PORTAL_VIEW.channelFloor);
      for (let index: number = fading.length - 1; index >= 0; index -= 1) {
        const entry: PortalEntry | undefined = fading[index];
        if (entry === undefined || !pose(entry, dt, PORTAL_VIEW.floorPeak)) continue;
        drop(entry);
        fading.splice(index, 1);
      }
    },
    hit(ray: Ray): boolean {
      const entry: PortalEntry | null = shown;
      if (entry === null) return false;
      entry.pane.updateWorldMatrix(true, false);
      normal.set(0, 0, 1).transformDirection(entry.pane.matrixWorld);
      plane.setFromNormalAndCoplanarPoint(normal, entry.group.position);
      if (ray.intersectPlane(plane, point) === null) return false;
      entry.pane.worldToLocal(local.copy(point));
      return paneHolds(local.x, local.y, paneShape(entry.open.value, entry.rise.value));
    },
    dress(next: PortalLook): void {
      look = next;
      moteColor.set(look.core);
      edgeColor.set(look.edge);
    },
    clear(): void {
      if (shown !== null) drop(shown);
      shown = null;
      if (channel !== null) drop(channel);
      channel = null;
      channelTotal = 0;
      for (const entry of fading.splice(0, fading.length)) drop(entry);
    },
  };
}
