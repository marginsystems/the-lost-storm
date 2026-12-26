import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guideData } from './data.ts';
import { BUILD_NOTES } from './pages/build-notes.ts';
import type { GuidePage } from './site.ts';
import { fillShell, GUIDE_PAGES, guideTreeAssets, shellHtml } from './site.ts';
import type { GuideTreeAsset } from './tree-picture.ts';
import { treePicture, treePicturePath, WHOLE_TREE_ID } from './tree-picture.ts';

const MAX_TREE_GUIDE_HTML_BYTES: number = 50_000;

void test('treePicture produces a self-contained SVG with fallback fonts and zero SVG title tooltips', (): void => {
  const data = guideData();
  const svg: string = treePicture(data.content, [], 'The whole Skill Tree');
  assert.ok(!svg.includes('<title>'));
  assert.ok(svg.includes('<style>'));
  assert.ok(!svg.includes('var(--'));
  assert.match(svg, /width="\d+" height="\d+"/);
});

void test('all six skill-tree and build guide pages reference external SVG assets and stay compact', (): void => {
  const data = guideData();
  const assets: readonly GuideTreeAsset[] = guideTreeAssets(data);
  const expectedIds: readonly string[] = [WHOLE_TREE_ID, ...BUILD_NOTES.map((notes): string => notes.id)];
  assert.deepEqual(assets.map((asset: GuideTreeAsset): string => asset.id), expectedIds);
  const byHref: ReadonlyMap<string, GuideTreeAsset> = new Map<string, GuideTreeAsset>(assets.map((asset: GuideTreeAsset): [string, GuideTreeAsset] => [asset.href, asset]));
  const treeGuidePages: readonly GuidePage[] = GUIDE_PAGES.filter((page: GuidePage): boolean => page.key === 'tree' || page.key.startsWith('builds/'));
  assert.equal(treeGuidePages.length, expectedIds.length);
  for (const page of treeGuidePages) {
    const html: string = fillShell(shellHtml(page.key), data);
    assert.ok(Buffer.byteLength(html, 'utf8') < MAX_TREE_GUIDE_HTML_BYTES, `${page.key} HTML is ${Buffer.byteLength(html, 'utf8')} bytes`);
    assert.ok(!html.includes('<svg'), `${page.key} still embeds raw inline SVG`);
    const match: RegExpExecArray | null = /<img class="tree-picture" src="([^"]+)" alt="([^"]+)" width="(\d+)" height="(\d+)" loading="lazy" decoding="async" \/>/.exec(html);
    assert.ok(match !== null, `${page.key} is missing its external tree-picture img`);
    const src: string = match[1] ?? '';
    const expectedId: string = page.key === 'tree' ? WHOLE_TREE_ID : page.key.replace(/^builds\//, '');
    assert.equal(src, treePicturePath(expectedId));
    const asset: GuideTreeAsset | undefined = byHref.get(src);
    assert.ok(asset !== undefined && asset.svg.startsWith('<svg ') && !asset.svg.includes('<title>'), src);
  }
});
