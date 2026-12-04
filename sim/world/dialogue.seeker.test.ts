import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Condition, Content, ZoneDef, ZoneNpc, ZoneVoice } from '../content/types.ts';
import { advanceDialogue, openDialogue } from './dialogue.ts';
import { stepWorld } from './step.ts';
import type { NpcState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const SEEKER: string = 'timekeeper_seeker';
const DT: number = 1 / 60;
const NEAR: number = 2;

function seekerZones(): ZoneDef[] {
  return [...content.zones.values()].filter((zone: ZoneDef): boolean => zone.npcs.some((placed: ZoneNpc): boolean => placed.npc === SEEKER));
}

function placement(zone: ZoneDef): ZoneNpc {
  return must(
    zone.npcs.find((placed: ZoneNpc): boolean => placed.npc === SEEKER),
    `${zone.id} seeker`,
  );
}

function seekerVoice(zone: ZoneDef): ZoneVoice {
  return must(
    zone.voices.find((voice: ZoneVoice): boolean => voice.lines.some((line: string): boolean => content.lines.get(line)?.speaker === SEEKER)),
    `${zone.id} voice of the seeker`,
  );
}

function heardOnly(when: readonly Condition[]): Condition[] {
  return when.filter((condition: Condition): boolean => condition.type === 'heard');
}

function onlyHeardGates(zone: ZoneDef): Content {
  const npcs: ZoneNpc[] = zone.npcs.map((placed: ZoneNpc): ZoneNpc => (placed.npc === SEEKER ? { ...placed, when: heardOnly(placed.when) } : placed));
  const voices: ZoneVoice[] = zone.voices.map((voice: ZoneVoice): ZoneVoice => ({ ...voice, when: heardOnly(voice.when) }));
  return { ...content, zones: new Map<string, ZoneDef>([...content.zones, [zone.id, { ...zone, npcs, voices }]]) };
}

function standBeside(zone: ZoneDef, flags: Readonly<Record<string, string>>, from: Content = content): World {
  const world: World = withoutGlitches(worldIn(from, zone.id, 7));
  for (const [flag, value] of Object.entries(flags)) world.player.flags[flag] = value;
  const placed: ZoneNpc = placement(zone);
  world.player.pos.x = placed.x + NEAR;
  world.player.pos.z = placed.z;
  world.monsters = [];
  return world;
}

function seekerIn(world: World): NpcState | undefined {
  return world.npcs.find((npc: NpcState): boolean => npc.def.id === SEEKER);
}

function run(world: World, seconds: number): void {
  for (let frame: number = 0; frame < Math.round(seconds / DT); frame += 1) {
    world.monsters = [];
    stepWorld(world, [], DT);
  }
}

function spoken(world: World): string[] {
  return world.events.flatMap((event: WorldEvent): string[] => (event.type === 'dialogue_line' ? [event.line.id] : []));
}

void test('the Seeker stays where he stands while the hero walks right up to him, until he has been heard', (): void => {
  const zone: ZoneDef = zoneOf(content, 'still_reach_3');
  const world: World = standBeside(zone, {});
  run(world, 1);
  run(world, 6);
  const seeker: NpcState = must(seekerIn(world), 'seeker');
  assert.equal(seeker.fade, 1);
});

void test('clicking the Seeker speaks the line his place called out, and he eases away only after it is heard', (): void => {
  for (const zone of seekerZones()) {
    const placed: ZoneNpc = placement(zone);
    const world: World = standBeside(zone, {}, onlyHeardGates(zone));
    run(world, DT);
    const seeker: NpcState = must(seekerIn(world), `${zone.id} seeker`);
    world.events = [];
    openDialogue(world, seeker);
    const said: string[] = spoken(world);
    assert.ok(said.length > 0, zone.id);
    assert.ok(seekerVoice(zone).lines.some((line: string): boolean => said.includes(line)), `${zone.id} says ${said.join(', ')}`);
    while (world.dialogue !== null) advanceDialogue(world);
    if (heardOnly(placed.when).length === 0) continue;
    run(world, placed.leave + DT * 4);
    assert.equal(seekerIn(world), undefined, zone.id);
  }
});

void test('a hero who walked past the Seeker before can go back and click him to hear the line again', (): void => {
  const zone: ZoneDef = zoneOf(content, 'still_reach_3');
  const world: World = standBeside(zone, { seeker_reach_seen: 'seen' });
  world.player.heard.push(seekerVoice(zone).id);
  run(world, DT);
  const seeker: NpcState = must(seekerIn(world), 'seeker');
  world.events = [];
  openDialogue(world, seeker);
  assert.deepEqual(spoken(world), ['timekeeper_seeker_face']);
});
