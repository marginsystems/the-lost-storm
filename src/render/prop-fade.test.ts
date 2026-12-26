import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, BoxGeometry, Matrix4, MeshBasicMaterial, MeshStandardMaterial, ShaderLib, Vector3 } from 'three';
import type { FadePoint, FadeSet } from './prop-fade.ts';
import { aimFade, claimFade, covers, createFadeSet, fadeFragment, fadeGeometry, fadeTargets, fadeVertex, PROP_FADE, resetFade, segmentHitsBox, setFadeTargets, stepFade, withFade } from './prop-fade.ts';
import { CUTAWAY } from './prop-cutaway.ts';

const EYE: FadePoint = { x: 20, y: 21, z: 20 };
const FLAT = (): number => 0;

function treeAt(x: number, z: number): FadeSet {
  return createFadeSet([new Matrix4().makeTranslation(x, 0, z)], [{ geometry: new BoxGeometry(2, 6, 2).translate(0, 3, 0), matrix: new Matrix4() }]);
}

function settle(set: FadeSet, targets: readonly FadePoint[], steps: number): number[] {
  const levels: number[] = [];
  for (let step: number = 0; step < steps; step += 1) {
    stepFade(set, EYE, targets, CUTAWAY.longestStep);
    levels.push(set.fade.getX(0));
  }
  return levels;
}

void test('a sight line hits a box only where it passes through it between its two ends', (): void => {
  const box: Box3 = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 4, 1));
  assert.equal(segmentHitsBox({ x: -5, y: 1, z: 0 }, { x: 5, y: 1, z: 0 }, box), true);
  assert.equal(segmentHitsBox({ x: -5, y: 6, z: 0 }, { x: 5, y: 6, z: 0 }, box), false);
  assert.equal(segmentHitsBox({ x: -5, y: 1, z: 0 }, { x: -3, y: 1, z: 0 }, box), false);
  assert.equal(segmentHitsBox({ x: 0, y: 1, z: 0 }, { x: 9, y: 9, z: 9 }, box), true);
  assert.equal(segmentHitsBox({ x: 3, y: 1, z: 3 }, { x: 3, y: 9, z: 3 }, box), false);
});

void test('a prop between the camera and the hero, a monster or a ground item covers it, one behind it does not', (): void => {
  const front: Box3 = treeAt(4, 4).boxes[0] ?? new Box3();
  const behind: Box3 = treeAt(-4, -4).boxes[0] ?? new Box3();
  const hero: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [], [], FLAT);
  assert.equal(covers(EYE, hero, front), true);
  assert.equal(covers(EYE, hero, behind), false);
  const monster: FadePoint[] = fadeTargets({ x: -12, z: -12 }, [{ pos: { x: 0, z: 0 }, alive: true }], [], FLAT);
  assert.equal(covers(EYE, monster, front), true);
  const fallen: FadePoint[] = fadeTargets({ x: -12, z: -12 }, [{ pos: { x: 0, z: 0 }, alive: false }], [], FLAT);
  assert.equal(covers(EYE, fallen, front), false);
  const loot: FadePoint[] = fadeTargets({ x: -12, z: -12 }, [], [{ pos: { x: 0, z: 0 } }], FLAT);
  assert.equal(covers(EYE, loot, front), true);
});

void test('only monsters and loot near the hero count, each under its own cap, so a crowd never crowds out loot', (): void => {
  const far: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [{ pos: { x: PROP_FADE.reach + 1, z: 0 }, alive: true }], [{ pos: { x: 0, z: PROP_FADE.reach + 1 } }], FLAT);
  assert.equal(far.length, 1);
  const crowd = Array.from({ length: PROP_FADE.mostMonsters * 2 }, (): { pos: { x: number; z: number }; alive: boolean } => ({ pos: { x: 1, z: 1 }, alive: true }));
  const drops = Array.from({ length: PROP_FADE.mostLoot * 2 }, (): { pos: { x: number; z: number } } => ({ pos: { x: 2, z: 2 } }));
  const crowded: FadePoint[] = fadeTargets({ x: 0, z: 0 }, crowd, drops, FLAT);
  assert.equal(crowded.length, 1 + PROP_FADE.mostMonsters + PROP_FADE.mostLoot);
  assert.equal(crowded.filter((point: FadePoint): boolean => point.y === PROP_FADE.loot).length, PROP_FADE.mostLoot);
  const raised: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [], [{ pos: { x: 1, z: 1 } }], (): number => 2);
  assert.deepEqual(raised.map((point: FadePoint): number => point.y), [2 + PROP_FADE.chest, 2 + PROP_FADE.loot]);
});

void test('the fade eases in and out on the spring and never jumps from shown to faded in one frame', (): void => {
  const set: FadeSet = treeAt(4, 4);
  const hero: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [], [], FLAT);
  const inward: number[] = settle(set, hero, 30);
  assert.ok((inward[0] ?? 1) < 0.25);
  for (let index: number = 1; index < inward.length; index += 1) assert.ok((inward[index] ?? 0) - (inward[index - 1] ?? 0) < 0.25);
  assert.ok((inward.at(-1) ?? 0) > 0.95);
  const outward: number[] = settle(set, [], 60);
  assert.ok((outward[0] ?? 0) > 0.75);
  assert.equal(outward.at(-1), 0);
});

void test('every placement of a prop fades on its own', (): void => {
  const set: FadeSet = createFadeSet([new Matrix4().makeTranslation(4, 0, 4), new Matrix4().makeTranslation(-4, 0, -4)], [{ geometry: new BoxGeometry(2, 6, 2).translate(0, 3, 0), matrix: new Matrix4() }]);
  settle(set, fadeTargets({ x: 0, z: 0 }, [], [], FLAT), 30);
  assert.ok(set.fade.getX(0) > 0.95);
  assert.equal(set.fade.getX(1), 0);
});

void test('a fade set claimed by the zone follows the targets it is given and lets go when the zone is reset', (): void => {
  const set: FadeSet = treeAt(4, 4);
  const claim: symbol = claimFade([set]);
  setFadeTargets(fadeTargets({ x: 0, z: 0 }, [], [], FLAT));
  for (let step: number = 0; step < 30; step += 1) aimFade(EYE, CUTAWAY.longestStep);
  assert.ok(set.fade.getX(0) > 0.95);
  resetFade(Symbol('other'));
  aimFade(EYE, CUTAWAY.longestStep);
  resetFade(claim);
  const held: number = set.fade.getX(0);
  for (let step: number = 0; step < 30; step += 1) aimFade(EYE, CUTAWAY.longestStep);
  assert.equal(set.fade.getX(0), held);
});

void test('the fade reads its own per-placement attribute and dithers in the real standard shader', (): void => {
  const set: FadeSet = treeAt(0, 0);
  const geometry = fadeGeometry(new BoxGeometry(), set);
  assert.equal(geometry.getAttribute(PROP_FADE.attribute), set.fade);
  const vertex: string = fadeVertex(ShaderLib.physical.vertexShader);
  assert.match(vertex, new RegExp(`attribute float ${PROP_FADE.attribute};`));
  assert.ok(vertex.indexOf('vPropFade =') > vertex.indexOf('#include <begin_vertex>'));
  const fragment: string = fadeFragment(ShaderLib.physical.fragmentShader);
  assert.ok(fragment.indexOf('discard;') > fragment.indexOf('#include <dithering_fragment>'));
  assert.match(fragment, /varying float vPropFade;/);
});

void test('a standard material is set up for the fade once and stays opaque, and other materials are left alone', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const key: string = material.customProgramCacheKey();
  assert.equal(withFade(material), material);
  const once: string = material.customProgramCacheKey();
  assert.notEqual(once, key);
  withFade(material);
  assert.equal(material.customProgramCacheKey(), once);
  assert.equal(material.transparent, false);
  const basic: MeshBasicMaterial = new MeshBasicMaterial();
  assert.equal(withFade(basic), basic);
});

void test('a prop beyond all sight lines rests until it covers loot and eases back when the camera leaves', (): void => {
  const set: FadeSet = treeAt(-4, -4);
  const rest = set.levels[0];
  const player: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [], [], FLAT);
  const loot: FadePoint[] = fadeTargets({ x: 0, z: 0 }, [], [{ pos: { x: -6, z: -6 } }], FLAT);
  assert.equal(stepFade(set, EYE, player, CUTAWAY.longestStep), false);
  assert.equal(set.levels[0], rest);
  assert.equal(stepFade(set, EYE, loot, CUTAWAY.longestStep), true);
  assert.ok(set.fade.getX(0) > 0);
  assert.equal(settle(set, player, 60).at(-1), 0);
  assert.equal(set.fade.getX(0), 0);
});
