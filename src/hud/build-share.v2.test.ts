import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { SharedBuild } from './build-share.ts';
import { BUILD_SHARE, buildShareUrl, decodeBuild, encodeBuild, shareHash, shareHashWidth } from './build-share.ts';

const DISCORD_MESSAGE_LIMIT: number = 2000;

function fullBuild(content: Content): SharedBuild {
  return {
    name: 'Ember of the Long Road',
    hero: 'wight_woman',
    level: 60,
    allocated: content.skillTree.slice(0, 119).map((node: SkillTreeNodeDef): string => node.id),
    bar: ['fire_burst', null, 'flashover', 'firewall', null, 'bellows', null, null],
  };
}

void test('a level 60 build with 119 nodes copies as a v2 link far under a Discord message', (): void => {
  const content: Content = loadContent();
  const build: SharedBuild = fullBuild(content);
  const url: string | null = buildShareUrl('https://theloststorm.com', content, build);
  assert.ok(url !== null);
  assert.ok(url.length < 800, `link is ${String(url.length)} characters`);
  assert.ok(url.length < DISCORD_MESSAGE_LIMIT / 2);
  const parsed: URL = new URL(url);
  assert.equal(parsed.searchParams.get('utm_source'), 'friend');
  const encoded: string | null = parsed.searchParams.get(BUILD_SHARE.param);
  assert.ok(encoded !== null && encoded.startsWith(BUILD_SHARE.prefix));

  const decoded: SharedBuild | null = decodeBuild(content, encoded);
  assert.ok(decoded !== null);
  assert.equal(decoded.name, build.name);
  assert.equal(decoded.hero, build.hero);
  assert.equal(decoded.level, 60);
  assert.deepEqual(decoded.allocated.toSorted(), build.allocated.toSorted());
  assert.deepEqual(decoded.bar, build.bar);
});

void test('a v2 link keeps its nodes when the tree gains, loses or reorders other nodes', (): void => {
  const content: Content = loadContent();
  const build: SharedBuild = fullBuild(content);
  const encoded: string = encodeBuild(content, build);
  const dropped: string = build.allocated[5] ?? '';
  const template: SkillTreeNodeDef | undefined = content.skillTree[0];
  assert.ok(template !== undefined);
  const added: readonly SkillTreeNodeDef[] = Array.from({ length: 40 }, (_unused: unknown, index: number): SkillTreeNodeDef => ({ ...template, id: `later_node_${String(index)}` }));
  const changed: Content = {
    ...content,
    skillTree: [...added, ...content.skillTree.filter((node: SkillTreeNodeDef): boolean => node.id !== dropped).toReversed()],
  };
  const decoded: SharedBuild | null = decodeBuild(changed, encoded);
  assert.ok(decoded !== null);
  assert.deepEqual(decoded.allocated.toSorted(), build.allocated.filter((id: string): boolean => id !== dropped).toSorted());
  assert.deepEqual(decoded.bar, build.bar);
});

function collidingPair(width: number): readonly [string, string] {
  const seen: Map<number, string> = new Map<number, string>();
  for (let index: number = 0; ; index += 1) {
    const id: string = `probe_${String(index)}`;
    const hash: number = shareHash(id, width);
    const earlier: string | undefined = seen.get(hash);
    if (earlier !== undefined) return [earlier, id];
    seen.set(hash, id);
  }
}

void test('a node whose hash becomes ambiguous in a later tree is dropped, not guessed', (): void => {
  const content: Content = loadContent();
  assert.equal(shareHashWidth(content), 3);
  const template: SkillTreeNodeDef | undefined = content.skillTree[0];
  assert.ok(template !== undefined);
  const [first, twin] = collidingPair(3);
  const before: Content = { ...content, skillTree: [...content.skillTree, { ...template, id: first }] };
  const kept: readonly string[] = content.skillTree.slice(0, 4).map((node: SkillTreeNodeDef): string => node.id);
  const build: SharedBuild = { name: null, hero: 'man', level: 12, allocated: [first, ...kept], bar: [] };
  const encoded: string = encodeBuild(before, build);
  assert.equal(decodeBuild(before, encoded)?.allocated.length, 5);
  const crowded: Content = { ...before, skillTree: [...before.skillTree, { ...template, id: twin }] };
  assert.deepEqual(decodeBuild(crowded, encoded)?.allocated.toSorted(), kept.toSorted());
  assert.equal(shareHashWidth(crowded), 4);
  assert.deepEqual(decodeBuild(crowded, encodeBuild(crowded, build))?.allocated.toSorted(), build.allocated.toSorted());
});

void test('a v1 link copied before v2 still decodes', (): void => {
  const content: Content = loadContent();
  const allocated: readonly string[] = content.skillTree.slice(0, 3).map((node: SkillTreeNodeDef): string => node.id);
  const json: string = JSON.stringify({ h: 'woman', l: 31, n: 'Wren', a: allocated, b: ['fire_burst', null] });
  const legacy: string = `${BUILD_SHARE.legacyPrefix}${Buffer.from(json).toString('base64url')}`;
  const decoded: SharedBuild | null = decodeBuild(content, legacy);
  assert.ok(decoded !== null);
  assert.equal(decoded.name, 'Wren');
  assert.equal(decoded.level, 31);
  assert.deepEqual(decoded.allocated, allocated);
  assert.deepEqual(decoded.bar, ['fire_burst', null]);
});

void test('malformed v2 links decode to nothing', (): void => {
  const content: Content = loadContent();
  const good: string = encodeBuild(content, fullBuild(content));
  assert.equal(decodeBuild(content, BUILD_SHARE.prefix), null);
  assert.equal(decodeBuild(content, `${BUILD_SHARE.prefix}AQAB`), null);
  const bytes: Buffer = Buffer.from(good.slice(BUILD_SHARE.prefix.length), 'base64url');
  assert.equal(decodeBuild(content, `${BUILD_SHARE.prefix}${bytes.subarray(0, bytes.length - 1).toString('base64url')}`), null);
  assert.equal(decodeBuild(content, `v3.${good.slice(BUILD_SHARE.prefix.length)}`), null);
});
