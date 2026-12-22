import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { fields, items } from './read.ts';
import type { Fields } from './read.ts';

const GLB = { jsonLength: 12, jsonStart: 20 } as const;

function boneNames(path: string): Set<unknown> {
  const file: Buffer = readFileSync(path);
  const json: Fields = fields(JSON.parse(file.subarray(GLB.jsonStart, GLB.jsonStart + file.readUInt32LE(GLB.jsonLength)).toString('utf8')), path);
  return new Set<unknown>(items(json['nodes'], `${path}.nodes`).map((node: unknown): unknown => fields(node, path)['name']));
}

void test('every swinging chain names bones that are in its body, because a chain with a missing bone hangs stiff without a word', (): void => {
  let chains: number = 0;
  for (const rig of loadContent().rigs.values()) {
    if (rig.dynamics.chains.length === 0) continue;
    const bones: Set<unknown> = boneNames(`public/${rig.url}`);
    for (const chain of rig.dynamics.chains) {
      chains += 1;
      for (const bone of chain.bones) assert.ok(bones.has(bone), `${rig.id} has no bone ${bone}`);
    }
  }
  assert.ok(chains > 0);
});
