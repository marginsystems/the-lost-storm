import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import type { BurstOptions } from './particles.ts';
import { createPortalBursts } from './portal-bursts.ts';
import { PORTAL_LOOKS } from './portal-look.ts';

void test('an arrival takes the colour of the portal it came through', (): void => {
  const colors: string[] = [];
  const portals = createPortalBursts({
    scene: new Scene(),
    particles: {
      burst: (options: BurstOptions): void => void colors.push(new Color(options.color).getHexString()),
      update: (): void => undefined,
      clear: (): void => undefined,
      setDensity: (): void => undefined,
    },
  });
  portals.spawn(1, 1);
  portals.spawn(2, 1, PORTAL_LOOKS.storm);
  assert.deepEqual(colors, [new Color(PORTAL_LOOKS.plain.arrival).getHexString(), new Color(PORTAL_LOOKS.storm.arrival).getHexString()]);
});
