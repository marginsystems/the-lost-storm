import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saidOf, sentenceAfter, sentenceBefore, statedLevel } from './item-words.ts';
import type { Said } from './item-words.ts';

function around(line: string): readonly [string, string] {
  const at: number = line.indexOf('#');
  return [line.slice(0, at), line.slice(at + 1)];
}

function said(line: string): Said {
  const [before, after] = around(line);
  return saidOf(sentenceBefore(before), sentenceAfter(after));
}

function level(line: string): number | null {
  const [before, after] = around(line);
  return statedLevel(before, after);
}

void test('an item he sends the player out for is told from one to put on, in every language', (): void => {
  const hunts: readonly string[] = [
    'Then hunt an 80 # with Deadly, Ruinous and Serrated.',
    'After that, look for a level 80 #.',
    'An 80 # is worth hunting at depth 12.',
    'Your bag is fine. Keep farming for a #.',
    'Hunt a better # than you have.',
    'Hunt a # from your bag.',
    'Hunt for your next #.',
    'Jage eine bessere # als in deiner Truhe.',
    'Dann jage eine # der Stufe 80 mit Tödlich.',
    'Danach solltest du eine # jagen.',
    'Luego caza un # de nivel 80.',
    'Ensuite, chasse un # de niveau 80.',
    'Depois, cace um # de nível 80.',
    'Затем охоться на # 80-го уровня.',
    'Sonra seviye 80 bir # avla.',
    '次はレベル80の#を狩れ。',
    '다음엔 80레벨 #을 사냥해.',
    '然后去刷一个80级的#。',
  ];
  for (const line of hunts) assert.equal(said(line), 'hunt', line);
  const wears: readonly string[] = [
    'Wear the #, then hunt a new hood.',
    'Stop hunting and put on the #.',
    'You can find your # in the stash.',
    'Find the # in your stash.',
    'Hunt more rings, the # you own is enough.',
    'Hunt an 80 Unbroken Wheel to go with your #.',
    'Trage die #.',
    'Ponte el # del alijo.',
    'Mets le #.',
    'Equipe o #.',
    'Надень #.',
    'Çantandaki # tak.',
    '倉庫の#を着けて、次は指輪を狩れ。',
    '#을 착용해.',
    '穿上#，然后去刷戒指。',
  ];
  for (const line of wears) assert.equal(said(line), 'wear', line);
  for (const line of ['Take off the #.', 'Swap your # for the Idol.', 'Сними #.', '#を外して。', '卸下#。']) assert.equal(said(line), 'off', line);
  for (const line of ['# gives 12 life.', 'The # is the better one.']) assert.equal(said(line), null, line);
});

void test('the level he states is read before the name or after it, in every language', (): void => {
  const stated: readonly string[] = ['an 80 #', 'the level 80 #', 'Lv. 80 #', '# (item level 80)', '#, level 80', '# (80)', '# der Stufe 80', 'eine Stufe-80-#', '# de nivel 80', '# de niveau 80', '# de nível 80', '# (Nv. 80)', '# 80-го уровня', '# (ур. 80)', 'seviye 80 #', '80. seviye #', 'レベル80の#', '80레벨 #', '80级的#', '# (St. 80)'];
  for (const line of stated) assert.equal(level(line), 80, line);
  for (const line of ['# gives 80 life', 'with +80 #', '# for 80% more', '# until level 80', '#']) assert.equal(level(line), null, line);
});

void test('a sentence ends at its mark, but not at a shortened level', (): void => {
  assert.equal(sentenceBefore('Hunt more. Wear the '), ' Wear the ');
  assert.equal(sentenceBefore('Hunt a Lv. 80 '), 'Hunt a Lv. 80 ');
  assert.equal(sentenceAfter(' now. Hunt more.'), ' now');
  assert.equal(sentenceAfter('を着けて。次は'), 'を着けて');
});
