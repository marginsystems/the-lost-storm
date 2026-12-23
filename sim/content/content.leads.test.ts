import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../math.ts';
import { loadContent } from './content.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();

const LEAD = { room: 0.25 } as const;

function offLine(from: Vec2, to: Vec2, at: Vec2): number {
  const x: number = to.x - from.x;
  const z: number = to.z - from.z;
  const along: number = Math.max(0, Math.min(1, ((at.x - from.x) * x + (at.z - from.z) * z) / (x * x + z * z)));
  return Math.hypot(at.x - from.x - x * along, at.z - from.z - z * along);
}

void test('nothing solid stands on the line along which a guide leads the hero to a way out', (): void => {
  let lines: number = 0;
  for (const zone of content.zones.values()) {
    for (const scene of zone.scenes) {
      const exit: Vec2 | undefined = zone.exits.find((way): boolean => way.id === scene.lead.exit);
      if (exit === undefined) continue;
      lines += 1;
      for (const [from, to] of [[scene, scene.lead], [scene.lead, exit]] as const) {
        for (const prop of zone.props) {
          const radius: number = content.props.get(prop.prop)?.blockRadius ?? 0;
          if (radius > 0) assert.ok(offLine(from, to, prop) >= radius + content.player.radius + LEAD.room, `${zone.id}: ${prop.prop} at ${prop.x} ${prop.z} stands on the way of ${scene.id}`);
        }
      }
    }
  }
  assert.ok(lines > 0);
});
