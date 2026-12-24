import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { fields, items, text } from './read.ts';
import type { Fields } from './read.ts';
import type { RigDef } from './types.ts';

const GLB = { jsonLength: 12, jsonStart: 20 } as const;

function namesIn(path: string, list: 'materials' | 'nodes'): ReadonlySet<string> {
  const file: Buffer = readFileSync(path);
  const json: Fields = fields(JSON.parse(file.subarray(GLB.jsonStart, GLB.jsonStart + file.readUInt32LE(GLB.jsonLength)).toString('utf8')), path);
  return new Set<string>(items(json[list], `${path}.${list}`).flatMap((entry: unknown): string[] => {
    const named: Fields = fields(entry, path);
    return named['name'] === undefined ? [] : [text(named, 'name', path)];
  }));
}

void test('every part a coat names is a part of the body that wears it', (): void => {
  const coated: readonly RigDef[] = [...loadContent().rigs.values()].filter((rig: RigDef): boolean => rig.coat !== undefined);
  assert.ok(coated.length > 0);
  for (const { id, url, coat } of coated) {
    const parts: ReadonlySet<string> = namesIn(`public/${url}`, 'materials');
    for (const part of [...(coat?.bare ?? []), coat?.eyes.part ?? null]) assert.ok(part === null || parts.has(part), `${id} has no part ${part}`);
  }
});

void test('every bone that comes loose is a joint of the body it falls from', (): void => {
  const loose: readonly RigDef[] = [...loadContent().rigs.values()].filter((rig: RigDef): boolean => rig.loose !== undefined);
  assert.ok(loose.length > 0);
  for (const { id, url, loose: bones } of loose) {
    const joints: ReadonlySet<string> = namesIn(`public/${url}`, 'nodes');
    for (const { joint } of bones ?? []) assert.ok(joints.has(joint), `${id} has no joint ${joint}`);
  }
});

void test('every part a body keeps hidden at first is a part of its model', (): void => {
  const hiding: readonly RigDef[] = [...loadContent().rigs.values()].filter((rig: RigDef): boolean => rig.hiddenNodes.length > 0);
  assert.ok(hiding.length > 0);
  for (const { id, url, hiddenNodes } of hiding) {
    const parts: ReadonlySet<string> = namesIn(`public/${url}`, 'nodes');
    for (const part of hiddenNodes) assert.ok(parts.has(part), `${id} has no part ${part}`);
  }
});
