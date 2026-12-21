import { reconcileButtons } from './tree-detail.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { buildTreeLinks } from './tree-links.ts';
import type { TreeLinks } from './tree-links.ts';
import { coversView, followTransform, linkVisible, visiblePlaces } from './chart-overview.ts';
import type { OverviewPlace, OverviewView } from './chart-overview.ts';
import type { ChartPoint } from './chart-model.ts';
import { nodeFace, TREE_NODES } from './tree-nodes.ts';

const content: Content = loadContent();
const centre = (node: SkillTreeNodeDef): ChartPoint => ({ x: node.column * TREE_NODES.unit, y: node.row * TREE_NODES.unit });
const places: readonly OverviewPlace[] = content.skillTree.map((node: SkillTreeNodeDef): OverviewPlace => ({ ...centre(node), id: node.id, radius: nodeFace(node) / 2, tint: '#fff' }));
const box = { width: 1440, height: 900 } as const;

void test('cold start prepares every bolt with no document, including bends outside the endpoints', (): void => {
  const links: TreeLinks = buildTreeLinks(content, centre, { x: 0, y: 0 }, TREE_NODES.unit);
  assert.ok(links.far.length > 1000);
  for (const link of links.far) {
    for (const point of link.points) {
      assert.ok(point.x >= link.bounds.left && point.x <= link.bounds.right && point.y >= link.bounds.top && point.y <= link.bounds.bottom);
    }
  }
  const view: OverviewView = { cornerX: 720, cornerY: 450, scale: 0.9 };
  const count: number = links.far.filter((link): boolean => linkVisible(link.bounds, view, box)).length;
  assert.ok(count > 0 && count < 450, String(count));
  assert.ok(linkVisible({ left: -1000, right: 1000, top: 0, bottom: 0 }, view, box));
});

void test('zooming in and out and panning across the shipped tree only paints intersecting places', (): void => {
  for (const scale of [0.9, 0.42, 0.36, 0.42, 0.9, 1.6, 2.6, 1.6, 0.9]) {
    for (const cornerX of [720, 220, -300, 720]) {
      const visible: Set<string> = new Set<string>();
      visiblePlaces(places, { cornerX, cornerY: 450, scale }, box, (place: OverviewPlace, x: number, y: number, radius: number): void => {
        assert.ok(!visible.has(place.id));
        visible.add(place.id);
        assert.ok(x + 2 * radius >= 0 && x - 2 * radius <= box.width && y + 2 * radius >= 0 && y - 2 * radius <= box.height);
      });
      for (const place of places) {
        const x: number = cornerX + place.x * scale;
        const y: number = 450 + place.y * scale;
        if (x >= 0 && x <= box.width && y >= 0 && y <= box.height) assert.ok(visible.has(place.id));
      }
      if (scale >= 0.9) assert.ok(visible.size < 300, String(visible.size));
    }
  }
});

void test('a cold view or jump across the tree mounts at most eight controls per frame and preserves focus', (): void => {
  const mounted: Set<number> = new Set<number>([-1, -2]);
  const visible: Set<number> = new Set<number>(Array.from({ length: 220 }, (_: unknown, index: number): number => index));
  let ops: number = 0;
  const count = (): void => { ops += 1; };
  let settled: boolean = false;
  for (let frame: number = 0; frame < 30 && !settled; frame += 1) {
    ops = 0;
    settled = reconcileButtons(mounted, visible, -1, count, count);
    assert.ok(ops <= 8);
  }
  assert.ok(settled);
  assert.deepEqual(mounted, new Set<number>([-1, ...visible]));
  ops = 0;
  assert.ok(reconcileButtons(mounted, visible, null, count, count));
  assert.equal(ops, 1);
  assert.deepEqual(mounted, visible);
});

void test('a fading layer follows the same map coordinates without redrawing both canvases during a reversal', (): void => {
  const before: OverviewView = { scale: 0.5, cornerX: -400, cornerY: -200 };
  const after: OverviewView = { scale: 0.25, cornerX: -180, cornerY: -80 };
  assert.equal(followTransform(before, after), 'translate(20px, 20px) scale(0.5)');
  assert.equal(followTransform(after, before), 'translate(-40px, -40px) scale(2)');
});

void test('a cached frame follows pan and zoom only while all four edges stay covered', (): void => {
  const painted: OverviewView = { cornerX: 100, cornerY: 100, scale: 1 };
  const covered = (cornerX: number, cornerY: number, scale: number): boolean => coversView(painted, { cornerX, cornerY, scale }, box, 100);
  assert.ok(covered(100, -100, 1));
  assert.ok(covered(0, 0, 0.95));
  assert.ok(covered(-50, -30, 1.1));
  assert.ok(!covered(101, 0, 1));
  assert.ok(!covered(-101, 0, 1));
  assert.ok(!covered(0, -101, 1));
  assert.ok(!covered(0, 101, 1));
  assert.ok(!covered(0, 0, 0.85));
  assert.ok(!covered(0, 0, 1.21));
});
