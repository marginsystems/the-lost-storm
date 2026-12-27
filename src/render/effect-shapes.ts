import type { BoxGeometry, Color, IUniform, Material } from 'three';
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three';
import type { MarkDelivery } from '../../sim/content/combat-types.ts';
import type { Delivery } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { markRow } from '../../sim/world/hazards.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { GroundLight, GroundLightLook, GroundTone } from './ground-light.ts';
import { GROUND_DECAL_FRAGMENT, GROUND_DECAL_VERTEX, groundDecalBox, groundDecalUniforms, isSharedGeometry, layOnGround, liftOffGround, sharedGeometry } from './ground-decal.ts';
import { createGroundLight, GROUND_TONES, markHours } from './ground-light.ts';
import { archVeilKeeper } from './place-veil.ts';

export const SHAPES = {
  sectorSegments: 28,
  lineStep: 0.7,
  dashLane: 0.6,
  boltSegments: 9,
  boltHeight: 30,
  boltJitter: 1.5,
  boltWidth: 0.16,
  glowBoost: 3.2,
  orbHalo: 2.6,
  orbHaloBoost: 1.6,
  orbHaloStrength: 0.9,
  arcCount: 6,
  arcSegments: 6,
  arcJitter: 0.9,
  arcWidth: 0.09,
  telegraphWidth: 0.16,
  telegraphWidthMin: 0.3,
  telegraphWobble: 0.12,
  telegraphHollow: 0.95,
  telegraphGrain: 0.6,
  spotSolid: 1.2,
  spotOpen: 3,
  laneStart: 0.7,
  markJoin: 0.3,
} as const;

export const BLADE = {
  inner: 0.42,
  band: 0.82,
  width: 0.085,
  tailWidth: 0.25,
  trail: 0.7,
  lead: 1.4,
  front: 0.04,
  hot: 0.1,
  profile: 1.85,
  body: 1.42,
  heat: 1.9,
  whiten: 0.32,
  thread: 0.56,
  teeth: 15,
  opens: 0.06,
  closes: 0.62,
} as const;

const ARC_VERTEX: string = `
attribute vec2 arc;
varying vec2 vArc;
void main() {
  vArc = arc;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SLASH_FRAGMENT: string = `
uniform vec3 uColor;
uniform float uProgress;
uniform float uOpacity;
varying vec2 vArc;
void main() {
  float head = uProgress * ${BLADE.lead.toFixed(2)};
  float behind = clamp((vArc.x - (head - ${BLADE.trail.toFixed(2)})) / ${BLADE.trail.toFixed(2)}, 0.0, 1.0);
  float front = 1.0 - smoothstep(head, head + ${BLADE.front.toFixed(2)}, vArc.x);
  float along = behind * behind * front;
  float width = ${BLADE.width.toFixed(2)} * mix(${BLADE.tailWidth.toFixed(2)}, 1.0, behind);
  float pixel = fwidth(vArc.y);
  float off = (vArc.y - ${BLADE.band.toFixed(2)}) / max(width, pixel);
  float cut = abs(fract(vArc.x * ${BLADE.teeth.toFixed(1)}) - 0.5);
  float thread = (off + 1.25 + cut * behind) / max(0.42, pixel / max(width, pixel));
  float across = exp(-off * off * ${BLADE.profile.toFixed(2)}) + exp(-thread * thread) * ${BLADE.thread.toFixed(2)};
  float hot = smoothstep(head - ${BLADE.hot.toFixed(2)}, head, vArc.x) * front;
  float ends = smoothstep(0.0, ${BLADE.opens.toFixed(2)}, vArc.x) * (1.0 - smoothstep(${BLADE.closes.toFixed(2)}, 1.0, vArc.x));
  float alpha = along * across * ends * uOpacity;
  vec3 tint = mix(uColor, vec3(1.0), hot * ${BLADE.whiten.toFixed(2)});
  gl_FragColor = vec4(tint * (${BLADE.body.toFixed(2)} + hot * ${BLADE.heat.toFixed(2)}) * alpha, alpha);
}
`;

const NOISE: string = `
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1) * 0.3 + noise(p * 4.3) * 0.15;
}
`;

const SCORCH_FRAGMENT: string = `
uniform vec3 uColor;
uniform float uFade;
uniform float uSeed;
void main() {
  vec2 p;
  float share = onGround(p);
  float r = length(p);
  vec2 dir = p / max(r, 0.0001);
  float edge = 0.7 + (fbm(dir * 3.0 + uSeed) - 0.5) * 0.4;
  float burn = 1.0 - smoothstep(edge * 0.35, edge, r);
  float soot = burn * (0.5 + 0.5 * fbm(p * 6.0 + uSeed));
  float coals = smoothstep(0.42, 0.78, fbm(p * 2.6 + vec2(uSeed, uSeed * 1.3))) * 0.3;
  float ember = coals * burn * uFade * uFade * uFade;
  vec3 color = mix(vec3(0.015, 0.015, 0.02), uColor * 3.0, clamp(ember, 0.0, 1.0));
  float alpha = clamp(soot * 0.62 * uFade + ember * 0.8, 0.0, 1.0);
  gl_FragColor = vec4(color, alpha * share);
}
`;

const HALO_SPHERE: IcosahedronGeometry = sharedGeometry(new IcosahedronGeometry(1, 2));
const SCORCH_BOX: BoxGeometry = sharedGeometry(groundDecalBox(1));

export function orbSphere(): IcosahedronGeometry {
  return HALO_SPHERE;
}

export function glow(color: Color, boost: number): Color {
  return color.clone().multiplyScalar(boost);
}

export function sectorGeometry(arc: number, inner: number, outer: number): BufferGeometry {
  const segments: number = SHAPES.sectorSegments;
  const positions: number[] = [];
  const arcs: number[] = [];
  const indices: number[] = [];
  for (let step: number = 0; step <= segments; step += 1) {
    const t: number = step / segments;
    const angle: number = (t - 0.5) * arc;
    const sin: number = Math.sin(angle);
    const cos: number = Math.cos(angle);
    positions.push(sin * inner, 0, cos * inner, sin * outer, 0, cos * outer);
    arcs.push(t, 0, t, 1);
    if (step < segments) {
      const base: number = step * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('arc', new BufferAttribute(new Float32Array(arcs), 2));
  geometry.setIndex(indices);
  return geometry;
}

export interface SlashMesh {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  readonly progress: IUniform<number>;
  readonly opacity: IUniform<number>;
}

export function slashMesh(arc: number, reach: number, color: Color): SlashMesh {
  const progress: IUniform<number> = { value: 0 };
  const opacity: IUniform<number> = { value: 1 };
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: ARC_VERTEX,
    fragmentShader: SLASH_FRAGMENT,
    uniforms: { uColor: { value: color.clone() }, uProgress: progress, uOpacity: opacity },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: AdditiveBlending,
  });
  const mesh: Mesh = new Mesh(sectorGeometry(arc, reach * BLADE.inner, reach), material);
  mesh.renderOrder = 8;
  return { mesh, material, progress, opacity };
}

export function additive(color: Color, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending });
}

export function flat(color: Color, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide });
}

export interface Telegraph {
  readonly object: Group;
  readonly lights: readonly GroundLight[];
}

export function telegraphLook(reach: number): GroundLightLook {
  return { fill: 1, band: 0, width: Math.max(SHAPES.telegraphWidthMin, reach * SHAPES.telegraphWidth), wobble: reach * SHAPES.telegraphWobble, hollow: SHAPES.telegraphHollow, grain: SHAPES.telegraphGrain };
}

export function spotLook(radius: number): GroundLightLook {
  const open: number = Math.min(1, Math.max(0, (radius - SHAPES.spotSolid) / (SHAPES.spotOpen - SHAPES.spotSolid)));
  return { ...telegraphLook(radius), hollow: SHAPES.telegraphHollow * open };
}

function ahead(light: GroundLight): GroundLight {
  light.mesh.rotation.z = Math.PI;
  return light;
}

function roundTelegraph(arc: number, inner: number, radius: number, color: Color): GroundLight {
  return ahead(createGroundLight(color, { kind: 'round', radius, inner, arc }, spotLook(radius)));
}

function laneTelegraph(halfWidth: number, length: number, color: Color, start: number = SHAPES.laneStart): GroundLight {
  return ahead(createGroundLight(color, { kind: 'lane', halfWidth, start, length: length - start }, telegraphLook(halfWidth * 2)));
}

const ROW_ALONG: Vec2 = { x: 0, z: 1 };

export function markSpots(delivery: MarkDelivery): Vec2[] {
  return markRow({ x: 0, z: 0 }, ROW_ALONG, Math.max(1, Math.round(delivery.count)), delivery.spacing);
}

function markTelegraph(delivery: MarkDelivery, color: Color): GroundLight[] {
  const spots: Vec2[] = markSpots(delivery);
  const lights: GroundLight[] = spots.map((spot: Vec2): GroundLight => {
    const round: GroundLight = roundTelegraph(Math.PI * 2, 0, delivery.radius, color);
    round.mesh.position.x = spot.x;
    round.mesh.position.z = spot.z;
    return round;
  });
  if (spots.length < 2) return lights;
  const span: number = delivery.spacing * (spots.length - 1);
  const halfWidth: number = delivery.radius * SHAPES.markJoin;
  lights.push(ahead(createGroundLight(color, { kind: 'lane', halfWidth, start: -span / 2, length: span }, telegraphLook(halfWidth * 2))));
  return lights;
}

function footprintOf(delivery: Delivery): number {
  switch (delivery.type) {
    case 'arc':
      return delivery.reach * Math.sin(Math.min(Math.PI, (delivery.arcDegrees * Math.PI) / 180) / 2);
    case 'nova':
      return delivery.radius;
    case 'projectile':
    case 'dash':
    case 'mark':
    case 'revive':
    case 'summon':
    case 'field':
    case 'chain':
    case 'area':
    case 'blink':
    case 'beam':
      return 0;
  }
  return 0;
}

function pathTelegraph(delivery: Delivery, path: number, color: Color): GroundLight | null {
  const halfWidth: number = footprintOf(delivery);
  if (path <= 0 || halfWidth <= 0) return null;
  return ahead(createGroundLight(color, { kind: 'lane', halfWidth, start: -path, length: path }, telegraphLook(halfWidth * 2)));
}

export function telegraphFor(delivery: Delivery, color: Color, path: number): Telegraph {
  const object: Group = new Group();
  const lights: GroundLight[] = [];
  const trail: GroundLight | null = pathTelegraph(delivery, path, color);
  if (trail !== null) lights.push(trail);
  switch (delivery.type) {
    case 'arc':
      lights.push(roundTelegraph((delivery.arcDegrees * Math.PI) / 180, 0, delivery.reach, color));
      break;
    case 'area':
      lights.push(delivery.length > 0 ? laneTelegraph(delivery.radius, delivery.range + delivery.length, color, delivery.range) : roundTelegraph(Math.PI * 2, 0, delivery.radius, color));
      break;
    case 'mark':
      lights.push(...markTelegraph(delivery, color));
      break;
    case 'nova':
    case 'field':
    case 'blink':
      lights.push(roundTelegraph(Math.PI * 2, 0, delivery.radius, color));
      break;
    case 'projectile': {
      const count: number = Math.max(1, Math.round(delivery.count));
      for (let index: number = 0; index < count; index += 1) {
        const lane: GroundLight = laneTelegraph(delivery.radius, delivery.range + SKILLS.projectileOrigin + delivery.radius, color);
        lane.mesh.rotation.z = Math.PI + (count === 1 ? 0 : ((index - (count - 1) / 2) * delivery.spreadDegrees * Math.PI) / 180);
        lights.push(lane);
      }
      break;
    }
    case 'dash':
      lights.push(laneTelegraph(SHAPES.dashLane, delivery.distance, color));
      break;
    case 'beam':
      lights.push(laneTelegraph(delivery.width / 2, delivery.range, color));
      break;
    case 'chain':
      lights.push(roundTelegraph(Math.PI * 2, 0, delivery.range, color));
      break;
    case 'revive':
    case 'summon':
      break;
  }
  for (const light of lights) object.add(light.mesh);
  return { object, lights };
}

export function pillarMesh(color: Color, radius: number, height: number): Mesh<CylinderGeometry, MeshBasicMaterial> {
  const mesh: Mesh<CylinderGeometry, MeshBasicMaterial> = new Mesh(new CylinderGeometry(radius, radius, height, 24, 1, true), additive(color, 1));
  mesh.position.y = height / 2;
  mesh.renderOrder = 7;
  return mesh;
}

export const ORB_HALO_VERTEX: string = ['varying float vFacing;', 'void main() {', '  vec4 seen = modelViewMatrix * vec4(position, 1.0);', '  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-seen.xyz)));', '  gl_Position = projectionMatrix * seen;', '}'].join('\n');

export const ORB_HALO_FRAGMENT: string = ['uniform vec3 uColor;', 'uniform float uStrength;', 'varying float vFacing;', 'void main() {', '  float soft = vFacing * vFacing * vFacing;', '  gl_FragColor = vec4(uColor * soft * uStrength, 1.0);', '}'].join('\n');

export function orbHalo(color: Color): Mesh<IcosahedronGeometry, ShaderMaterial> {
  const halo: Mesh<IcosahedronGeometry, ShaderMaterial> = new Mesh(
    HALO_SPHERE,
    new ShaderMaterial({ vertexShader: ORB_HALO_VERTEX, fragmentShader: ORB_HALO_FRAGMENT, uniforms: { uColor: { value: glow(color, SHAPES.orbHaloBoost) }, uStrength: { value: SHAPES.orbHaloStrength } }, transparent: true, depthWrite: false, blending: AdditiveBlending }),
  );
  halo.scale.setScalar(SHAPES.orbHalo);
  return halo;
}

export interface ShaderPlane {
  readonly mesh: Mesh<BoxGeometry, ShaderMaterial>;
  readonly material: ShaderMaterial;
}

function groundPlane(fragmentShader: string, uniforms: Record<string, IUniform>, additiveBlend: boolean, order: number): ShaderPlane {
  const material: ShaderMaterial = new ShaderMaterial({
    vertexShader: GROUND_DECAL_VERTEX,
    fragmentShader: `${GROUND_DECAL_FRAGMENT.join('\n')}\n${NOISE}${fragmentShader}`,
    uniforms: { ...groundDecalUniforms(1), ...uniforms },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: BackSide,
    forceSinglePass: true,
    blending: additiveBlend ? AdditiveBlending : NormalBlending,
  });
  const mesh: Mesh<BoxGeometry, ShaderMaterial> = new Mesh(SCORCH_BOX, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = order;
  layOnGround(mesh);
  return { mesh, material };
}

export function scorchMesh(color: Color): ShaderPlane {
  return groundPlane(SCORCH_FRAGMENT, { uColor: { value: color.clone() }, uFade: { value: 1 }, uSeed: { value: Math.random() * 40 } }, false, 4);
}

function ribbon(points: readonly Vector3[], width: number, flatOnGround: boolean, positions: number[], indices: number[]): void {
  const up: Vector3 = new Vector3(0, 1, 0);
  const along: Vector3 = new Vector3();
  const side: Vector3 = new Vector3();
  const other: Vector3 = new Vector3();
  for (let index: number = 0; index + 1 < points.length; index += 1) {
    const from: Vector3 | undefined = points[index];
    const to: Vector3 | undefined = points[index + 1];
    if (from === undefined || to === undefined) continue;
    along.subVectors(to, from).normalize();
    side.crossVectors(along, flatOnGround ? up : new Vector3(1, 0, 0)).normalize().multiplyScalar(width / 2);
    other.crossVectors(along, side).normalize().multiplyScalar(width / 2);
    const blades: readonly Vector3[] = flatOnGround ? [side] : [side, other];
    for (const blade of blades) {
      const base: number = positions.length / 3;
      positions.push(from.x - blade.x, from.y - blade.y, from.z - blade.z, from.x + blade.x, from.y + blade.y, from.z + blade.z, to.x - blade.x, to.y - blade.y, to.z - blade.z, to.x + blade.x, to.y + blade.y, to.z + blade.z);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
}

function ribbonMesh(positions: number[], indices: number[], color: Color, order: number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  const mesh: Mesh<BufferGeometry, MeshBasicMaterial> = new Mesh(geometry, additive(color, 1));
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

export function skyBolt(color: Color): Mesh<BufferGeometry, MeshBasicMaterial> {
  const points: Vector3[] = [new Vector3(0, 0, 0)];
  for (let segment: number = 1; segment <= SHAPES.boltSegments; segment += 1) {
    const wander: number = segment === SHAPES.boltSegments ? 3 : 1;
    points.push(new Vector3((Math.random() - 0.5) * SHAPES.boltJitter * wander, (segment / SHAPES.boltSegments) * SHAPES.boltHeight, (Math.random() - 0.5) * SHAPES.boltJitter * wander));
  }
  const positions: number[] = [];
  const indices: number[] = [];
  ribbon(points, SHAPES.boltWidth, false, positions, indices);
  return ribbonMesh(positions, indices, glow(color, SHAPES.glowBoost * 1.6), 9);
}

export function lightningLine(from: Vector3, to: Vector3, color: Color, jitter: number, width: number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const length: number = from.distanceTo(to);
  const steps: number = Math.max(2, Math.ceil(length / SHAPES.lineStep));
  const points: Vector3[] = [];
  for (let step: number = 0; step <= steps; step += 1) {
    const t: number = step / steps;
    const sway: number = step === 0 || step === steps ? 0 : jitter;
    points.push(new Vector3().lerpVectors(from, to, t).add(new Vector3((Math.random() - 0.5) * sway, (Math.random() - 0.5) * sway * 0.6, (Math.random() - 0.5) * sway)));
  }
  const positions: number[] = [];
  const indices: number[] = [];
  ribbon(points, width, false, positions, indices);
  return ribbonMesh(positions, indices, glow(color, SHAPES.glowBoost * 1.4), 9);
}

export function groundArcs(color: Color, radius: number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let arc: number = 0; arc < SHAPES.arcCount; arc += 1) {
    const heading: number = ((arc + Math.random() * 0.7) / SHAPES.arcCount) * Math.PI * 2;
    const reach: number = radius * (0.55 + Math.random() * 0.4);
    const points: Vector3[] = [];
    for (let step: number = 0; step <= SHAPES.arcSegments; step += 1) {
      const t: number = step / SHAPES.arcSegments;
      const sway: number = step === 0 ? 0 : (Math.random() - 0.5) * SHAPES.arcJitter;
      const angle: number = heading + sway / Math.max(0.6, t * reach);
      points.push(new Vector3(Math.sin(angle) * (0.5 + t * reach), 0, Math.cos(angle) * (0.5 + t * reach)));
    }
    ribbon(points, SHAPES.arcWidth, true, positions, indices);
  }
  return ribbonMesh(positions, indices, glow(color, SHAPES.glowBoost * 1.3), 8);
}

function hourKeeper(color: Color): Mesh {
  const light: GroundLight = createGroundLight(color, { kind: 'round', radius: 1, inner: 0, arc: Math.PI * 2 }, { fill: 0, band: 1, width: 0.2, wobble: 0.1 });
  markHours(light);
  return light.mesh;
}

export function programKeepers(color: Color): Mesh[] {
  const bare: BufferGeometry = new BufferGeometry();
  bare.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  const ground: Mesh[] = GROUND_TONES.map((tone: GroundTone): Mesh => createGroundLight(color, { kind: 'round', radius: 1, inner: 0, arc: Math.PI * 2 }, { fill: 1, band: 1, width: 0.2, wobble: 0.1 }, tone).mesh);
  return [...ground, hourKeeper(color), scorchMesh(color).mesh, slashMesh(1, 1, color).mesh, new Mesh(bare, additive(color, 0)), new Mesh(bare, flat(color, 0)), pillarMesh(color, 1, 1), archVeilKeeper(color)];
}

export function neverCulled(keeper: Mesh): void {
  keeper.traverse((part): void => {
    part.frustumCulled = false;
  });
}

export function rekey(keeper: Mesh): void {
  keeper.traverse((part): void => {
    if (!(part instanceof Mesh || part instanceof Points)) return;
    const held: unknown = part.material;
    const materials: readonly unknown[] = Array.isArray(held) ? held : [held];
    for (const material of materials) if (isMaterial(material)) material.needsUpdate = true;
  });
}

export function showKeepers(keepers: readonly Mesh[]): () => void {
  const hidden: Mesh[] = keepers.filter((keeper: Mesh): boolean => !keeper.visible);
  for (const keeper of keepers) rekey(keeper);
  for (const keeper of hidden) keeper.visible = true;
  return (): void => {
    for (const keeper of hidden) keeper.visible = false;
  };
}

export function disposeObject(object: Mesh | Group): void {
  object.traverse((child): void => {
    liftOffGround(child);
    if (!(child instanceof Mesh)) return;
    const geometry: unknown = child.geometry;
    const material: unknown = child.material;
    if (geometry instanceof BufferGeometry && !isSharedGeometry(geometry)) geometry.dispose();
    const materials: readonly unknown[] = Array.isArray(material) ? material : [material];
    for (const entry of materials) {
      const candidate: unknown = entry;
      if (isMaterial(candidate)) candidate.dispose();
    }
  });
  object.removeFromParent();
}

function isMaterial(value: unknown): value is Material {
  return typeof value === 'object' && value !== null && 'isMaterial' in value;
}
