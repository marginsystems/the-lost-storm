import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cuesForEvent } from '../../sim/audio.ts';
import type { SoundCue } from '../../sim/audio.ts';
import { loadAudio } from '../../sim/content/audio.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { floorCells, tileAtCell } from '../../sim/nav/layout.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { heroFootfall } from './hero-footfall.ts';
import type { BurstOptions } from './particles.ts';
import { floatsOnWater, inStillWater, STILL_FOOT, stillFootfall } from './still-steps.ts';
import { STILL_STEP_SLOTS } from './still-water.ts';
import type { StaticPlacement } from './zone-placements.ts';
import { staticPlacements } from './zone-placements.ts';

const content: Content = loadContent();
const CAVES: readonly string[] = ['under_hall', 'under_hall_2', 'under_hall_3'];
const world: World = worldIn(content, 'under_hall', 5);

function middle(zone: ZoneDef, wet: boolean): Vec2 {
  for (const { column, row } of floorCells(zone)) {
    const at: Vec2 = { x: (column + 0.5) * zone.cellSize, z: (row + 0.5) * zone.cellSize };
    const stands: boolean = content.surfaces.get(zone.floors[tileAtCell(zone, column, row)] ?? '')?.still === true;
    if (wet ? stands : !inStillWater(content, zone, at, STILL_FOOT.clear)) return at;
  }
  throw new Error(`no ${wet ? 'lake' : 'dry ground'} in ${zone.id}`);
}

function edge(zone: ZoneDef): Vec2 {
  for (const { column, row } of floorCells(zone)) {
    const lake: boolean = content.surfaces.get(zone.floors[tileAtCell(zone, column, row)] ?? '')?.still === true;
    const left: boolean = content.surfaces.get(zone.floors[tileAtCell(zone, column - 1, row)] ?? '')?.still === true;
    if (lake && !left) return { x: column * zone.cellSize, z: (row + 0.5) * zone.cellSize };
  }
  throw new Error(`no shore in ${zone.id}`);
}

function pressed(at: Vec2): number {
  return STILL_STEP_SLOTS.filter((slot): boolean => slot.x === at.x && slot.y === at.z && slot.w === 1).length;
}

void test('a step in a lake leaves one ring where the foot lands and lifts drops, and only the drops rest for reduced motion', (): void => {
  const at: Vec2 = middle(world.zone, true);
  const bursts: BurstOptions[] = [];
  const particles = { burst(options: BurstOptions): void { bursts.push(options); } };
  heroFootfall(particles, world, { type: 'hero_step', hero: world.player.id, pos: at, stride: { x: 1, z: 0 } }, false);
  assert.equal(pressed(at), 1);
  assert.equal(bursts.length, 1);
  assert.equal(must(bursts[0], 'drops').x, at.x);
  heroFootfall(particles, world, { type: 'hero_step', hero: world.player.id, pos: at, stride: { x: 1, z: 0 } }, true);
  assert.equal(pressed(at), 2);
  assert.equal(bursts.length, 1);
});

void test('a step on dry ground leaves no ring', (): void => {
  const at: Vec2 = middle(world.zone, false);
  assert.equal(stillFootfall({ burst(): void { throw new Error('drops on dry ground'); } }, world, at, { x: 1, z: 0 }, false), false);
  assert.equal(pressed(at), 0);
});

void test('the water a foot meets reaches a little past the tile of the lake and ends there', (): void => {
  const shore: Vec2 = edge(world.zone);
  const out = (metres: number): boolean => inStillWater(content, world.zone, { x: shore.x - metres, z: shore.z }, STILL_FOOT.wade);
  assert.equal(out(STILL_FOOT.wade - 0.05), true);
  assert.equal(inStillWater(content, world.zone, { x: shore.x - 0.1, z: shore.z }, 0), false);
});

void test('a foot in a lake wades', (): void => {
  for (const id of CAVES) {
    const cave: World = worldIn(content, id, 5);
    const cues: readonly SoundCue[] = cuesForEvent(loadAudio(content), cave, { type: 'hero_step', hero: cave.player.id, pos: middle(cave.zone, true), stride: { x: 1, z: 0 } });
    assert.deepEqual(cues.map((cue: SoundCue): string => cue.sound), ['footstep_wade'], id);
  }
});

void test('moss, pebbles and puddles strewn by chance keep off the lakes, and everything that stands stays where it was', (): void => {
  for (const id of CAVES) {
    const zone: ZoneDef = must(content.zones.get(id), id);
    const pieces: readonly StaticPlacement[] = staticPlacements(content, zone, 1);
    const gone: readonly StaticPlacement[] = pieces.filter((piece: StaticPlacement): boolean => floatsOnWater(content, zone, piece));
    assert.ok(gone.length < pieces.length / 10, `${id} ${gone.length} of ${pieces.length}`);
    for (const piece of gone) assert.equal(content.props.get(piece.prop)?.groundPatch, true, piece.prop);
    for (const piece of pieces) if (!gone.includes(piece) && content.props.get(piece.prop)?.groundPatch === true) assert.equal(inStillWater(content, zone, piece, STILL_FOOT.clear), false);
  }
  const at: Vec2 = middle(world.zone, true);
  const patch: string = must([...content.props.values()].find((prop): boolean => prop.groundPatch === true), 'ground patch').id;
  const solid: string = must([...content.props.values()].find((prop): boolean => prop.groundPatch !== true), 'solid prop').id;
  assert.equal(floatsOnWater(content, world.zone, { prop: patch, ...at }), true);
  assert.equal(floatsOnWater(content, world.zone, { prop: solid, ...at }), false);
  assert.equal(floatsOnWater(content, world.zone, { prop: patch, ...middle(world.zone, false) }), false);
});
