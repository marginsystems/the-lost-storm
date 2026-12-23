import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SOURCE: URL = new URL('../', import.meta.url);
const SMALLEST = 12;
const DRAWN_SMALLER: ReadonlySet<string> = new Set<string>(['.hud-globe-group', '.hud-phone-plate']);

interface PhoneRule {
  readonly file: string;
  readonly selector: string;
  readonly body: string;
}

function phoneRules(): PhoneRule[] {
  const sheets: string[] = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((name: string): boolean => name.endsWith('.css'));
  return sheets.flatMap((file: string): PhoneRule[] =>
    [...readFileSync(new URL(file, SOURCE), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((match: RegExpExecArray): PhoneRule => ({ file, selector: (match[1] ?? '').trim(), body: match[2] ?? '' }))
      .filter((rule: PhoneRule): boolean => rule.selector.includes('body.touch')),
  );
}

void test('no phone rule sets text under twelve pixels', (): void => {
  const rules: PhoneRule[] = phoneRules();
  assert.ok(rules.length > 100, String(rules.length));
  const small: string[] = rules
    .filter((rule: PhoneRule): boolean => {
      const size: string | undefined = /font(?:-size)?:[^;]*?([\d.]+)px/.exec(rule.body)?.[1];
      return size !== undefined && Number(size) > 0 && Number(size) < SMALLEST;
    })
    .map((rule: PhoneRule): string => `${rule.file} ${rule.selector}`);
  assert.deepEqual(small, []);
});

void test('words drawn inside the shrunken globes are sized in screen pixels, twelve or more', (): void => {
  const sizes: number[] = phoneRules().flatMap((rule: PhoneRule): number[] => [...rule.body.matchAll(/font-size: calc\(var\(--glass-unit\) \* ([\d.]+)\)/g)].map((match: RegExpExecArray): number => Number(match[1])));
  assert.ok(sizes.length >= 4, String(sizes.length));
  assert.deepEqual(sizes.filter((size: number): boolean => size < SMALLEST), []);
});

void test('a phone never shrinks words with zoom, only the globes and their plate', (): void => {
  const zoomed: string[] = phoneRules()
    .filter((rule: PhoneRule): boolean => /(^|[\s;])zoom:/.test(rule.body))
    .map((rule: PhoneRule): string => rule.selector.split(/\s+/).at(-1) ?? '');
  assert.deepEqual(zoomed.filter((piece: string): boolean => !DRAWN_SMALLER.has(piece)), []);
});

void test('on an upright phone a friend notice stands above the hint line, not over the life orb and the map', (): void => {
  const upright: PhoneRule | undefined = phoneRules().find((rule: PhoneRule): boolean => rule.selector === 'body.touch .hud .social-toasts');
  for (const wanted of ['top: auto;', 'bottom: var(--ph-toast-bottom', 'flex-direction: column-reverse;']) assert.ok((upright?.body ?? '').includes(wanted), wanted);
});

void test('the small cards give their place to a friend notice', (): void => {
  const giving: PhoneRule | undefined = phoneRules().find((rule: PhoneRule): boolean => rule.selector.includes(':has(> .social-toasts > .social-toast:not(.leaving))'));
  assert.ok((giving?.body ?? '').includes('opacity: 0;'));
});

void test('the small cards leave the place under a new level number free', (): void => {
  const giving: PhoneRule | undefined = phoneRules().find((rule: PhoneRule): boolean => rule.selector.includes(':has(> .hud-bottom > .hud-xp > .progress-rise > .level-rise.in)'));
  assert.ok((giving?.body ?? '').includes('opacity: 0;'));
});

void test('in a fight on an upright phone a quest folds down to its name and count, so its words are not over the enemy', (): void => {
  const folded: PhoneRule | undefined = phoneRules().find((rule: PhoneRule): boolean => rule.selector === 'body.touch .under-fire > .hud-quests > .quest > .quest-goal');
  for (const wanted of ['max-height: 0;', 'margin-top: 0;', 'opacity: 0;']) assert.ok((folded?.body ?? '').includes(wanted), wanted);
});

void test('the turn-your-phone card waits for the walking lesson on the stick as well as for a hint line', (): void => {
  const card: string = readFileSync(new URL('./mobile/rotate-hint.ts', SOURCE), 'utf8');
  const controls: string = readFileSync(new URL('./mobile/touch-ui.ts', SOURCE), 'utf8');
  assert.ok(controls.includes("stick.classList.toggle('intro'") && controls.includes('startRotateHint(hudRoot, stick);'));
  assert.ok(card.includes("walkShown: 'intro'") && card.includes('element: stick, shown: LESSON.walkShown'));
});
