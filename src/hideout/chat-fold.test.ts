import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { ChatEntry } from './chat.ts';
import type { FoldState } from './chat-fold.ts';
import { bringsBacklog, CHAT_FOLD, chipText, FOLDED, foldStep, freshLines, heard, unreadLabel } from './chat-fold.ts';

function line(id: number, name: string, text: string): ChatLine {
  return { id, from: null, name, text, at: null, own: null };
}

const nobodyMuted = (): boolean => false;
const mutes =
  (...names: readonly string[]): ((name: string) => boolean) =>
  (name: string): boolean =>
    names.includes(name);

void test('the chat starts folded and a tap unfolds it with nothing unread', (): void => {
  assert.deepEqual(FOLDED, { unfolded: false, unread: 0 });
  const waiting: FoldState = foldStep(FOLDED, { kind: 'heard', lines: 3 });
  assert.deepEqual(waiting, { unfolded: false, unread: 3 });
  assert.deepEqual(foldStep(waiting, { kind: 'unfold' }), { unfolded: true, unread: 0 });
});

void test('lines heard while unfolded are read at once and folding again starts the count over', (): void => {
  const open: FoldState = foldStep(FOLDED, { kind: 'unfold' });
  assert.equal(foldStep(open, { kind: 'heard', lines: 4 }), open);
  assert.deepEqual(foldStep(open, { kind: 'fold' }), FOLDED);
  assert.equal(foldStep(FOLDED, { kind: 'fold' }), FOLDED);
  assert.equal(foldStep(open, { kind: 'unfold' }), open);
  assert.equal(foldStep(FOLDED, { kind: 'heard', lines: 0 }), FOLDED);
});

void test('only what someone else said to you counts as unread', (): void => {
  const said: ChatEntry = { kind: 'line', key: 'line-1', line: line(1, 'Ash', 'hi'), own: false };
  const mine: ChatEntry = { kind: 'line', key: 'line-2', line: line(2, 'Me', 'hi'), own: true };
  const party: ChatEntry = { kind: 'party', key: 'party-3', line: line(3, 'Bo', 'go'), own: false };
  const whisperIn: ChatEntry = { kind: 'whisper', key: 'whisper-4', line: line(4, 'Cy', 'psst'), dir: 'from', with: 'Cy' };
  const whisperOut: ChatEntry = { kind: 'whisper', key: 'whisper-5', line: line(5, 'Me', 'yes'), dir: 'to', with: 'Cy' };
  const note: ChatEntry = { kind: 'note', key: 'note-1', text: 'Too fast.', note: 'plain' };
  assert.deepEqual(
    [said, mine, party, whisperIn, whisperOut, note].map((entry: ChatEntry): boolean => heard(entry, nobodyMuted)),
    [true, false, true, true, false, false],
  );
  assert.equal(heard(said, mutes('Ash')), false);
  assert.equal(heard(whisperIn, mutes('Cy')), false);
});

void test('the backlog a server sends on joining is not unread, lines after it are', (): void => {
  const backlog: readonly ChatEntry[] = [
    { kind: 'line', key: 'line-1', line: line(1, 'Ash', 'old'), own: false },
    { kind: 'line', key: 'line-2', line: line(2, 'Bo', 'older'), own: false },
  ];
  assert.equal(freshLines(backlog, { backlog: true, docked: true }, nobodyMuted), 0);
  assert.equal(freshLines(backlog, { backlog: false, docked: true }, nobodyMuted), 2);
  assert.equal(freshLines(backlog, { backlog: false, docked: true }, mutes('Bo')), 1);
});

void test('lines the full panel shows are never unread, so docking later starts from none', (): void => {
  const said: readonly ChatEntry[] = [{ kind: 'line', key: 'line-3', line: line(3, 'Ash', 'new'), own: false }];
  assert.equal(freshLines(said, { backlog: false, docked: false }, nobodyMuted), 0);
  assert.equal(freshLines(said, { backlog: false, docked: true }, nobodyMuted), 1);
});

void test('every join and rejoin brings backlog, a line said afterwards does not', (): void => {
  assert.equal(bringsBacklog({ type: 'welcome', you: 'Me', chat: [] }), true);
  assert.equal(bringsBacklog({ type: 'welcome', you: 'Me', chat: [line(1, 'Ash', 'old')] }), true);
  assert.equal(bringsBacklog({ type: 'present', you: 'Me', chat: [], players: [] }), true);
  assert.equal(bringsBacklog({ type: 'present', you: 'Me', chat: null, players: [] }), false);
  assert.equal(bringsBacklog({ type: 'said', line: line(2, 'Ash', 'new') }), false);
  assert.equal(bringsBacklog({ type: 'whisper', dir: 'from', with: 'Cy', line: line(3, 'Cy', 'psst') }), false);
});

void test('the unread count reads as a number and stops growing past nine', (): void => {
  assert.equal(unreadLabel(0), '');
  assert.equal(unreadLabel(1), '1');
  assert.equal(unreadLabel(CHAT_FOLD.most), '9');
  assert.equal(unreadLabel(CHAT_FOLD.most + 5), '9+');
});

void test('the chip shows the latest line anyone said, skipping notes and muted players', (): void => {
  assert.equal(chipText([], nobodyMuted), CHAT_FOLD.empty);
  const entries: readonly ChatEntry[] = [
    { kind: 'line', key: 'line-1', line: line(1, 'Ash', 'anyone in the Hall?'), own: false },
    { kind: 'line', key: 'line-2', line: line(2, 'Bo', 'loud'), own: false },
    { kind: 'note', key: 'note-1', text: 'Too fast. Wait a moment.', note: 'plain' },
  ];
  assert.equal(chipText(entries, nobodyMuted), 'Bo: loud');
  assert.equal(chipText(entries, mutes('Bo')), 'Ash: anyone in the Hall?');
  assert.equal(chipText([{ kind: 'note', key: 'note-1', text: 'hint', note: 'hint' }], nobodyMuted), CHAT_FOLD.empty);
  assert.equal(chipText([{ kind: 'party', key: 'party-1', line: line(1, 'Bo', 'go'), own: false }], nobodyMuted), 'Party · Bo: go');
  assert.equal(chipText([{ kind: 'whisper', key: 'whisper-1', line: line(1, 'Cy', 'psst'), dir: 'from', with: 'Cy' }], nobodyMuted), 'From Cy: psst');
  assert.equal(chipText([{ kind: 'whisper', key: 'whisper-2', line: line(2, 'Me', 'yes'), dir: 'to', with: 'Cy' }], mutes('Cy')), 'To Cy: yes');
});
