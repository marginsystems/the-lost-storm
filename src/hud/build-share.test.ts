import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import type { BuildSummary, SharedBuild } from './build-share.ts';
import { BUILD_SHARE, buildShareUrl, captureSharedBuild, clearStoredBuild, decodeBuild, encodeBuild, readStoredBuild, summarizeBuild } from './build-share.ts';

function memoryStore(): KeyValueStore {
  const data: Map<string, string> = new Map<string, string>();
  return {
    read: (key: string): string | null => data.get(key) ?? null,
    write: (key: string, value: string): boolean => {
      data.set(key, value);
      return true;
    },
    remove: (key: string): void => void data.delete(key),
  };
}

void test('encodeBuild and decodeBuild round-trip a hero build compactly and safely', (): void => {
  const content: Content = loadContent();
  const sampleNodes: readonly string[] = content.skillTree.slice(0, 6).map((node): string => node.id);
  const sampleSkills: readonly (string | null)[] = ['fire_burst', 'flashover', null, 'inferno'];
  const build: SharedBuild = { name: 'Wren', hero: 'woman', level: 28, allocated: [...sampleNodes, sampleNodes[0] ?? ''], bar: sampleSkills };

  const encoded: string = encodeBuild(content, build);
  assert.ok(encoded.startsWith(BUILD_SHARE.prefix));
  assert.ok(encoded.length < 400);

  const reordered: Content = { ...content, skillTree: content.skillTree.toReversed() };
  const decoded: SharedBuild | null = decodeBuild(reordered, encoded);
  assert.ok(decoded !== null);
  assert.equal(decoded.name, 'Wren');
  assert.equal(decoded.hero, 'woman');
  assert.equal(decoded.level, 28);
  assert.deepEqual(decoded.allocated.toSorted(), sampleNodes.toSorted());
  assert.deepEqual(decoded.bar, sampleSkills);

  assert.equal(decodeBuild(content, null), null);
  assert.equal(decodeBuild(content, 'v2.abc'), null);
  assert.equal(decodeBuild(content, 'v1.%%%not-base64%%%'), null);
  assert.equal(decodeBuild(content, `v1.${'a'.repeat(BUILD_SHARE.maxEncodedChars)}`), null);
});

void test('buildShareUrl and captureSharedBuild persist a shared build and summarize its skills', (): void => {
  const content: Content = loadContent();
  const sampleNodes: readonly string[] = content.skillTree.filter((node): boolean => node.path !== '').slice(0, 5).map((node): string => node.id);
  const build: SharedBuild = { name: 'Ash', hero: 'man', level: 19, allocated: sampleNodes, bar: ['fire_burst', 'bellows', null] };

  assert.equal(buildShareUrl(null, content, build), null);
  const urlString: string | null = buildShareUrl('https://theloststorm.com', content, build);
  assert.ok(urlString !== null);
  const parsedUrl: URL = new URL(urlString);
  assert.equal(parsedUrl.searchParams.get('utm_source'), 'friend');

  const store: KeyValueStore = memoryStore();
  const captured: SharedBuild | null = captureSharedBuild(parsedUrl.search, content, store);
  assert.ok(captured !== null);
  assert.equal(captured.name, 'Ash');
  assert.equal(readStoredBuild(content, store)?.level, 19);

  const summary: BuildSummary = summarizeBuild(content, captured);
  assert.ok(summary.title.includes('Ash'));
  assert.equal(summary.points, sampleNodes.length);
  assert.ok(summary.skills.includes('Fire Burst'));
  assert.ok(summary.skills.includes('Bellows'));

  assert.equal(captureSharedBuild('?build=v1.invalid', content, store), null);
  assert.equal(readStoredBuild(content, store), null);

  clearStoredBuild(store);
  assert.equal(readStoredBuild(content, store), null);
});
