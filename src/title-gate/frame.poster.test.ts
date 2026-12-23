import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GATE_WINDOWS, gateAside, gateView } from './frame.ts';

const CSS: string = readFileSync(new URL('./first-frame.css', import.meta.url), 'utf8');
const NUMBER: string = '([\\d.]+)';

function posterTops(): readonly (readonly number[])[] {
  const form: RegExp = new RegExp(`--poster-top: min\\(0px, ${NUMBER}cqh - ${NUMBER}cqw, ${NUMBER}cqh - ${NUMBER}cqw\\);`, 'g');
  return [...CSS.matchAll(form)].map((found: RegExpMatchArray): readonly number[] => found.slice(1).map(Number));
}

function posterTop(parts: readonly number[], width: number, height: number): number {
  const [headUp = 0, headAcross = 0, middleUp = 0, middleAcross = 0] = parts;
  return Math.min(0, (headUp * height - headAcross * width) / 100, (middleUp * height - middleAcross * width) / 100);
}

void test('the still picture is cropped exactly where the live scene looks, so nothing moves when the scene takes over', (): void => {
  const [centred, aside] = posterTops();
  assert.ok(centred !== undefined && aside !== undefined);
  const { left, right, high } = GATE_WINDOWS.wide;
  for (const [width, height] of [[1720, 967], [1440, 789], [1920, 945], [1920, 911], [1366, 657], [1536, 730], [844, 390], [2560, 1080], [3440, 1440], [3840, 1080]] as const) {
    const live: number = (-(high - gateView(width, height).window.high) * width) / (right - left);
    const still: number = posterTop(gateAside(width, height) ? aside : centred, width, height);
    assert.ok(Math.abs(live - still) < 0.5, `${width}x${height}: ${live} against ${still}`);
  }
});

void test('the page and the scene change sides at the same window shape', (): void => {
  assert.ok(CSS.includes('@media (min-aspect-ratio: 212/100), (min-aspect-ratio: 195/100) and (max-height: 840px)'));
  assert.deepEqual([gateAside(2120, 1000), gateAside(2110, 1000), gateAside(1638, 840), gateAside(1640, 841), gateAside(1630, 840)], [true, false, true, false, false]);
});

void test('the still picture is asked for before the game code, one picture per window shape, the same ones the page shows', (): void => {
  const page: string = readFileSync(new URL('../../play/index.html', import.meta.url), 'utf8');
  const asked: readonly (readonly [string, string])[] = [...page.matchAll(/<link rel="preload" as="image"[^>]* media="([^"]+)" href="([^"]+)"/g)].map((found: RegExpMatchArray): readonly [string, string] => [found[1] ?? '', found[2] ?? '']);
  const shape: string = /<source media="([^"]+)" srcset="[^"]*tall\.webp"/.exec(page)?.[1] ?? '';
  assert.ok(shape.length > 0);
  assert.deepEqual(asked, [
    [shape, '/src/title-gate/scene/tall.webp'],
    [`not all and ${shape}`, '/src/title-gate/scene/wide.webp'],
  ]);
  assert.ok(page.includes('src="/src/title-gate/scene/wide.webp"'));
  assert.ok(page.lastIndexOf('as="image"') < page.indexOf('rel="stylesheet"') && page.lastIndexOf('as="image"') < page.indexOf('type="module"'));
});
