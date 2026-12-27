import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena } from '../../test/arena-support.ts';
import type { PathEntry } from './glitch-types.ts';
import { compactPath, PATH_LOG, recordPath } from './path-log.ts';
import type { WorldEvent } from './types.ts';

void test('compactPath without steps keeps the exact tail and with steps thins older steps first', (): void => {
  const kills: PathEntry[] = Array.from({ length: 1205 }, (_: unknown, i: number): PathEntry => ({ t: i, zone: 'still_reach', x: 0, z: 0, act: 'kill' }));
  const trimmed: PathEntry[] = compactPath(kills, PATH_LOG.cap);
  assert.equal(trimmed.length, PATH_LOG.cap);
  assert.equal(trimmed[0]?.t, 5);
  assert.equal(trimmed.at(-1)?.t, 1204);

  const mixed: PathEntry[] = [
    { t: 0, zone: 'still_reach', x: 0, z: 0, act: 'step' },
    { t: 1, zone: 'still_reach', x: 1, z: 0, act: 'step' },
    { t: 2, zone: 'still_reach', x: 2, z: 0, act: 'kill' },
    { t: 3, zone: 'still_reach', x: 3, z: 0, act: 'kill' },
    { t: 4, zone: 'still_reach', x: 4, z: 0, act: 'step' },
  ];
  const kept: PathEntry[] = compactPath(mixed, 3);
  assert.deepEqual(kept.map((entry: PathEntry): number => entry.t), [2, 3, 4]);
});

void test('recordPath logs notable events and ignores path_marked events pushed during recording', (): void => {
  const world = arena(23, ARENA_CONTENT);
  world.path.entries = [{ t: 0, zone: world.zone.id, x: world.player.pos.x, z: world.player.pos.z, act: 'step' }];
  world.events.push({ type: 'death', actorId: 55, team: 'monster', pos: ARENA_CENTRE, direction: { x: 0, z: 1 } });
  recordPath(world, 0.5);
  assert.equal(world.path.entries.length, 2);
  assert.equal(world.path.entries[1]?.act, 'kill');
  assert.equal(world.events.filter((event: WorldEvent): boolean => event.type === 'path_marked').length, 1);
});
