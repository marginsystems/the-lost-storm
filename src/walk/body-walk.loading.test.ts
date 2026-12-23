import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { Command, World } from '../../sim/world/types.ts';
import { enterZone } from '../../sim/world/zones.ts';
import type { BodyLook, WalkReport } from './body-walk.ts';
import { BODY_WALK, walkBodies } from './body-walk.ts';

const content: Content = loadContent();
const LAST: string = 'under_hall';
const LOADS_FOR_MS: number = 6000;
const LATE_BY_MS: number = 1000;

interface Plan {
  readonly loadsForMs: number;
  readonly bodiesAfterMs: number;
}

async function walkWith(plan: Plan): Promise<WalkReport> {
  const world: World = createWorld(content, { seed: 7, save: null, opening: true });
  const scene: Group = new Group();
  let clock: number = 0;
  let arrivedAt: number = Number.NEGATIVE_INFINITY;
  const inZone = (): number => clock - arrivedAt;
  const raise = (): void => {
    if (scene.children.length > 0 || inZone() < plan.bodiesAfterMs) return;
    for (const monster of world.monsters) {
      const root: Group = new Group();
      root.position.set(monster.pos.x, 0, monster.pos.z);
      root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
      scene.add(root);
    }
  };
  const send = (command: Command): void => {
    if (command.type !== 'travel') return;
    const exit = must(world.zone.exits.find((candidate): boolean => candidate.id === command.exit), command.exit);
    enterZone(world, must(content.zones.get(exit.to), exit.to), { type: 'start' });
    scene.clear();
    arrivedAt = clock;
    raise();
  };
  return walkBodies({ world, scene, send, loading: (): boolean => inZone() < plan.loadsForMs, sleep: (ms: number): Promise<void> => {
    clock += ms;
    raise();
    return Promise.resolve();
  } });
}

function looksAt(report: WalkReport, zone: string): readonly BodyLook[] {
  return report.looks.filter((entry: BodyLook): boolean => entry.zone === zone);
}

void test('monsters built while the zone still loads are not missing, however long loading takes', async (): Promise<void> => {
  const report: WalkReport = await walkWith({ loadsForMs: LOADS_FOR_MS, bodiesAfterMs: LOADS_FOR_MS });
  assert.deepEqual(report.problems, []);
  assert.equal(report.ok, true);
  assert.deepEqual(looksAt(report, LAST).map((entry: BodyLook): number => entry.afterMs), [...BODY_WALK.looks]);
  assert.ok(looksAt(report, LAST).every((entry: BodyLook): boolean => entry.live > 0));
});

void test('a monster that is missing at the moment loading ends fails the walk, even if it turns up a second later', async (): Promise<void> => {
  const report: WalkReport = await walkWith({ loadsForMs: LOADS_FOR_MS, bodiesAfterMs: LOADS_FOR_MS + LATE_BY_MS });
  assert.equal(report.ok, false);
  assert.deepEqual(looksAt(report, LAST).map((entry: BodyLook): boolean => entry.missing.length > 0), [true, false, false]);
  assert.ok(report.problems.some((problem: string): boolean => problem.startsWith(`${LAST} 0 ms after it loaded`)));
});

void test('a monster that never gets a body fails every look', async (): Promise<void> => {
  const report: WalkReport = await walkWith({ loadsForMs: LOADS_FOR_MS, bodiesAfterMs: Number.POSITIVE_INFINITY });
  assert.equal(report.ok, false);
  assert.ok(looksAt(report, LAST).every((entry: BodyLook): boolean => entry.missing.length === entry.live));
});

void test('a zone that never finishes loading stops the walk and is named', async (): Promise<void> => {
  const report: WalkReport = await walkWith({ loadsForMs: Number.POSITIVE_INFINITY, bodiesAfterMs: 0 });
  assert.equal(report.ok, false);
  assert.deepEqual(report.problems, [`hall_of_time was still loading after ${BODY_WALK.loadsWithinMs} ms`]);
  assert.deepEqual([...new Set(report.looks.map((entry: BodyLook): string => entry.zone))], ['between']);
});
