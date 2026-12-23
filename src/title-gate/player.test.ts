import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_MOTION, thinning } from './motion.ts';
import type { GateBeat } from './orders.ts';
import { GATE_PLAYER, boltLight, createGatePlayer } from './player.ts';
import type { GatePlayer } from './player.ts';
import type { GateMoment } from './renderer.ts';

interface Rig {
  readonly player: GatePlayer;
  readonly said: GateBeat[];
  readonly drawn: GateMoment[];
  readonly run: (seconds: number) => void;
}

function rig(): Rig {
  const said: GateBeat[] = [];
  const drawn: GateMoment[] = [];
  const player: GatePlayer = createGatePlayer({ draw: (moment: GateMoment): void => void drawn.push(moment), say: (beat: GateBeat): void => void said.push(beat), chance: (): number => 0.5 });
  const run = (seconds: number): void => {
    for (let at: number = 0; at < Math.round(seconds * 60); at += 1) player.frame(1 / 60);
  };
  return { player, said, drawn, run };
}

void test('the gate says each beat once, in order, and waits at the strain for as long as it takes', (): void => {
  const made: Rig = rig();
  made.run(1);
  made.player.order({ kind: 'press', ending: 'lobby', colour: [0, 0, 0] });
  made.run(9);
  assert.deepEqual(made.said, ['drawn', 'strained']);
  made.player.order({ kind: 'part' });
  made.run(3);
  assert.deepEqual(made.said, ['drawn', 'strained', 'passing', 'passed']);
  assert.equal(made.drawn.at(-1)?.pose.clear, 1);
});

void test('mist holds until it is thinned and then settles', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'press', ending: 'mist', colour: [0.1, 0.2, 0.3] });
  made.run(1.5);
  made.player.order({ kind: 'part' });
  made.run(6);
  assert.equal(made.said.at(-1), 'passed');
  assert.equal(made.drawn.at(-1)?.pose.mist, 1);
  assert.deepEqual(made.drawn.at(-1)?.mistColour, [0.1, 0.2, 0.3]);
  made.player.order({ kind: 'thin' });
  made.run(GATE_MOTION.thin.takes + 0.1);
  assert.equal(made.said.at(-1), 'settled');
});

void test('mist asked to thin before it is full grows full first', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'press', ending: 'mist', colour: [0.1, 0.2, 0.3] });
  made.run(1.5);
  made.player.order({ kind: 'part' });
  made.run(GATE_MOTION.cross.takes.mist - 0.2);
  const asked: number = made.drawn.at(-1)?.pose.mist ?? 1;
  assert.ok(asked < 0.95);
  made.player.order({ kind: 'thin' });
  made.run(0.15);
  assert.equal(made.drawn.at(-1)?.mistAlone, null);
  assert.ok((made.drawn.at(-1)?.pose.mist ?? 0) > asked);
  made.run(GATE_MOTION.thin.takes + 0.2);
  assert.equal(made.said.at(-1), 'settled');
  const from: number = made.drawn.findIndex((moment: GateMoment): boolean => moment.mistAlone !== null);
  assert.ok((made.drawn[from - 1]?.pose.mist ?? 0) > 0.999);
  assert.ok((made.drawn[from]?.mistAlone ?? 1) <= thinning(1 / 60));
});

void test('coming back is said on its first frame and leaves the gate at rest', (): void => {
  const made: Rig = rig();
  made.run(0.5);
  made.player.order({ kind: 'back' });
  made.run(1 / 60);
  assert.deepEqual(made.said, ['drawn', 'turned']);
  assert.ok((made.drawn.at(-1)?.pose.clear ?? 0) > 0.95);
  made.run(GATE_MOTION.back.takes + 0.2);
  assert.equal(made.said.at(-1), 'settled');
  assert.equal(made.drawn.at(-1)?.pose.low, 0);
  assert.equal(made.drawn.at(-1)?.pose.eye, GATE_MOTION.walk.from);
});

void test('a long stall slows the gate down instead of skipping its motion', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'press', ending: 'lobby', colour: [0, 0, 0] });
  made.player.frame(4);
  assert.equal(made.drawn.at(-1)?.time, GATE_PLAYER.longestStep);
});

void test('looking at the button leans on the gate smoothly and lets it go again', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'attend', held: true });
  made.run(1 / 60);
  assert.ok((made.drawn.at(-1)?.pose.seam ?? 1) < 0.02);
  made.run(1.5);
  assert.ok((made.drawn.at(-1)?.pose.seam ?? 0) > GATE_MOTION.attention.seam * 0.98);
  made.player.order({ kind: 'attend', held: false });
  made.run(1.5);
  assert.ok((made.drawn.at(-1)?.pose.seam ?? 1) < 0.01);
});

void test('lightning is rare, short and never brighter than its cap', (): void => {
  const made: Rig = rig();
  made.run(60);
  const lit: number = made.drawn.filter((moment: GateMoment): boolean => moment.bolt > 0.05).length;
  assert.ok(lit > 10 && lit < made.drawn.length * 0.06);
  assert.ok(made.drawn.every((moment: GateMoment): boolean => moment.bolt < 1.4));
  assert.equal(boltLight(-1), 0);
  assert.ok(boltLight(1.5) < 0.01);
});
