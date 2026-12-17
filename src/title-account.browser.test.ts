import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { createTitleAccount, offersSignIn, TITLE_ACCOUNT } from './title-account.ts';
import type { AccountPart, TitleAccount, TitleAccountParts } from './title-account.ts';

interface Part extends AccountPart {
  readonly attributes: Set<string>;
}

interface Screen {
  readonly parts: Readonly<Record<'button' | 'browser' | 'email' | 'line' | 'note', Part>>;
  readonly timers: FakeTimers;
  readonly view: TitleAccount;
}

function part(): Part {
  const attributes: Set<string> = new Set<string>(['hidden']);
  return {
    textContent: '',
    attributes,
    setAttribute: (): void => undefined,
    toggleAttribute: (name: string, force: boolean): boolean => {
      if (force) attributes.add(name);
      else attributes.delete(name);
      return force;
    },
  };
}

function screen(): Screen {
  const named = { button: part(), browser: part(), email: part(), line: part(), note: part() };
  const parts: TitleAccountParts = { root: { dataset: {}, classList: { add: (): void => undefined, remove: (): void => undefined } }, method: part(), name: part(), everywhere: part(), ...named };
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  return { parts: named, timers, view: createTitleAccount(parts, timers.timers) };
}

function shown(target: Part): boolean {
  return !target.attributes.has('hidden');
}

void test('the app shows only the browser sign-in button', (): void => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'browser' }, '');
  assert.deepEqual([shown(ui.parts.browser), shown(ui.parts.button), shown(ui.parts.email), shown(ui.parts.line)], [true, false, false, false]);
  assert.ok(offersSignIn({ kind: 'browser' }));
});

void test('the waiting note carries the code the browser must approve', async (): Promise<void> => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'browser' }, '');
  ui.view.show({ kind: 'browser' }, 'Approve code {code} in your browser.', { code: 'K7QM-3XPD' });
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.equal(ui.parts.note.textContent, 'Approve code K7QM-3XPD in your browser.');
  ui.view.show({ kind: 'browser' }, 'Approve code {code} in your browser.', { code: 'ABCD-EFGH' });
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.equal(ui.parts.note.textContent, 'Approve code ABCD-EFGH in your browser.');
});

void test('signing in marks the browser button busy as it does the Google one', (): void => {
  const ui: Screen = screen();
  ui.view.signingIn('asking');
  assert.ok(ui.parts.browser.attributes.has(TITLE_ACCOUNT.busyAttribute));
  ui.view.signingIn('idle');
  assert.ok(!ui.parts.browser.attributes.has(TITLE_ACCOUNT.busyAttribute));
});
