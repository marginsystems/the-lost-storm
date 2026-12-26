import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GateBeat } from './orders.ts';
import { createGatePlayer } from './player.ts';
import type { GatePlayer } from './player.ts';
import type { GateMoment } from './renderer.ts';

interface Rig {
  readonly player: GatePlayer;
  readonly drawn: GateMoment[];
  readonly run: (seconds: number) => void;
}

function rig(): Rig {
  const drawn: GateMoment[] = [];
  const player: GatePlayer = createGatePlayer({ draw: (moment: GateMoment): void => void drawn.push(moment), say: (_beat: GateBeat): void => undefined, chance: (): number => 0.5 });
  const run = (seconds: number): void => {
    for (let at: number = 0; at < Math.round(seconds * 60); at += 1) player.frame(1 / 60);
  };
  return { player, drawn, run };
}

void test('the seal fills to the share it is told, never falls back, and flares once when it is full', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'load', share: 0.4 });
  made.run(1 / 60);
  assert.equal(made.drawn.at(-1)?.fill, 0.4);
  made.player.order({ kind: 'load', share: 0.7 });
  made.run(0.1);
  const rising: number = made.drawn.at(-1)?.fill ?? 0;
  assert.ok(rising > 0.4 && rising < 0.7);
  made.run(2);
  assert.ok(Math.abs((made.drawn.at(-1)?.fill ?? 0) - 0.7) < 0.01);
  made.player.order({ kind: 'load', share: 0.2 });
  made.player.order({ kind: 'load', share: 1 });
  made.run(3);
  const fills: readonly number[] = made.drawn.map((moment: GateMoment): number => moment.fill);
  assert.ok(fills.every((fill: number, index: number): boolean => index === 0 || fill >= (fills[index - 1] ?? 0)));
  assert.equal(fills.at(-1), 1);
  const flares: readonly number[] = made.drawn.map((moment: GateMoment): number => moment.flash);
  assert.ok(Math.max(...flares) > 0.9);
  assert.ok((flares.at(-1) ?? 1) < 0.1);
});

void test('a gate that comes back after the load is full at once and does not flare again', (): void => {
  const made: Rig = rig();
  made.player.order({ kind: 'load', share: 1, restored: true });
  made.run(0.5);
  assert.ok(made.drawn.every((moment: GateMoment): boolean => moment.fill === 1 && moment.flash === 0));
});

void test('a gate that has drawn before it hears of the load still starts at the share it is told', (): void => {
  const made: Rig = rig();
  made.run(0.2);
  made.player.order({ kind: 'load', share: 1 });
  made.run(0.5);
  assert.ok(made.drawn.slice(12).every((moment: GateMoment): boolean => moment.fill === 1 && moment.flash === 0));
});
