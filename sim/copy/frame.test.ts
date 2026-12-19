import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef, ZoneDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { nearestWalkable } from '../nav/grid.ts';
import type { Command } from '../world/command-types.ts';
import { createWorld } from '../world/create.ts';
import { choicesOpen } from '../world/death.ts';
import { joinParty } from '../world/party-join.ts';
import { stepWorld } from '../world/step.ts';
import type { MonsterState, PlayerState, World, WorldEvent } from '../world/types.ts';
import { enterZone } from '../world/zones.ts';
import { contentIndex, encodeValue } from './codec.ts';
import { PRIVATE_EVENTS, eventsFor, readEvents, seenBy } from './events.ts';
import type { CopyFrame, CopySent, EntityChange } from './frame.ts';
import { applyFrame, frameFor, freshSent, readCopyFrame } from './frame.ts';
import { OTHER_HERO_FIELDS } from './lists.ts';

const FIGHT = { zone: 'under_hall', seed: 7, clientSeed: 99, steps: 240, dt: 1 / 30, every: 6, reach: 2.5, weaken: 40, weakened: 4, level: 12, life: 400, search: 6 } as const;

const BUDGET = { first: 80000, mean: 4000 } as const;

interface Member {
  readonly id: number;
  readonly sent: CopySent;
  readonly world: World;
  readonly frames: number[];
}

function nearestMonster(world: World, hero: PlayerState): MonsterState | null {
  let best: MonsterState | null = null;
  for (const monster of world.monsters) {
    if (!monster.alive) continue;
    if (best === null || Math.hypot(monster.pos.x - hero.pos.x, monster.pos.z - hero.pos.z) < Math.hypot(best.pos.x - hero.pos.x, best.pos.z - hero.pos.z)) best = monster;
  }
  return best;
}

function orders(world: World, step: number): Command[] {
  if (step % FIGHT.every !== 0) return [];
  const commands: Command[] = [];
  for (const hero of world.heroes) {
    if (!hero.alive) {
      if (choicesOpen(world, hero)) commands.push({ type: 'respawn', choice: 'checkpoint', by: hero.id });
      continue;
    }
    const target: MonsterState | null = nearestMonster(world, hero);
    if (target === null) continue;
    const gap: number = Math.hypot(target.pos.x - hero.pos.x, target.pos.z - hero.pos.z);
    commands.push(gap <= FIGHT.reach ? { type: 'skill', slot: 0, aim: { ...target.pos }, targetId: target.id, by: hero.id } : { type: 'move', held: false, dest: { ...target.pos }, by: hero.id });
  }
  return commands;
}

function walkableNear(world: World, point: Vec2): Vec2 {
  const found: Vec2 | null = nearestWalkable(world.grid, point, FIGHT.search);
  assert.ok(found !== null, 'there is floor near the pack');
  return found;
}

function party(content: Content): World {
  const world: World = worldIn(content, FIGHT.zone, FIGHT.seed);
  const first: MonsterState | undefined = world.monsters[0];
  assert.ok(first !== undefined, 'the zone has monsters');
  const beside: Vec2 = walkableNear(world, { x: first.pos.x + 3, z: first.pos.z });
  world.player.pos = { ...beside };
  joinParty(world, null, walkableNear(world, { x: beside.x + 1.5, z: beside.z }));
  for (const hero of world.heroes) {
    hero.level = FIGHT.level;
    hero.maxLife = FIGHT.life;
    hero.life = FIGHT.life;
  }
  return world;
}

function memberWorld(content: Content, zone: ZoneDef): World {
  const world: World = createWorld(content, { seed: FIGHT.clientSeed, save: null });
  enterZone(world, zone, { type: 'start' });
  return world;
}

function sameView(server: World, client: World, id: number): void {
  const fromServer: CopyFrame = frameFor(server, id, freshSent());
  const fromClient: CopyFrame = frameFor(client, id, freshSent());
  assert.deepEqual(fromClient, fromServer);
}

function plain(world: World, events: readonly WorldEvent[]): string {
  const index = contentIndex(world.content);
  return JSON.stringify(events.map((event: WorldEvent): unknown => encodeValue(index, event)));
}

function noForeignLoot(frame: CopyFrame, events: readonly WorldEvent[], id: number): void {
  for (const change of frame.lists.heroes?.changed ?? []) for (const key of Object.keys(change.fields)) assert.ok(OTHER_HERO_FIELDS.includes(key), `another hero's ${key} was sent`);
  for (const change of frame.lists.ground?.changed ?? []) {
    const owner: unknown = change.fields.owner;
    assert.ok(owner === undefined || owner === id, `another hero's drop was sent: ${String(owner)}`);
  }
  for (const event of events) {
    if (event.type === 'drop') assert.ok(event.ground.owner === undefined || event.ground.owner === id);
    if (PRIVATE_EVENTS.has(event.type) && 'hero' in event) assert.equal(event.hero, id);
  }
}

void test('each member of a fighting party sees the same world through frames as the copy that was stepped', (): void => {
  const content: Content = loadContent();
  const server: World = party(content);
  const members: Member[] = server.heroes.map((hero: PlayerState): Member => ({ id: hero.id, sent: freshSent(), world: memberWorld(content, server.zone), frames: [] }));
  let drops: number = 0;
  let deaths: number = 0;
  for (let step: number = 0; step < FIGHT.steps; step += 1) {
    if (step % FIGHT.weaken === 0) for (const monster of server.monsters.filter((each: MonsterState): boolean => each.alive).slice(0, FIGHT.weakened)) monster.life = 1;
    const events: WorldEvent[] = stepWorld(server, orders(server, step), FIGHT.dt);
    drops += events.filter((event: WorldEvent): boolean => event.type === 'drop').length;
    deaths += events.filter((event: WorldEvent): boolean => event.type === 'death').length;
    for (const member of members) {
      const text: string = JSON.stringify(frameFor(server, member.id, member.sent));
      member.frames.push(text.length);
      const frame: CopyFrame = readCopyFrame(JSON.parse(text));
      applyFrame(member.world, frame, member.id);
      const sent: unknown = JSON.parse(JSON.stringify(eventsFor(server, events, member.id)));
      assert.ok(Array.isArray(sent));
      const heard: WorldEvent[] = readEvents(member.world, sent);
      noForeignLoot(frame, heard, member.id);
      assert.equal(plain(member.world, heard), plain(server, events.filter((event: WorldEvent): boolean => seenBy(event, member.id, server.player.id))));
      sameView(server, member.world, member.id);
    }
  }
  for (const member of members) {
    const later: number[] = member.frames.slice(1);
    const mean: number = later.reduce((total: number, bytes: number): number => total + bytes, 0) / later.length;
    assert.ok((member.frames[0] ?? 0) <= BUDGET.first, `the first frame is ${String(member.frames[0])} bytes`);
    assert.ok(mean <= BUDGET.mean, `frames average ${mean.toFixed(0)} bytes`);
  }
  assert.ok(deaths > 0, 'monsters died in the fight');
  assert.ok(drops > 0, 'loot fell in the fight');
});

void test('a member follows the copy into another zone and draws its floor', (): void => {
  const content: Content = loadContent();
  const server: World = party(content);
  const id: number = server.player.id;
  const sent: CopySent = freshSent();
  const member: World = memberWorld(content, server.zone);
  applyFrame(member, readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, id, sent)))), id);
  const next: ZoneDef | undefined = [...content.zones.values()].find((zone: ZoneDef): boolean => zone !== server.zone && zone.kind === 'wild');
  assert.ok(next !== undefined, 'there is another wild zone');
  enterZone(server, next, { type: 'start' });
  stepWorld(server, [], FIGHT.dt);
  applyFrame(member, readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, id, sent)))), id);
  assert.equal(member.zone, next);
  assert.deepEqual(member.grid.walkable, server.grid.walkable);
  sameView(server, member, id);
});

void test('a frame meant for another hero is refused before it touches the world', (): void => {
  const content: Content = loadContent();
  const server: World = party(content);
  const other: PlayerState | undefined = server.heroes[1];
  assert.ok(other !== undefined, 'the party has a second hero');
  const member: World = memberWorld(content, server.zone);
  const before: number = member.player.gold;
  assert.throws((): void => applyFrame(member, frameFor(server, other.id, freshSent()), server.player.id));
  assert.equal(member.player.gold, before);
  assert.notEqual(member.player.id, other.id);
});

void test('another hero keeps spin speed and momentum across party updates without sharing unrelated stats', (): void => {
  const content: Content = loadContent();
  const server: World = party(content);
  const client: World = memberWorld(content, server.zone);
  const sent: CopySent = freshSent();
  const other: PlayerState | undefined = server.heroes[1];
  const spin: SkillDef | undefined = content.skills.get('cleave_whirl');
  assert.ok(other !== undefined && spin !== undefined);
  other.skills = [content.skills.get('cleave') ?? null, spin, null];
  other.momentum.skill = spin.id;
  for (const attackSpeed of [1.2, 1.5, 1.8]) {
    other.stats = { ...other.stats, attackSpeed };
    const frame: CopyFrame = frameFor(server, server.player.id, attackSpeed === 1.8 ? freshSent() : sent);
    const stats: unknown = frame.lists.heroes?.changed.find((entry: EntityChange): boolean => entry.id === other.id)?.fields.stats;
    assert.ok(stats !== undefined && !JSON.stringify(stats).includes('maxMana'));
    applyFrame(client, frame, server.player.id);
    const rival: PlayerState | undefined = client.heroes.find((hero: PlayerState): boolean => hero.id === other.id);
    assert.equal(rival?.stats.attackSpeed, attackSpeed);
    assert.equal(typeof rival.stats.maxMana, 'number');
    assert.deepEqual(rival.skills.map((skill: SkillDef | null): string | null => skill?.id ?? null), [null, spin.id, null]);
  }
});
