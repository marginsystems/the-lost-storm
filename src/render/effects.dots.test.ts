import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { cast, offset, shapeArena, SHAPE_CONTENT, SHAPE_DT, run } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { Effects } from './effects.ts';
import { createEffects } from './effects.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { BurstOptions } from './particles.ts';

interface Stage {
  readonly effects: Effects;
  readonly dots: BurstOptions[];
}

function stage(): Stage {
  const dots: BurstOptions[] = [];
  const particles = { burst: (burst: BurstOptions): void => void dots.push({ ...burst }), setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };
  const effects: Effects = createEffects(new Scene(), particles, createIsoCamera(new PerspectiveCamera(), { width: 1720, height: 1000 }, (): boolean => false), (): void => undefined, (): boolean => false);
  return { effects, dots };
}

function skillOf(id: string): SkillDef {
  return must(SHAPE_CONTENT.skills.get(id), id);
}

void test('the first spells gather for their cast without a single round dot', (): void => {
  for (const id of ['storm_bolt', 'forkline', 'thunderclap', 'static_field']) {
    const world: World = shapeArena([id]);
    const { effects, dots } = stage();
    const begun: readonly WorldEvent[] = [...cast(world, 0, offset(3, 0)), ...run(world, SHAPE_DT * 4)].filter((event: WorldEvent): boolean => event.type === 'skill_start');
    assert.equal(begun.length, 1, id);
    effects.handle(begun, world);
    assert.deepEqual(dots, [], id);
  }
});

void test('a fire slam leaves only its one soft bloom to the round particles, and a slam of dust keeps its dust', (): void => {
  const world: World = shapeArena(['thunderclap']);
  const slammed = (id: string): readonly BurstOptions[] => {
    const { effects, dots } = stage();
    effects.handle([{ type: 'skill_impact', actorId: world.player.id, team: 'player', skill: skillOf(id), origin: { ...world.player.pos }, direction: { x: 0, z: 1 }, hits: 0, echo: false }], world);
    return dots;
  };
  assert.equal(slammed('thunderclap').reduce((sum: number, { count }: BurstOptions): number => sum + count, 0), 1);
  assert.ok(slammed('colossus_slam').length > 1);
});
