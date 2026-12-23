import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { wakeMoment } from '../../sim/world/moments.ts';
import type { MomentState, MonsterState, World } from '../../sim/world/types.ts';
import { echoesOf, fieldWorld, RAID, struck } from '../../test/moment-support.ts';
import type { FightLight, FightLightData } from './fight-light.ts';
import { createFightLight, FIGHT_LIGHTS, paletteFor, readFightLight } from './fight-light.ts';

void test('a slain storm echo lets go of storm light, whatever the light of the place it stands in', (): void => {
  const world: World = fieldWorld();
  const moment: MomentState = struck(world, RAID.id);
  wakeMoment(world, moment, true);
  const [echo]: readonly MonsterState[] = echoesOf(world, moment);
  assert.ok(echo !== undefined);
  world.player.pos = { ...echo.pos };
  const sparks: string[] = [];
  const light: FightLight = createFightLight({
    parent: new Group(),
    flash: (): void => {},
    spray: (_x: number, _y: number, _z: number, color: Color): void => void sparks.push(`#${color.getHexString()}`),
    shade: (): void => {},
    colorOf: (hex: string): Color => new Color(hex),
    glows: (): number => 4,
  });
  light.fall({ type: 'death', actorId: echo.id, team: 'monster', pos: echo.pos, direction: { x: 0, z: 1 } }, world);
  assert.deepEqual(sparks, [FIGHT_LIGHTS.echoes?.spark]);
  assert.notEqual(sparks[0], paletteFor(FIGHT_LIGHTS, 'between').spark);
});

void test('the reader refuses an echo palette that does not exist', (): void => {
  const { fallback, palettes } = FIGHT_LIGHTS;
  assert.throws((): FightLightData => readFightLight({ fallback: fallback.id, echoes: 'nowhere', palettes }), /no palette is called nowhere/);
  assert.equal(readFightLight({ fallback: fallback.id, palettes }).echoes, undefined);
});
