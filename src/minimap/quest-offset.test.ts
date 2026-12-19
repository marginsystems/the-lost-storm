import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OffsetReader } from './quest-offset.ts';
import { offsetQuests, QUEST_OFFSET } from './quest-offset.ts';

interface Written {
  readonly reader: OffsetReader;
  readonly values: Map<string, string | null>;
}

function written(): Written {
  const values: Map<string, string | null> = new Map<string, string | null>();
  return {
    values,
    reader: {
      style: {
        setProperty(property: string, value: string | null): void {
          values.set(property, value);
        },
      },
    },
  };
}

void test('the height of the shaped line is written on the quest list, the one element that reads it', (): void => {
  const quests: Written = written();
  assert.equal(offsetQuests(quests.reader, 41), true);
  assert.deepEqual([...quests.values], [[QUEST_OFFSET.property, '41px']]);
  assert.equal(offsetQuests(quests.reader, 0), true);
  assert.deepEqual([...quests.values], [[QUEST_OFFSET.property, '0px']]);
});

void test('a height with no quest list yet is reported as not written, so the next frame tries again', (): void => {
  assert.equal(offsetQuests(null, 41), false);
});
