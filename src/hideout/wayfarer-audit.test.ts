import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditGear } from '../../sim/audit/audit.ts';
import type { GearAudit } from '../../sim/audit/audit.ts';
import { loadContent } from '../../sim/content/content.ts';
import { toSave } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { createWayfarerAudit, worldAudit } from './wayfarer-audit.ts';
import type { AuditSteps, WayfarerAudit } from './wayfarer-audit.ts';

function hero(): World {
  const world: World = createWorld(loadContent(), { seed: 3, save: null });
  world.player.allocated.push('storm_storm_bolt');
  world.player.skillPoints = 3;
  return world;
}

void test('the audit takes one step per frame and reads the same as one done at once', (): void => {
  const world: World = hero();
  let started: number = 0;
  let steps: number = 0;
  const audit: WayfarerAudit = createWayfarerAudit(function* watched(asked: World): AuditSteps {
    started += 1;
    const inner: AuditSteps = worldAudit(asked);
    let step: IteratorResult<void, GearAudit> = inner.next();
    while (step.done !== true) {
      steps += 1;
      yield;
      step = inner.next();
    }
    return step.value;
  });
  audit.frame();
  assert.equal(audit.read(), null);
  audit.ask(world);
  assert.equal(steps, 0);
  audit.frame();
  assert.equal(steps, 1);
  audit.frame();
  assert.equal(steps, 2);
  assert.deepEqual(audit.read(), auditGear(world.content, toSave(world)));
  assert.equal(audit.read(), audit.read());
  assert.equal(started, 1);
});

void test('a new question drops the old reading, and an audit that fails leaves none', (): void => {
  const world: World = hero();
  const audit: WayfarerAudit = createWayfarerAudit();
  audit.ask(world);
  assert.ok(audit.read() !== null);
  audit.ask(null);
  assert.equal(audit.read(), null);
  const broken: WayfarerAudit = createWayfarerAudit((): AuditSteps => {
    throw new Error('no save');
  });
  broken.ask(world);
  broken.frame();
  assert.equal(broken.read(), null);
});
