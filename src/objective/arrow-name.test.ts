import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { ObjectiveTarget } from '../../sim/world/objective.ts';
import { objectiveTarget } from '../../sim/world/objective.ts';
import { startQuests } from '../../sim/world/quests.ts';
import { setFlags } from '../../sim/world/story.ts';
import type { World } from '../../sim/world/types.ts';
import type { ViewSize } from '../render/label-edge.ts';
import type { ArrowPlacement, Point } from './arrow-geometry.ts';
import type { NameBox } from './arrow-name.ts';
import { ARROW_NAME, arrowName, nameBehind, placeNamesItself } from './arrow-name.ts';

const CONTENT: Content = loadContent();
const BOX: NameBox = { width: 132, height: 30 };
const VIEW: ViewSize = { width: 1440, height: 900 };
const SHAFT: number = 42;

function afterTheFirstWin(): World {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1 };
  startQuests(world);
  setFlags(world, { first_moment: 'cleared' });
  return world;
}

function edgeGap(from: Point, center: Point, box: NameBox): number {
  const across: number = Math.max(0, Math.abs(from.x - center.x) - box.width / 2);
  const down: number = Math.max(0, Math.abs(from.y - center.y) - box.height / 2);
  return Math.hypot(across, down);
}

void test('after the first win the arrow names the shelter it points to', (): void => {
  const target: ObjectiveTarget = must(objectiveTarget(afterTheFirstWin()), 'a target');
  assert.equal(target.kind, 'exit');
  assert.equal(arrowName(target), must(CONTENT.zones.get('hideout'), 'the Hideout').name);
});

void test('no other arrow carries a name', (): void => {
  const target: ObjectiveTarget = must(objectiveTarget(afterTheFirstWin()), 'a target');
  const { leads: _leads, ...plain } = target.objective;
  assert.equal(arrowName({ ...target, objective: plain }), null);
  assert.equal(arrowName({ quest: target.quest, objective: target.objective, zone: target.zone, pos: target.pos, radius: target.radius, name: target.name, kind: 'spot' }), null);
  assert.equal(arrowName(null), null);
});

void test('the name stands behind the arrow at every angle and never touches it', (): void => {
  for (let step: number = 0; step < 64; step += 1) {
    const angle: number = (step / 64) * Math.PI * 2;
    const arrow: ArrowPlacement = { x: 700, y: 450, angle };
    const center: Point = nameBehind(arrow, BOX);
    const along: number = (center.x - arrow.x) * Math.cos(angle) + (center.y - arrow.y) * Math.sin(angle);
    assert.ok(along < 0, `angle ${angle.toFixed(2)}: the name is behind`);
    for (let back: number = 0; back <= SHAFT; back += 2) {
      const point: Point = { x: arrow.x - Math.cos(angle) * back, y: arrow.y - Math.sin(angle) * back };
      assert.ok(edgeGap(point, center, BOX) > 0, `angle ${angle.toFixed(2)}: the shaft ${back} px back runs into the name`);
    }
    assert.ok(edgeGap(arrow, center, BOX) <= ARROW_NAME.tail + 1, `angle ${angle.toFixed(2)}: the name stays close`);
  }
});

void test('the name leaves when the way itself comes into view with its own label', (): void => {
  assert.equal(placeNamesItself({ x: 1300, y: 400 }, VIEW), true);
  assert.equal(placeNamesItself({ x: 1500, y: 400 }, VIEW), false);
  assert.equal(placeNamesItself(null, VIEW), false);
});
