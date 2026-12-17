import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { createTitleAccount } from './title-account.ts';
import type { AccountPart, AccountView, TitleAccount, TitleAccountParts } from './title-account.ts';

interface Part extends AccountPart {
  readonly attributes: Set<string>;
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

function shown(view: AccountView): { readonly everywhere: boolean; readonly flag: string | undefined } {
  const everywhere: Part = part();
  const dataset: Record<string, string | undefined> = {};
  const parts: TitleAccountParts = {
    root: { dataset, classList: { add: (): void => undefined, remove: (): void => undefined } },
    button: part(),
    browser: part(),
    email: part(),
    line: part(),
    method: part(),
    name: part(),
    everywhere,
    note: part(),
  };
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const control: TitleAccount = createTitleAccount(parts, timers.timers);
  control.show(view, '');
  return { everywhere: !everywhere.attributes.has('hidden'), flag: dataset['everywhere'] };
}

void test('sign out everywhere shows only for a signed-in player on a server that offers it', (): void => {
  assert.deepEqual(shown({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true }), { everywhere: true, flag: 'on' });
  assert.deepEqual(shown({ kind: 'signed-in', method: 'email', name: 'a•••@example.com', everywhere: false }), { everywhere: false, flag: 'off' });
  assert.deepEqual(shown({ kind: 'guest', google: true, email: true }), { everywhere: false, flag: 'off' });
  assert.deepEqual(shown({ kind: 'hidden' }), { everywhere: false, flag: 'off' });
});
