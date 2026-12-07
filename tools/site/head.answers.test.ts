import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Answer } from './answers.ts';
import { answersFor, FAQ_MARK } from './answers.ts';
import { esc } from '../guide/html.ts';
import { fillHome, SITE } from './head.ts';

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function graph(html: string): readonly Fields[] {
  const match: RegExpMatchArray | null = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, 'no JSON-LD');
  const parsed: unknown = JSON.parse(match[1] ?? '');
  assert.ok(isFields(parsed));
  const nodes: unknown = parsed['@graph'];
  assert.ok(Array.isArray(nodes));
  return nodes.filter(isFields);
}

function node(nodes: readonly Fields[], type: string): Fields {
  const found: Fields | undefined = nodes.find((entry: Fields): boolean => entry['@type'] === type);
  assert.ok(found !== undefined, `no ${type}`);
  return found;
}

function landing(hasServer: boolean): string {
  return fillHome(readFileSync('index.html', 'utf8'), hasServer);
}

void test('the game in JSON-LD is free, open source, on desktop and phone, and co-op only with the server', (): void => {
  const online: Fields = node(graph(landing(true)), 'VideoGame');
  assert.equal(online['isAccessibleForFree'], true);
  assert.equal(online['license'], SITE.license);
  assert.deepEqual(online['availableOnDevice'], [...SITE.devices]);
  assert.deepEqual(online['playMode'], ['SinglePlayer', 'CoOp']);
  assert.deepEqual(node(graph(landing(false)), 'VideoGame')['playMode'], ['SinglePlayer']);
});

void test('the landing shows the same questions it gives search engines', (): void => {
  assert.ok(readFileSync('index.html', 'utf8').includes(FAQ_MARK), 'index.html lost its FAQ mark');
  for (const hasServer of [true, false]) {
    const html: string = landing(hasServer);
    assert.ok(!html.includes('data-faq'));
    const entries: readonly Answer[] = answersFor(hasServer);
    const main: unknown = node(graph(html), 'FAQPage')['mainEntity'];
    assert.ok(Array.isArray(main));
    assert.equal(main.length, entries.length);
    for (const entry of entries) {
      assert.ok(html.includes(`<h3>${esc(entry.question)}</h3><p>${esc(entry.answer)}</p>`), entry.question);
      assert.ok(JSON.stringify(main).includes(JSON.stringify(entry.answer)), entry.question);
    }
  }
});
