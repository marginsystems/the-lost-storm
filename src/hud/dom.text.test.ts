import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TextHolder } from './dom.ts';
import { writeText } from './dom.ts';

const TEXT: number = 3;
const ELEMENT: number = 1;

interface Part {
  readonly nodeType: number;
  readonly nextSibling: object | null;
  nodeValue: string | null;
}

interface Line extends TextHolder {
  readonly rebuilt: string[];
}

function lineOf(first: Part | null): Line {
  const rebuilt: string[] = [];
  return {
    rebuilt,
    firstChild: first,
    get textContent(): string {
      return first?.nodeValue ?? '';
    },
    set textContent(value: string) {
      rebuilt.push(value);
    },
  };
}

void test('a line that already holds one text changes that text and keeps its node, so no rule about the page is checked again', (): void => {
  const words: Part = { nodeType: TEXT, nextSibling: null, nodeValue: '100' };
  const line: Line = lineOf(words);
  writeText(line, '99');
  assert.equal(words.nodeValue, '99');
  assert.deepEqual(line.rebuilt, []);
});

void test('an empty line, a cleared line and a line that holds more than one text are written whole', (): void => {
  const empty: Line = lineOf(null);
  writeText(empty, '1');
  const cleared: Line = lineOf({ nodeType: TEXT, nextSibling: null, nodeValue: '1' });
  writeText(cleared, '');
  const icon: Line = lineOf({ nodeType: ELEMENT, nextSibling: null, nodeValue: null });
  writeText(icon, '2');
  const mixed: Line = lineOf({ nodeType: TEXT, nextSibling: {}, nodeValue: '1' });
  writeText(mixed, '3');
  assert.deepEqual([empty, cleared, icon, mixed].map((line: Line): readonly string[] => line.rebuilt), [['1'], [''], ['2'], ['3']]);
});
