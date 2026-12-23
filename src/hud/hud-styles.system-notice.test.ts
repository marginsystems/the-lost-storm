import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface Rule {
  readonly selector: string;
  readonly body: string;
}

const NOTICES: readonly string[] = ['save-notice', 'stall-notice', 'update-notice'];

function rulesOf(path: string): readonly Rule[] {
  const css: string = readFileSync(new URL(path, import.meta.url), 'utf8');
  return css
    .split('}')
    .map((part: string): Rule => ({ selector: (part.split('{')[0] ?? '').trim(), body: part.split('{')[1] ?? '' }))
    .filter((rule: Rule): boolean => rule.selector !== '');
}

const RULES: readonly Rule[] = rulesOf('./system-notice.css');
const bodyOf = (selector: string): string => RULES.find((rule: Rule): boolean => rule.selector === selector)?.body ?? '';
const place = (name: string): string => /top: calc\((\d+)px/.exec(bodyOf(`.hud > .${name}`))?.[1] ?? 'none';

void test('no two notices of the game itself stand in the same place on a wide window', (): void => {
  const tops: readonly number[] = NOTICES.map((name: string): number => Number(place(name))).toSorted((a: number, b: number): number => a - b);
  tops.slice(1).forEach((top: number, index: number): void => assert.ok(top - (tops[index] ?? top) >= 48, `${top}`));
});

void test('on a phone a notice of the game stands where the small cards stand, not over the life orb and the map', (): void => {
  const phone: string = bodyOf('body.touch .hud > :is(.save-notice, .stall-notice, .update-notice)');
  for (const wanted of ['top: auto;', 'bottom: var(--ph-toast-bottom', 'left: var(--ph-toast-x', 'width: var(--ph-toast-w']) assert.ok(phone.includes(wanted), wanted);
});

void test('the buttons of a notice are large enough for a thumb on a phone', (): void => {
  const buttons: string = bodyOf('body.touch :is(.stall-resume, .save-notice-reload, .update-notice-reload, .update-notice-dismiss)');
  assert.ok(buttons.includes('min-height: 44px;'));
});

void test('the Reload button of an update grows in beside the words instead of appearing in one frame', (): void => {
  assert.equal(RULES.some((rule: Rule): boolean => rule.selector.includes('update-notice-reload') && rule.body.includes('display:')), false);
  assert.ok(bodyOf('.update-notice-reload').includes('max-width: 0;'));
  assert.ok(bodyOf('.update-notice.live .update-notice-reload').includes('opacity: 1;'));
});

void test('the small cards on a phone give their place to a notice of the game', (): void => {
  const giving: Rule | undefined = rulesOf('../mobile/touch-cards.css').find((rule: Rule): boolean => rule.selector.includes(':has(> :is(.save-notice, .stall-notice, .update-notice).on)'));
  assert.ok((giving?.selector ?? '').endsWith(':is(.ask-line, .keep-card, .community-nudge)'));
  assert.ok((giving?.body ?? '').includes('opacity: 0;'));
});
