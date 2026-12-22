import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readServerFrame } from './live-protocol.ts';

const MARK = { tier: 'stormkeeper', beta: true } as const;
const PLAYER = { id: 'h1', name: 'Wren', hero: null, worn: {}, x: 21, z: 18, facing: 0 } as const;

function joined(extra: Readonly<Record<string, unknown>>): unknown {
  const frame = readServerFrame(JSON.stringify({ type: 'joined', player: { ...PLAYER, ...extra } }));
  return frame?.type === 'joined' ? frame.player.supporter : 'not read';
}

void test('a player keeps a good mark and loses a bad one without being dropped', (): void => {
  assert.deepEqual(joined({ supporter: MARK }), MARK);
  assert.equal(joined({}), undefined);
  assert.equal(joined({ supporter: { tier: 'king' } }), undefined);
  assert.equal(joined({ supporter: 'warden' }), undefined);
});

void test('the resident never wears a supporter mark', (): void => {
  assert.equal(joined({ resident: true, supporter: MARK }), undefined);
});

void test('a chat line carries the mark of the one who spoke', (): void => {
  const frame = readServerFrame(JSON.stringify({ type: 'said', line: { id: 1, from: 'h1', name: 'Wren', text: 'hello', at: 5, supporter: MARK } }));
  assert.ok(frame?.type === 'said');
  assert.deepEqual(frame.line.supporter, MARK);
});

void test('the own mark is read, and anything unknown means none', (): void => {
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'supporter', supporter: MARK })), { type: 'supporter', supporter: MARK });
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'supporter' })), { type: 'supporter', supporter: null });
});
