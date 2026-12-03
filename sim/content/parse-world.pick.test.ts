import assert from 'node:assert/strict';
import { test } from 'node:test';
import lines from '../../data/lines.json' with { type: 'json' };
import npcs from '../../data/npcs.json' with { type: 'json' };
import { must } from '../../test/support.ts';
import { shipped } from '../../test/parse-support.ts';
import { parseContent } from './parse.ts';
import type { Content, TalkDef } from './types.ts';

function withTalk(talk: Readonly<Record<string, unknown>>): Content {
  const lookout = must(npcs.find((npc): boolean => npc.id === 'warden_lookout'), 'warden_lookout');
  return parseContent({ ...shipped, lines, npcs: [...npcs.filter((npc): boolean => npc !== lookout), { ...lookout, talks: [talk, ...lookout.talks] }] });
}

void test('a conversation picks one of its lines only when it says so', (): void => {
  const plain: TalkDef = must(must(withTalk({ id: 'plain', once: false, lines: ['warden_lookout_ahead'] }).npcs.get('warden_lookout'), 'lookout').talks[0], 'plain');
  assert.equal(plain.pick, false);
  const picked: TalkDef = must(must(withTalk({ id: 'picked', once: false, pick: true, lines: ['warden_lookout_ahead'] }).npcs.get('warden_lookout'), 'lookout').talks[0], 'picked');
  assert.equal(picked.pick, true);
});

void test('a conversation told once cannot pick from its lines', (): void => {
  assert.throws((): Content => withTalk({ id: 'both', once: true, pick: true, lines: ['warden_lookout_ahead'] }), /told once is told whole/);
});
