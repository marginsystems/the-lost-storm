import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { cuesForEvent } from './audio.ts';
import type { SoundCue } from './audio.ts';
import type { AudioDef, WeaponCue } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant } from './content/types.ts';
import type { Vec2 } from './math.ts';
import { resolveSkill } from './stats.ts';
import { offenceOf } from './world/combat.ts';
import type { AreaStage, World } from './world/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);
const AWAY: Vec2 = { x: 3, z: 4 };
const LIGHTNING: ReadonlySet<string> = new Set<string>(['electric_crackle', 'thunder_crack', 'bolt_impact']);
const PUNCH: ReadonlySet<string> = new Set<string>(['ground_boom', 'bellows_boom', 'bellows_blast', 'banked_fire_surge']);
const BLADE: ReadonlySet<string> = new Set<string>(['heavy_whoosh', 'sword_swing_light']);

function skill(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

function variantOf(from: string, becomes: string): SkillDef {
  const node: SkillTreeNodeDef = must(content.skillTree.find((candidate: SkillTreeNodeDef): boolean => candidate.variants.some((entry: SkillVariant): boolean => entry.skill === from && entry.becomes === becomes)), becomes);
  return resolveSkill(content, skill(from), [node.id], [], [], 'heavy');
}

function sounds(cues: readonly SoundCue[]): string[] {
  return cues.map((cue: SoundCue): string => cue.sound);
}

function started(world: World, cast: SkillDef): readonly SoundCue[] {
  return cuesForEvent(audio, world, { type: 'skill_start', actorId: world.player.id, skill: cast, direction: AWAY, windup: 0.1, recovery: 0.1 });
}

function impact(world: World, cast: SkillDef): readonly SoundCue[] {
  return cuesForEvent(audio, world, { type: 'skill_impact', actorId: world.player.id, team: 'player', skill: cast, origin: world.player.pos, direction: AWAY, hits: 1, echo: false });
}

function area(world: World, cast: SkillDef, stage: AreaStage): readonly SoundCue[] {
  const at: Vec2 = { x: world.player.pos.x, z: world.player.pos.z };
  return cuesForEvent(audio, world, { type: 'area', area: { id: 1, ownerId: world.player.id, from: at, skill: cast, offence: offenceOf(world.player), pos: at, toward: { x: 0, z: 1 }, reach: 0, timeLeft: 1, pulseLeft: 1, pulses: 0 }, stage, hits: 0 });
}

function hit(world: World, cast: SkillDef): readonly SoundCue[] {
  return cuesForEvent(audio, world, { type: 'damage', targetId: world.player.id, sourceId: world.player.id, targetTeam: 'player', amount: 5, crit: false, killed: false, pos: AWAY, direction: AWAY, skill: cast, burn: false, shoveGraced: false });
}

function tableSounds(list: readonly WeaponCue[] | undefined): readonly string[] {
  return (list ?? []).map((cue: WeaponCue): string => cue.sound);
}

void test('Ember Swift takes off like a bird, never the shared ignite a Firewall segment plays', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const heard: string[] = sounds(started(world, skill('ember_swift')));
  assert.deepEqual(heard, ['ember_swift_takeoff']);
  const segment: readonly string[] = tableSounds(audio.areaStart.get('firewall_segment'));
  assert.ok(segment.length > 0);
  assert.ok(heard.every((sound: string): boolean => !segment.includes(sound)));
});

void test('Ember Swift lands in a flare of fire, never the concussive crash Fire Slam stopped using', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const landing: SkillDef = skill('ember_swift_landing');
  const landed: string[] = sounds(impact(world, landing));
  assert.deepEqual(landed, ['ember_swift_landing']);
  assert.ok(sounds(hit(world, landing)).includes('fire_strike'));
  for (const sound of landed) assert.ok(sound !== 'fire_slam_crash' && !PUNCH.has(sound), sound);
});

void test('Fire Burst catches like a torch and blooms like a fireball, never the punch it used to throw', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const burst: SkillDef = skill('fire_burst');
  assert.deepEqual(sounds(started(world, burst)), ['fire_burst_ignite']);
  assert.deepEqual(sounds(area(world, burst, 'start')), ['fire_burst_bloom']);
  assert.ok(sounds(hit(world, burst)).includes('fire_strike'));
});

void test('Bellows blasts and hits like fire, never like the Thunderclap lightning or ground punch it replaces', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const bellows: SkillDef = variantOf('thunderclap', 'bellows');
  assert.equal(bellows.form, 'bellows');
  const blast: string[] = sounds(impact(world, bellows));
  const burst: string[] = sounds(area(world, bellows, 'start'));
  const struck: string[] = sounds(hit(world, bellows));
  assert.deepEqual(blast, ['bellows_gust']);
  assert.deepEqual(burst, ['bellows_flare']);
  assert.ok(struck.includes('fire_strike'));
  for (const sound of [...blast, ...burst, ...struck]) {
    assert.ok(!LIGHTNING.has(sound), sound);
    assert.ok(!PUNCH.has(sound), sound);
  }
});

void test('Banked Fire rises like a ring of fire and every strike burns, never the low thump it used to cast with', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const banked: SkillDef = skill('banked_fire');
  const cast: string[] = sounds(started(world, banked));
  const struck: string[] = sounds(hit(world, banked));
  assert.deepEqual(cast, ['banked_fire_rise']);
  assert.ok(struck.includes('fire_strike'));
  assert.ok(tableSounds(audio.areaStart.get('hearth_aura')).includes('banked_fire_rise'));
  for (const sound of [...cast, ...struck, ...tableSounds(audio.areaStart.get('hearth_aura'))]) assert.ok(!PUNCH.has(sound), sound);
});

void test('Firewheel turns with a swirl of flame and hits like fire, never the blade whoosh of the Heaving Cleave it turns', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const firewheel: SkillDef = variantOf('cleave_heave', 'cleave_firewheel');
  const turned: string[] = sounds(started(world, firewheel));
  const struck: string[] = sounds(hit(world, firewheel));
  assert.deepEqual(turned, ['firewheel_turn', 'fire_crack']);
  assert.ok(struck.includes('fire_strike'));
  for (const sound of [...turned, ...struck]) assert.ok(!BLADE.has(sound), sound);
});

void test('Flashover cries and launches its birds like birds, and its birds burst and hit like fire', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const flashover: SkillDef = variantOf('banked_fire', 'flashover');
  assert.equal(flashover.form, 'flashover');
  const launched: readonly SoundCue[] = cuesForEvent(audio, world, {
    type: 'projectile_spawn',
    projectile: { id: 1, ownerId: world.player.id, from: AWAY, team: 'player', faction: null, skill: flashover, damageMin: 1, damageMax: 2, damagePercent: 0, critChance: 0, critMultiplier: 1.5, pos: AWAY, direction: { x: 0, z: 1 }, distanceLeft: 10, pierceLeft: 0, hitIds: [], echo: false },
  });
  assert.deepEqual(sounds(launched), ['firebird_wings']);
  assert.ok(sounds(hit(world, flashover)).includes('fire_strike'));
  assert.deepEqual(sounds(started(world, flashover)), ['firebird_cry']);
  assert.deepEqual(sounds(impact(world, skill('flashover_burst'))), ['flashover_burst']);
});

void test('a Fire Slam line can ignite while the slam that split it is still sounding', (): void => {
  const line: readonly WeaponCue[] = must(audio.areaStart.get('fire_slam_line'), 'fire_slam_line');
  const slam: readonly WeaponCue[] = must(audio.skillStart.get('thunderclap_gathered'), 'thunderclap_gathered');
  for (const cue of line) {
    const sharing: number = slam.filter((other: WeaponCue): boolean => other.sound === cue.sound).length;
    assert.ok(cue.maxVoices > sharing, cue.sound);
  }
});
