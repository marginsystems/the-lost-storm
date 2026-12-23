import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const LEGIBLE = {
  voidGround: [0xba, 0xbf, 0xc4],
  least: 4.5,
  hudSelector: '.hud',
  voidSelector: "body[data-zone-kind='void'] .hud",
} as const;

interface Rgba {
  readonly rgb: readonly [number, number, number];
  readonly alpha: number;
}

function block(css: string, selector: string): string {
  const found: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  assert.ok(found !== undefined, `no block for ${selector}`);
  return found;
}

function rgbaOf(css: string, property: string): Rgba {
  const match: RegExpExecArray | null = new RegExp(`${property}:\\s*rgba\\((\\d+),\\s*(\\d+),\\s*(\\d+),\\s*([\\d.]+)\\)`).exec(css);
  assert.ok(match !== null, `no rgba for ${property}`);
  return { rgb: [Number(match[1]), Number(match[2]), Number(match[3])], alpha: Number(match[4]) };
}

function over(top: Rgba, under: readonly [number, number, number]): [number, number, number] {
  const mix = (index: 0 | 1 | 2): number => top.rgb[index] * top.alpha + under[index] * (1 - top.alpha);
  return [mix(0), mix(1), mix(2)];
}

function channel(value: number): number {
  const share: number = value / 255;
  return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: readonly [number, number, number]): number {
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrast(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const light: number = Math.max(luminance(a), luminance(b));
  const dark: number = Math.min(luminance(a), luminance(b));
  return (light + 0.05) / (dark + 0.05);
}

function hintContrast(tokens: string): number {
  const plate: [number, number, number] = over(rgbaOf(tokens, '--legible-plate'), LEGIBLE.voidGround);
  return contrast(over(rgbaOf(tokens, '--text-dim'), plate), plate);
}

void test('a hint on its plate reads clearly over the pale In-Between, where the plain plate washes out', (): void => {
  const opening: string = readFileSync(new URL('./opening.css', import.meta.url), 'utf8');
  const hud: string = readFileSync(new URL('../hud/hud.css', import.meta.url), 'utf8');
  const plain: number = hintContrast(block(hud, LEGIBLE.hudSelector));
  const inVoid: number = hintContrast(block(opening, LEGIBLE.voidSelector));
  assert.ok(plain < LEGIBLE.least, `the plain plate is already legible on the void (${plain.toFixed(2)}), so this rule is not needed`);
  assert.ok(inVoid >= LEGIBLE.least, `hint text on the void reaches only ${inVoid.toFixed(2)}:1`);
});

const PAGE = { least: 4.5, leastPixels: 14, grain: { rgb: [76, 56, 31], alpha: 0.2 }, across: [0.25, 0.75], down: [0.84, 0.95], samples: 10 } as const;

interface Shade {
  readonly x: number;
  readonly y: number;
  readonly from: number;
  readonly to: number;
  readonly color: Rgba;
}

function shadesOf(css: string): readonly Shade[] {
  const corners: Shade[] = [...css.matchAll(/ellipse at (\d+)% (\d+)%, rgba\((\d+), (\d+), (\d+), ([\d.]+)\), transparent (\d+)%/g)].map(([, x, y, r, g, b, alpha, end]: RegExpMatchArray): Shade => ({
    x: Number(x) / 100,
    y: Number(y) / 100,
    from: Number(end) / 100,
    to: 0,
    color: { rgb: [Number(r), Number(g), Number(b)], alpha: Number(alpha) },
  }));
  const rim: RegExpExecArray | null = /ellipse at center, transparent (\d+)%, rgba\((\d+), (\d+), (\d+), ([\d.]+)\) 100%/.exec(css);
  assert.ok(rim !== null, 'no shaded rim on the sheet');
  return [{ x: 0.5, y: 0.5, from: Number(rim[1]) / 100, to: 1, color: { rgb: [Number(rim[2]), Number(rim[3]), Number(rim[4])], alpha: Number(rim[5]) } }, ...corners.toReversed()];
}

function shadedAt(ground: readonly [number, number, number], shades: readonly Shade[], x: number, y: number): readonly [number, number, number] {
  return shades.reduce((under: readonly [number, number, number], shade: Shade): readonly [number, number, number] => {
    const reachX: number = Math.max(shade.x, 1 - shade.x) * Math.SQRT2;
    const reachY: number = Math.max(shade.y, 1 - shade.y) * Math.SQRT2;
    const away: number = Math.hypot((x - shade.x) / reachX, (y - shade.y) / reachY);
    const strength: number = Math.min(1, Math.max(0, (away - shade.from) / (shade.to - shade.from)));
    return over({ rgb: shade.color.rgb, alpha: shade.color.alpha * strength }, under);
  }, ground);
}

void test('the line that says how to close the page reads clearly wherever it lies on the shaded sheet', (): void => {
  const css: string = readFileSync(new URL('./reader.css', import.meta.url), 'utf8');
  const hint: string = block(css, '.reader-hint');
  const sheet: string = block(css, '.reader-sheet::before');
  const hex: RegExpExecArray | null = /background-color: #([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(sheet);
  assert.ok(hex !== null, 'no paper colour');
  const paper: readonly [number, number, number] = over(PAGE.grain, [Number.parseInt(hex[1] ?? '', 16), Number.parseInt(hex[2] ?? '', 16), Number.parseInt(hex[3] ?? '', 16)]);
  const shades: readonly Shade[] = shadesOf(sheet);
  assert.ok(shades.length >= 3, 'the sheet lost its shaded corners');
  let least: number = Number.POSITIVE_INFINITY;
  for (let column: number = 0; column <= PAGE.samples; column += 1) {
    for (let row: number = 0; row <= PAGE.samples; row += 1) {
      const at = (range: readonly [number, number], step: number): number => range[0] + ((range[1] - range[0]) * step) / PAGE.samples;
      const under: readonly [number, number, number] = shadedAt(paper, shades, at(PAGE.across, column), at(PAGE.down, row));
      least = Math.min(least, contrast(over(rgbaOf(hint, 'color'), under), under));
    }
  }
  assert.ok(least >= PAGE.least, `the close hint reaches only ${least.toFixed(2)}:1`);
  assert.ok(Number(/font-size:\s*(\d+)px/.exec(hint)?.[1] ?? 0) >= PAGE.leastPixels);
});
