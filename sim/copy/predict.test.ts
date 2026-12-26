import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { lineWalkable, nearestWalkable } from '../nav/grid.ts';
import type { Command } from '../world/command-types.ts';
import { stepWorld } from '../world/step.ts';
import type { World } from '../world/types.ts';
import type { CopyFrame, CopySent } from './frame.ts';
import { applyFrame, frameFor, freshSent, readCopyFrame } from './frame.ts';
import type { Predictor } from './predict.ts';
import { createPredictor, PREDICT } from './predict.ts';

const SCENE = { zone: 'under_hall', serverSeed: 5, clientSeed: 9, renderMs: 1000 / 60, serverEvery: 2, latencyTicks: 4, reach: 6, search: 4, ticks: 150 } as const;

const content: Content = loadContent();

interface InFlight<T> {
  readonly arrive: number;
  readonly value: T;
}

interface Delivered {
  readonly frame: CopyFrame;
  readonly ack: number | null;
}

interface Run {
  readonly server: World;
  readonly client: World;
  readonly predictor: Predictor;
  readonly shown: Vec2[];
}

function straightAhead(world: World): Vec2 {
  for (const turn of [0, Math.PI / 6, -Math.PI / 6]) {
    const angle: number = world.player.facing + turn;
    const aim: Vec2 = { x: world.player.pos.x + Math.sin(angle) * SCENE.reach, z: world.player.pos.z + Math.cos(angle) * SCENE.reach };
    const spot: Vec2 | null = nearestWalkable(world.grid, aim, SCENE.search);
    if (spot !== null && lineWalkable(world.grid, world.player.pos, spot) && distance(spot, world.player.pos) > SCENE.reach / 2) return spot;
  }
  throw new Error('no open ground beside the hero');
}

function run(orders: ReadonlyMap<number, Command>, acks: boolean): Run {
  const server: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const client: World = worldIn(content, SCENE.zone, SCENE.clientSeed);
  const hero: number = server.player.id;
  const sent: CopySent = freshSent();
  const predictor: Predictor = createPredictor();
  const toServer: InFlight<{ readonly seq: number; readonly command: Command }>[] = [];
  const toClient: InFlight<Delivered>[] = [];
  const shown: Vec2[] = [];
  let ack: number = 0;
  let seq: number = 0;
  for (let tick: number = 0; tick < SCENE.ticks; tick += 1) {
    const at: number = tick * SCENE.renderMs;
    if (tick % SCENE.serverEvery === 0) {
      const arrived = toServer.filter((entry: InFlight<{ readonly seq: number; readonly command: Command }>): boolean => entry.arrive <= tick);
      toServer.splice(0, arrived.length);
      for (const entry of arrived) ack = Math.max(ack, entry.value.seq);
      stepWorld(
        server,
        arrived.map((entry: InFlight<{ readonly seq: number; readonly command: Command }>): Command => entry.value.command),
        (SCENE.renderMs * SCENE.serverEvery) / 1000,
      );
      toClient.push({ arrive: tick + SCENE.latencyTicks, value: { frame: readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, sent)))), ack: acks ? ack : null } });
    }
    const order: Command | undefined = orders.get(tick);
    if (order !== undefined) {
      seq += 1;
      toServer.push({ arrive: tick + SCENE.latencyTicks, value: { seq, command: order } });
      predictor.sent(client, seq, order, at);

    }
    const landed = toClient.filter((entry: InFlight<Delivered>): boolean => entry.arrive <= tick);
    toClient.splice(0, landed.length);
    predictor.restore(client.player);
    for (const entry of landed) {
      applyFrame(client, entry.value.frame, hero);
      predictor.heard(client, entry.value.ack, at);
    }
    predictor.show(client, at);
    shown.push({ x: client.player.pos.x, z: client.player.pos.z });
  }
  return { server, client, predictor, shown };
}

function largestJump(shown: readonly Vec2[]): number {
  let most: number = 0;
  for (let at: number = 1; at < shown.length; at += 1) {
    const now: Vec2 | undefined = shown[at];
    const before: Vec2 | undefined = shown[at - 1];
    if (now !== undefined && before !== undefined) most = Math.max(most, distance(now, before));
  }
  return most;
}

function firstMoved(shown: readonly Vec2[], from: number): number {
  const start: Vec2 | undefined = shown[from];
  assert.ok(start !== undefined);
  return shown.findIndex((point: Vec2, at: number): boolean => at > from && distance(point, start) > 1e-3);
}

const CLICK: number = 20;

void test('with acknowledgements the own hero sets off on the frame after the click, glides without jumps, and comes to rest where the server has it', (): void => {
  const probe: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const dest: Vec2 = straightAhead(probe);
  const orders: Map<number, Command> = new Map<number, Command>([[CLICK, { type: 'move', dest, held: false }]]);
  const predicted: Run = run(orders, true);
  const waited: Run = run(orders, false);
  const speed: number = predicted.server.player.stats.moveSpeed;
  assert.equal(firstMoved(predicted.shown, CLICK), CLICK + 1);
  assert.ok(firstMoved(waited.shown, CLICK - 1) >= CLICK + SCENE.latencyTicks * 2 - 1, 'without acknowledgements the hero waits for the server');
  assert.ok(largestJump(predicted.shown) <= ((speed * SCENE.renderMs) / 1000) * 2.5, `the shown hero glides, largest jump ${largestJump(predicted.shown)}`);
  assert.ok(distance(predicted.client.player.pos, predicted.server.player.pos) < 0.05, 'at rest the shown hero stands where the server has it');
  assert.ok(predicted.predictor.lead() > 0, 'the round trip was measured');
});

void test('while a command the hero cannot foresee is unanswered, the shown hero keeps to the server', (): void => {
  const probe: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const dest: Vec2 = straightAhead(probe);
  const orders: Map<number, Command> = new Map<number, Command>([
    [CLICK, { type: 'flask', slot: 0 }],
    [CLICK + 1, { type: 'move', dest, held: false }],
  ]);
  const predicted: Run = run(orders, true);
  assert.ok(firstMoved(predicted.shown, CLICK - 1) > CLICK + 1);
});

void test('putting the server footing back after a shown prediction leaves every field of the hero as the server sent it', (): void => {
  const server: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const client: World = worldIn(content, SCENE.zone, SCENE.clientSeed);
  const hero: number = server.player.id;
  const sent: CopySent = freshSent();
  const predictor: Predictor = createPredictor();
  applyFrame(client, readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, sent)))), hero);
  predictor.heard(client, 0, 0);
  const applied: string = JSON.stringify(client.player);
  predictor.sent(client, 1, { type: 'move', dest: straightAhead(server), held: false }, 0);
  for (let at: number = 1; at <= 10; at += 1) predictor.show(client, at * SCENE.renderMs);
  assert.notEqual(JSON.stringify(client.player), applied, 'the shown hero has walked');
  predictor.restore(client.player);
  assert.equal(JSON.stringify(client.player), applied);
});

void test('an unforeseen command the server has not answered keeps the hero on the server however long it waits, until a later answer covers it', (): void => {
  const server: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const client: World = worldIn(content, SCENE.zone, SCENE.clientSeed);
  const hero: number = server.player.id;
  const sent: CopySent = freshSent();
  const predictor: Predictor = createPredictor();
  const frame = (): CopyFrame => readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, sent))));
  applyFrame(client, frame(), hero);
  predictor.heard(client, 0, 0);
  const start: Vec2 = { x: client.player.pos.x, z: client.player.pos.z };
  predictor.sent(client, 1, { type: 'flask', slot: 0 }, 0);
  predictor.sent(client, 2, { type: 'move', dest: straightAhead(server), held: false }, 0);
  const late: number = PREDICT.forgetMs * 2;
  predictor.restore(client.player);
  applyFrame(client, frame(), hero);
  predictor.heard(client, 0, late);
  predictor.show(client, late);
  assert.ok(distance(client.player.pos, start) < 1e-6);
  assert.equal(predictor.pending(), 1);
  predictor.restore(client.player);
  applyFrame(client, frame(), hero);
  predictor.heard(client, 1, late + SCENE.renderMs);
  predictor.show(client, late + SCENE.renderMs * 2);
  assert.equal(predictor.pending(), 0);
});

void test('a flood of moves never pushes out an unanswered unforeseen command, and a reset ignores commands until a fresh answered frame', (): void => {
  const server: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const client: World = worldIn(content, SCENE.zone, SCENE.clientSeed);
  const hero: number = server.player.id;
  const predictor: Predictor = createPredictor();
  const frame = (): CopyFrame => readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, freshSent()))));
  applyFrame(client, frame(), hero);
  predictor.heard(client, 0, 0);
  const start: Vec2 = { x: client.player.pos.x, z: client.player.pos.z };
  const dest: Vec2 = straightAhead(server);
  predictor.sent(client, 1, { type: 'flask', slot: 0 }, 0);
  for (let seq: number = 2; seq < PREDICT.pendingCap * 2; seq += 1) predictor.sent(client, seq, { type: 'move', dest, held: true }, 0);
  assert.equal(predictor.pending(), PREDICT.pendingCap);
  predictor.restore(client.player);
  predictor.show(client, SCENE.renderMs * 10);
  assert.ok(distance(client.player.pos, start) < 1e-6, 'the flask still holds the hero to the server');
  predictor.reset();
  predictor.sent(client, PREDICT.pendingCap * 2, { type: 'move', dest, held: false }, 0);
  assert.equal(predictor.active(), false);
  assert.equal(predictor.pending(), 0);
});

void test('a pending move replayed from a footing the server moved builds its route from there, not from where it was sent', (): void => {
  const server: World = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const client: World = worldIn(content, SCENE.zone, SCENE.clientSeed);
  const hero: number = server.player.id;
  const predictor: Predictor = createPredictor();
  const frame = (): CopyFrame => readCopyFrame(JSON.parse(JSON.stringify(frameFor(server, hero, freshSent()))));
  applyFrame(client, frame(), hero);
  predictor.heard(client, 0, 0);
  const start: Vec2 = { x: server.player.pos.x, z: server.player.pos.z };
  const dest: Vec2 = straightAhead(server);
  const along: number = 0.3 / distance(start, dest);
  const beside: Vec2 = { x: dest.x + (start.x - dest.x) * along, z: dest.z + (start.z - dest.z) * along };
  predictor.sent(client, 1, { type: 'move', dest, held: false }, 0);
  server.player.pos = beside;
  predictor.restore(client.player);
  applyFrame(client, frame(), hero);
  predictor.heard(client, 0, SCENE.renderMs);
  predictor.show(client, SCENE.renderMs * 12);
  assert.ok(distance(client.player.pos, beside) < 1e-6, `the hero already stands at the target, moved ${distance(client.player.pos, beside)}`);
});

void test('the snapshot lead follows one-way delay, stays bounded and reports a hard correction before reset', (): void => {
  const world = worldIn(content, SCENE.zone, SCENE.serverSeed);
  const snaps: number[] = [];
  const predictor = createPredictor((metres: number): void => void snaps.push(metres));
  predictor.heard(world, 0, 0);
  predictor.sent(world, 1, { type: 'stop' }, 10);
  predictor.heard(world, 1, 230);
  assert.equal(predictor.latency(), 220);
  assert.equal(predictor.lead(), 110);
  predictor.sent(world, 2, { type: 'stop' }, 250);
  predictor.heard(world, 2, 900);
  assert.equal(predictor.lead(), PREDICT.maxLeadMs);
  world.player.pos = { x: world.player.pos.x + 6, z: world.player.pos.z };
  predictor.heard(world, 2, 933);
  assert.deepEqual(snaps, [6]);
  assert.deepEqual(predictor.offset(), { x: 0, z: 0 });
  predictor.reset();
  assert.equal(predictor.lead(), 0);
});
