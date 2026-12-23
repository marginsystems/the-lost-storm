import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import { Color as Tint, Group } from 'three';
import { RAW_CONTENT } from '../../sim/content/content.ts';
import { fields, text } from '../../sim/content/read.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import type { FightLight, FightLightData, FightPalette } from './fight-light.ts';
import { createFightLight, FIGHT_LIGHT, FIGHT_LIGHTS, paletteFor, readFightLight, releaseGlow, releaseStrength, windupGlow } from './fight-light.ts';
import { telegraphGlow } from './telegraphs.ts';

const ZONE_IDS: ReadonlySet<string> = new Set<string>(RAW_CONTENT.zones.map((zone: unknown): string => text(fields(zone, 'zone'), 'id', 'zone')));

function palette(id: string, zones: readonly string[], shade: boolean): FightPalette {
  return { id, zones, windup: '#ff6a26', strike: '#ffa04a', spark: '#ffc070', fall: '#ff5a1c', shade };
}

void test('every zone a fight palette names exists, and each region gets its own palette', (): void => {
  for (const entry of FIGHT_LIGHTS.palettes) for (const zone of entry.zones) assert.ok(ZONE_IDS.has(zone), `${entry.id} names unknown zone ${zone}`);
  assert.equal(paletteFor(FIGHT_LIGHTS, 'still_reach').id, 'frost_quartz');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'still_heart').id, 'frost_quartz');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'mender_loom').id, 'parchment');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'storm_eye').id, 'storm');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'storm_rim_2').id, 'storm');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'lava_depths_3').id, 'ember');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'under_hall').id, 'ember');
  assert.equal(paletteFor(FIGHT_LIGHTS, 'no_such_zone').id, FIGHT_LIGHTS.fallback.id);
});

void test('the reader refuses a missing fallback, a zone in two palettes and a colour that is not #rrggbb', (): void => {
  const good = { fallback: 'a', palettes: [{ ...palette('a', ['x'], true) }] };
  assert.equal(readFightLight(good).fallback.id, 'a');
  assert.throws((): FightLightData => readFightLight({ ...good, fallback: 'b' }), /no palette is called b/);
  assert.throws((): FightLightData => readFightLight({ fallback: 'a', palettes: [palette('a', ['x'], true), palette('b', ['x'], false)] }), /zone x is in both a and b/);
  assert.throws((): FightLightData => readFightLight({ fallback: 'a', palettes: [{ ...palette('a', [], true), windup: 'orange' }] }), /#rrggbb/);
});

void test('the windup glow eases up from dark and peaks at the impact moment, then flares and fades out', (): void => {
  assert.equal(windupGlow(0, 1), 0);
  let last: number = 0;
  for (let step: number = 1; step <= 10; step += 1) {
    const now: number = windupGlow(step / 10, 1);
    assert.ok(now >= last);
    last = now;
  }
  assert.equal(windupGlow(1, 1), FIGHT_LIGHT.glowPeak);
  assert.ok(windupGlow(0.5, 1) < FIGHT_LIGHT.glowPeak * 0.5);
  assert.ok(releaseGlow(0, FIGHT_LIGHT.glowPeak) > FIGHT_LIGHT.glowPeak);
  assert.equal(releaseGlow(FIGHT_LIGHT.glowFade, FIGHT_LIGHT.glowPeak), 0);
});

void test('the light under an attacker never outshines the ground it is about to strike', (): void => {
  for (const share of [0.25, 0.5, 0.75, 1]) assert.ok(windupGlow(share, 1) < telegraphGlow(share, 1 - share, 0) * 0.5, String(share));
});

interface Seen {
  readonly flashes: { readonly color: string; readonly intensity: number }[];
  readonly shades: number[];
  sparks: number;
}

interface Watched {
  readonly seen: Seen;
  readonly light: FightLight;
  readonly parent: Group;
}

function watch(data: FightLightData, cap: number): Watched {
  const seen: Seen = { flashes: [], shades: [], sparks: 0 };
  const parent: Group = new Group();
  const light: FightLight = createFightLight(
    {
      parent,
      flash: (_x: number, _y: number, _z: number, color: Color, intensity: number): void => void seen.flashes.push({ color: `#${color.getHexString()}`, intensity }),
      spray: (_x: number, _y: number, _z: number, _color: Color, count: number): void => {
        seen.sparks += count;
      },
      shade: (_x: number, _z: number, radius: number): void => void seen.shades.push(radius),
      colorOf: (hex: string): Color => new Tint(hex),
      glows: (): number => cap,
    },
    data,
  );
  return { seen, light, parent };
}

function heavy(): SkillDef {
  const base: SkillDef = shapeSkill('test_heave');
  return { ...base, shake: 0.6, vfx: { ...base.vfx, light: 0.5 } };
}

function impact(actor: MonsterState, skill: SkillDef, echo: boolean): Extract<WorldEvent, { type: 'skill_impact' }> {
  return { type: 'skill_impact', actorId: actor.id, team: 'monster', skill, origin: actor.pos, direction: { x: 0, z: 1 }, hits: 1, echo };
}

void test('windup glows stay within the cap, go to the nearest casters and leave the scene once released', (): void => {
  const world: World = shapeArena([]);
  const near: MonsterState = dummy(world, offset(2, 0));
  const middle: MonsterState = dummy(world, offset(5, 0));
  const far: MonsterState = dummy(world, offset(12, 0));
  const { light, parent } = watch({ fallback: palette('here', [world.zone.id], false), palettes: [palette('here', [world.zone.id], false)] }, 2);
  light.windup(far, heavy(), 1, world);
  light.windup(middle, heavy(), 1, world);
  light.windup(near, heavy(), 1, world);
  assert.equal(parent.children.length, 3);
  light.update(FIGHT_LIGHT.glowSettle + 0.01, world);
  assert.equal(parent.children.length, 2);
  const placed: number[] = parent.children.map((child): number => Math.round(child.position.x - offset(0, 0).x)).toSorted((a: number, b: number): number => a - b);
  assert.deepEqual(placed, [2, 5]);
  light.release(impact(near, heavy(), false), world);
  light.cancel(middle.id);
  light.update(Math.max(FIGHT_LIGHT.glowFade, FIGHT_LIGHT.glowSettle) + 0.01, world);
  assert.equal(parent.children.length, 0);
  assert.equal(light.active, 0);
});

void test('a heavy release flashes the region strike colour, a light one or an echo does not', (): void => {
  const world: World = shapeArena([]);
  const brute: MonsterState = dummy(world, offset(3, 0));
  const here: FightPalette = { ...palette('here', [world.zone.id], false), strike: '#9fe8ff' };
  const { seen, light } = watch({ fallback: here, palettes: [here] }, 4);
  light.release(impact(brute, heavy(), false), world);
  assert.deepEqual(seen.flashes, [{ color: '#9fe8ff', intensity: releaseStrength(heavy()) }]);
  light.release(impact(brute, { ...heavy(), shake: 0.1 }, false), world);
  light.release(impact(brute, heavy(), true), world);
  assert.equal(seen.flashes.length, 1);
});

void test('a death casts shadow only where the palette asks for it, and an elite death flashes the fall colour', (): void => {
  const world: World = shapeArena([]);
  const plain: MonsterState = dummy(world, offset(3, 0));
  const eliteBase: MonsterState = dummy(world, offset(4, 0));
  const elite: MonsterState = { ...eliteBase, def: { ...eliteBase.def, mods: ['stormlit'] } };
  world.monsters = [plain, elite];
  const shadowed: FightPalette = { ...palette('dark', [world.zone.id], true), fall: '#6c6cff' };
  const { seen, light } = watch({ fallback: shadowed, palettes: [shadowed] }, 4);
  light.fall({ type: 'death', actorId: plain.id, team: 'monster', pos: plain.pos, direction: { x: 0, z: 1 } }, world);
  assert.equal(seen.shades.length, 1);
  assert.equal(seen.flashes.length, 0);
  light.fall({ type: 'death', actorId: elite.id, team: 'monster', pos: elite.pos, direction: { x: 0, z: 1 } }, world);
  assert.deepEqual(seen.flashes.map((flash): string => flash.color), ['#6c6cff']);
  const bright: FightPalette = palette('bright', [world.zone.id], false);
  const other: Watched = watch({ fallback: bright, palettes: [bright] }, 4);
  other.light.fall({ type: 'death', actorId: plain.id, team: 'monster', pos: plain.pos, direction: { x: 0, z: 1 } }, world);
  assert.equal(other.seen.shades.length, 0);
  assert.ok(other.seen.sparks > 0);
});

void test('a death settles its windup glow even when it falls out of range of any burst', (): void => {
  const world: World = shapeArena([]);
  const caster: MonsterState = dummy(world, offset(3, 0));
  const here: FightPalette = palette('here', [world.zone.id], false);
  const { seen, light, parent } = watch({ fallback: here, palettes: [here] }, 4);
  light.windup(caster, heavy(), 2, world);
  light.update(0.5, world);
  const away = { x: world.player.pos.x + FIGHT_LIGHT.fallRange + 5, z: world.player.pos.z };
  light.fall({ type: 'death', actorId: caster.id, team: 'monster', pos: away, direction: { x: 0, z: 1 } }, world);
  assert.equal(seen.sparks, FIGHT_LIGHT.moteCount);
  light.update(FIGHT_LIGHT.glowSettle + 0.01, world);
  assert.equal(parent.children.length, 0);
});
