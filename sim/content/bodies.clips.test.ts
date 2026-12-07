import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { clipUrl, rigClipNames } from './clips.ts';
import { loadContent } from './content.ts';
import { fields, items, numeric, text } from './read.ts';
import type { Fields } from './read.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();

const GLB = { jsonLength: 12, jsonStart: 20 } as const;

function glbJson(path: string): Fields {
  const file: Buffer = readFileSync(path);
  return fields(JSON.parse(file.subarray(GLB.jsonStart, GLB.jsonStart + file.readUInt32LE(GLB.jsonLength)).toString('utf8')), path);
}

function assertKeyedTracks(path: string): void {
  const json: Fields = glbJson(path);
  const accessors: readonly unknown[] = items(json['accessors'], `${path}.accessors`);
  for (const entry of items(json['animations'], `${path}.animations`)) {
    const animation: Fields = fields(entry, path);
    const at: string = `${path}:${text(animation, 'name', path)}`;
    const channels: readonly unknown[] = items(animation['channels'], `${at}.channels`);
    const samplers: readonly unknown[] = items(animation['samplers'], `${at}.samplers`);
    assert.ok(channels.length > 0, `${at} has no tracks`);
    for (const channel of channels) {
      const index: number = numeric(fields(channel, at), 'sampler', at);
      assert.ok(samplers[index] !== undefined, `${at} has a track without a sampler`);
    }
    for (const sampler of samplers) {
      const sampled: Fields = fields(sampler, at);
      for (const key of ['input', 'output']) {
        const index: number = numeric(sampled, key, at);
        const count: number = numeric(fields(accessors[index], at), 'count', at);
        assert.ok(count >= 1, `${at} has an empty ${key} track`);
      }
    }
  }
}

void test('every rig animation file has keyed tracks, including when the animations are embedded in a body', (): void => {
  const paths: Set<string> = new Set<string>();
  for (const rig of content.rigs.values()) {
    if (rig.clipFolder === '') {
      paths.add(`public/${rig.url}`);
      continue;
    }
    for (const clip of rigClipNames(rig)) paths.add(`public/${clipUrl(rig, clip)}`);
  }
  assert.ok(paths.size > 0);
  for (const path of paths) assertKeyedTracks(path);
});
