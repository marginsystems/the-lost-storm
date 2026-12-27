import type { Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { BufferGeometry } from 'three';
import { Box3, InstancedBufferAttribute, Matrix4, MeshStandardMaterial } from 'three';
import type { Vec2 } from '../../sim/math.ts';
import type { CutSpring } from './prop-cutaway.ts';
import { springCut } from './prop-cutaway.ts';

export const PROP_FADE = {
  keep: 0.3,
  shade: 0.35,
  chest: 1.1,
  face: 1.6,
  speakReach: 8,
  loot: 0.3,
  reach: 22,
  mostMonsters: 16,
  mostLoot: 8,
  attribute: 'instanceFade',
} as const;

export interface FadePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface FadeActor {
  readonly pos: Vec2;
  readonly alive: boolean;
}

export interface FadeLoot {
  readonly pos: Vec2;
}

interface FadeSpeaker {
  readonly pos: Vec2;
  readonly fade: number;
}

export interface FadeSet {
  readonly boxes: readonly Box3[];
  readonly fade: InstancedBufferAttribute;
  readonly levels: CutSpring[];
}

const AXES = ['x', 'z', 'y'] as const;
const RESTING: CutSpring = { level: 0, velocity: 0 };

export function segmentHitsBox(from: FadePoint, to: FadePoint, box: Box3): boolean {
  let enter: number = 0;
  let leave: number = 1;
  for (const axis of AXES) {
    const start: number = from[axis];
    const span: number = to[axis] - start;
    const low: number = box.min[axis];
    const high: number = box.max[axis];
    if (span === 0) {
      if (start < low || start > high) return false;
      continue;
    }
    const near: number = (low - start) / span;
    const far: number = (high - start) / span;
    enter = Math.max(enter, Math.min(near, far));
    leave = Math.min(leave, Math.max(near, far));
    if (enter > leave) return false;
  }
  return true;
}

export function covers(eye: FadePoint, targets: readonly FadePoint[], box: Box3): boolean {
  for (const target of targets) if (segmentHitsBox(target, eye, box)) return true;
  return false;
}

export function fadeTargets(hero: Vec2, monsters: readonly FadeActor[], loot: readonly FadeLoot[], floorAt: (x: number, z: number) => number, speakers: readonly FadeSpeaker[] = []): FadePoint[] {
  const near = (pos: Vec2): boolean => Math.hypot(pos.x - hero.x, pos.z - hero.z) <= PROP_FADE.reach;
  const points: FadePoint[] = [{ x: hero.x, y: floorAt(hero.x, hero.z) + PROP_FADE.chest, z: hero.z }];
  for (const { pos, fade } of speakers) {
    if (fade <= 0 || Math.hypot(pos.x - hero.x, pos.z - hero.z) > PROP_FADE.speakReach) continue;
    points.push({ x: pos.x, y: floorAt(pos.x, pos.z) + PROP_FADE.face, z: pos.z });
  }
  let monsterCount: number = 0;
  for (const monster of monsters) {
    if (monsterCount >= PROP_FADE.mostMonsters) break;
    if (!monster.alive || !near(monster.pos)) continue;
    points.push({ x: monster.pos.x, y: floorAt(monster.pos.x, monster.pos.z) + PROP_FADE.chest, z: monster.pos.z });
    monsterCount += 1;
  }
  let lootCount: number = 0;
  for (const item of loot) {
    if (lootCount >= PROP_FADE.mostLoot) break;
    if (!near(item.pos)) continue;
    points.push({ x: item.pos.x, y: floorAt(item.pos.x, item.pos.z) + PROP_FADE.loot, z: item.pos.z });
    lootCount += 1;
  }
  return points;
}

function sightBounds(eye: FadePoint, targets: readonly FadePoint[]): Box3 {
  const bounds: Box3 = new Box3();
  bounds.min.set(eye.x, eye.y, eye.z);
  bounds.max.copy(bounds.min);
  for (const target of targets) {
    bounds.min.x = Math.min(bounds.min.x, target.x);
    bounds.min.y = Math.min(bounds.min.y, target.y);
    bounds.min.z = Math.min(bounds.min.z, target.z);
    bounds.max.x = Math.max(bounds.max.x, target.x);
    bounds.max.y = Math.max(bounds.max.y, target.y);
    bounds.max.z = Math.max(bounds.max.z, target.z);
  }
  return bounds;
}

export function stepFade(set: FadeSet, eye: FadePoint, targets: readonly FadePoint[], dt: number, bounds: Box3 = sightBounds(eye, targets)): boolean {
  let moved: boolean = false;
  for (let index: number = 0; index < set.boxes.length; index += 1) {
    const box: Box3 | undefined = set.boxes[index];
    const before: CutSpring = set.levels[index] ?? RESTING;
    const covered: boolean = box !== undefined && bounds.intersectsBox(box) && covers(eye, targets, box);
    if (!covered && before.level === 0 && before.velocity === 0) continue;
    const after: CutSpring = box === undefined ? RESTING : springCut(before, covered ? 1 : 0, dt);
    set.levels[index] = after;
    if (after.level === before.level) continue;
    set.fade.setX(index, after.level);
    moved = true;
  }
  if (moved) set.fade.needsUpdate = true;
  return moved;
}

export function createFadeSet(placements: readonly Matrix4[], parts: readonly { readonly geometry: BufferGeometry; readonly matrix: Matrix4 }[]): FadeSet {
  const boxes: Box3[] = placements.map((placement: Matrix4): Box3 => {
    const box: Box3 = new Box3();
    for (const part of parts) {
      if (part.geometry.boundingBox === null) part.geometry.computeBoundingBox();
      const own: Box3 | null = part.geometry.boundingBox;
      if (own !== null) box.union(own.clone().applyMatrix4(new Matrix4().multiplyMatrices(placement, part.matrix)));
    }
    return box;
  });
  return { boxes, fade: new InstancedBufferAttribute(new Float32Array(placements.length), 1), levels: placements.map((): CutSpring => RESTING) };
}

export function fadeGeometry(source: BufferGeometry, set: FadeSet): BufferGeometry {
  const own: BufferGeometry = source.clone();
  own.setAttribute(PROP_FADE.attribute, set.fade);
  return own;
}

export function fadeVertex(shader: string): string {
  return shader
    .replace('#include <common>', `#include <common>\nattribute float ${PROP_FADE.attribute};\nvarying float vPropFade;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPropFade = ${PROP_FADE.attribute};`);
}

export function fadeFragment(shader: string): string {
  return shader.replace('void main() {', 'varying float vPropFade;\nvoid main() {').replace(
    '#include <dithering_fragment>',
    [
      '#include <dithering_fragment>',
      'uvec2 fadePixel = uvec2( gl_FragCoord.xy ) & 3u;',
      'uint fadeCross = fadePixel.x ^ fadePixel.y;',
      'uint fadeOrder = ( ( fadeCross & 1u ) << 3u ) | ( ( fadePixel.y & 1u ) << 2u ) | ( fadeCross & 2u ) | ( ( fadePixel.y & 2u ) >> 1u );',
      `if ( vPropFade * ${(1 - PROP_FADE.keep).toFixed(3)} > ( float( fadeOrder ) + 0.5 ) / 16.0 ) discard;`,
      `gl_FragColor.rgb *= 1.0 - ${PROP_FADE.shade.toFixed(3)} * vPropFade;`,
    ].join('\n'),
  );
}

const patched: WeakSet<Material> = new WeakSet<Material>();

export function withFade(material: Material): Material {
  if (!(material instanceof MeshStandardMaterial) || patched.has(material)) return material;
  patched.add(material);
  const before: MeshStandardMaterial['onBeforeCompile'] = material.onBeforeCompile.bind(material);
  const key: string = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    before(shader, renderer);
    shader.vertexShader = fadeVertex(shader.vertexShader);
    shader.fragmentShader = fadeFragment(shader.fragmentShader);
  };
  material.customProgramCacheKey = (): string => `${key}|fade`;
  return material;
}

let sets: readonly FadeSet[] = [];
let targets: readonly FadePoint[] = [];
let owner: symbol | null = null;

export function claimFade(list: readonly FadeSet[]): symbol {
  sets = list;
  owner = Symbol('fade');
  return owner;
}

export function resetFade(claim: symbol | null = null): void {
  if (claim !== null && claim !== owner) return;
  owner = null;
  sets = [];
  targets = [];
}

export function setFadeTargets(list: readonly FadePoint[]): void {
  targets = list;
}

export function aimFade(eye: FadePoint, dt: number): void {
  if (sets.length === 0) return;
  const bounds: Box3 = sightBounds(eye, targets);
  for (const set of sets) stepFade(set, eye, targets, dt, bounds);
}
