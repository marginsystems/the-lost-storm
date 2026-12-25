import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import { offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { FireBursts } from './fire-burst.ts';
import { createFireBursts, FIRE } from './fire-burst.ts';
import type { ParticleSystem } from './particles.ts';
import type { Spray } from './spark-spray.ts';

const QUIET: ParticleSystem = { burst: (): void => undefined, setDensity: (): void => undefined, update: (): void => undefined, clear: (): void => undefined };

interface Thrown {
  readonly color: string;
  readonly count: number;
}

interface Watched {
  readonly bursts: FireBursts;
  readonly sparks: Thrown[];
  readonly embers: Thrown[];
}

function watch(): Watched {
  const sparks: Thrown[] = [];
  const embers: Thrown[] = [];
  const parent: Group = new Group();
  const note = (list: Thrown[]): Spray => (_x: number, _y: number, _z: number, color: Color, count: number): void => void list.push({ color: `#${color.getHexString()}`, count });
  const kit: EffectKit = createEffectKit(parent, QUIET, (): void => undefined, () => KIT_BUDGETS.desktop);
  const bursts: FireBursts = createFireBursts({ parent, kit, spray: (): void => undefined, sparks: note(sparks), flame: (): void => undefined, embers: note(embers), flashLight: (): void => undefined, colorOf: (hex: string): Color => new Color(hex), trauma: (): void => undefined });
  return { bursts, sparks, embers };
}

function total(list: readonly Thrown[]): number {
  return list.reduce((sum: number, one: Thrown): number => sum + one.count, 0);
}

function lit(id: string): { readonly world: World; readonly area: AreaState } {
  const world: World = shapeArena([id]);
  run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }]);
  return { world, area: must(world.areas[0], id) };
}

void test('each tick of a fire throws embers and no hit streaks', (): void => {
  const { bursts, sparks, embers } = watch();
  bursts.tick(0, 0, shapeSkill('fire_burst'));
  assert.equal(total(embers), FIRE.tickEmbers);
  assert.deepEqual(sparks, []);
});

void test('a tick of venom throws its own green sparks and no embers of fire', (): void => {
  const { bursts, sparks, embers } = watch();
  const venom: SkillDef = shapeSkill('swamp_venom');
  assert.equal(venom.burn?.kind, 'venom');
  bursts.tick(0, 0, venom);
  assert.deepEqual(embers, []);
  assert.deepEqual(sparks, [{ color: venom.vfx.color, count: FIRE.tickVenom }]);
});

void test('the ground fires throw embers while they burn and no hit streaks', (): void => {
  for (const id of ['fire_burst', 'fire_slam_line', 'firewall_segment']) {
    const { bursts, sparks, embers } = watch();
    const { world, area } = lit(id);
    bursts.blast(area);
    for (let frame: number = 0; frame < 80; frame += 1) bursts.update(1 / 60, world);
    assert.ok(total(embers) > 0, id);
    assert.deepEqual(sparks, [], id);
    bursts.clear();
  }
});
