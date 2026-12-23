import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { fields, items, text } from './read.ts';
import type { Fields } from './read.ts';
import type { RigDef } from './types.ts';

const GLB = { jsonLength: 12, jsonStart: 20 } as const;

function materialNames(path: string): ReadonlySet<string> {
  const file: Buffer = readFileSync(path);
  const json: Fields = fields(JSON.parse(file.subarray(GLB.jsonStart, GLB.jsonStart + file.readUInt32LE(GLB.jsonLength)).toString('utf8')), path);
  return new Set<string>(items(json['materials'], `${path}.materials`).map((entry: unknown): string => text(fields(entry, path), 'name', path)));
}

void test('every part a coat names is a part of the body that wears it', (): void => {
  const coated: readonly RigDef[] = [...loadContent().rigs.values()].filter((rig: RigDef): boolean => rig.coat !== undefined);
  assert.ok(coated.length > 0);
  for (const { id, url, coat } of coated) {
    const parts: ReadonlySet<string> = materialNames(`public/${url}`);
    for (const part of [...(coat?.bare ?? []), coat?.eyes.part ?? null]) assert.ok(part === null || parts.has(part), `${id} has no part ${part}`);
  }
});
