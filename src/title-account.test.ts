import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { createTitleAccount, offersSignIn, TITLE_ACCOUNT } from './title-account.ts';
import type { AccountPart, TitleAccount, TitleAccountParts } from './title-account.ts';

interface Part extends AccountPart {
  readonly attributes: Set<string>;
  readonly values: Map<string, string>;
}

interface Screen {
  readonly parts: TitleAccountParts;
  readonly classes: Set<string>;
  readonly dataset: Record<string, string | undefined>;
  readonly button: Part;
  readonly browser: Part;
  readonly email: Part;
  readonly line: Part;
  readonly method: Part;
  readonly name: Part;
  readonly everywhere: Part;
  readonly note: Part;
  readonly timers: FakeTimers;
  readonly view: TitleAccount;
}

function part(): Part {
  const attributes: Set<string> = new Set<string>(['hidden']);
  const values: Map<string, string> = new Map<string, string>();
  return {
    textContent: '',
    attributes,
    values,
    setAttribute: (name: string, value: string): void => {
      values.set(name, value);
    },
    toggleAttribute: (name: string, force: boolean): boolean => {
      if (force) attributes.add(name);
      else attributes.delete(name);
      return force;
    },
  };
}

function screen(): Screen {
  const classes: Set<string> = new Set<string>();
  const dataset: Record<string, string | undefined> = {};
  const [button, browser, email, line, method, name, everywhere, note]: readonly [Part, Part, Part, Part, Part, Part, Part, Part] = [part(), part(), part(), part(), part(), part(), part(), part()];
  const parts: TitleAccountParts = {
    root: {
      dataset,
      classList: {
        add: (...values: string[]): void => {
          for (const value of values) classes.add(value);
        },
        remove: (...values: string[]): void => {
          for (const value of values) classes.delete(value);
        },
      },
    },
    button,
    browser,
    email,
    line,
    method,
    name,
    everywhere,
    note,
  };
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  return { parts, classes, dataset, button, browser, email, line, method, name, everywhere, note, timers, view: createTitleAccount(parts, timers.timers) };
}

function visible(target: Part): boolean {
  return !target.attributes.has('hidden');
}

void test('a hidden account shows nothing and does not fade anything in', (): void => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'hidden' }, '');
  assert.deepEqual([visible(ui.button), visible(ui.line), visible(ui.note)], [false, false, false]);
  assert.ok(!ui.classes.has('shown'));
  assert.equal(ui.dataset['state'], 'hidden');
});

void test('a guest sees the sign-in button and nothing else', (): void => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  assert.deepEqual([visible(ui.button), visible(ui.line), visible(ui.note)], [true, false, false]);
  assert.ok(ui.classes.has('shown'));
  assert.equal(ui.dataset['state'], 'guest');
});

void test('a signed-in player sees their name and the sign-out line, with a fallback when Google gave no name', (): void => {
  const named: Screen = screen();
  named.view.show({ kind: 'signed-in', method: 'google', name: 'Ada Stormborn', everywhere: false }, '');
  assert.deepEqual([visible(named.button), visible(named.line)], [false, true]);
  assert.equal(named.name.textContent, 'Ada Stormborn');
  const unnamed: Screen = screen();
  unnamed.view.show({ kind: 'signed-in', method: 'google', name: null, everywhere: false }, '');
  assert.equal(unnamed.name.textContent, TITLE_ACCOUNT.fallbackName);
});

void test('a change of state fades out first and swaps the content only after the fade', async (): Promise<void> => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  ui.view.show({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }, '');
  assert.ok(!ui.classes.has('shown'));
  assert.deepEqual([visible(ui.button), visible(ui.line)], [true, false]);
  await ui.timers.advance(TITLE_ACCOUNT.swapMs - 1);
  assert.deepEqual([visible(ui.button), visible(ui.line)], [true, false]);
  await ui.timers.advance(1);
  assert.deepEqual([visible(ui.button), visible(ui.line)], [false, true]);
  assert.equal(ui.name.textContent, 'Ada');
  assert.ok(ui.classes.has('shown'));
});

void test('a note appears with the same fade and is cleared the same way', async (): Promise<void> => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  ui.view.show({ kind: 'guest', google: true, email: false }, 'Sign-in did not work. Try again.');
  assert.ok(!ui.classes.has('shown'));
  assert.equal(visible(ui.note), false);
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.equal(ui.note.textContent, 'Sign-in did not work. Try again.');
  assert.equal(visible(ui.note), true);
  assert.equal(visible(ui.button), true);
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.equal(visible(ui.note), false);
});

void test('showing the same thing again does nothing, and only the last of several quick changes lands', async (): Promise<void> => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }, '');
  ui.view.show({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }, '');
  assert.ok(ui.classes.has('shown'));
  assert.equal(ui.timers.pending(), 0);
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  ui.view.show({ kind: 'hidden' }, '');
  ui.view.show({ kind: 'signed-in', method: 'google', name: 'Bran', everywhere: false }, '');
  assert.equal(ui.timers.pending(), 1);
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.equal(ui.name.textContent, 'Bran');
  assert.deepEqual([visible(ui.button), visible(ui.line)], [false, true]);
});

void test('going from visible to hidden fades out and stays out', async (): Promise<void> => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  ui.view.show({ kind: 'hidden' }, '');
  await ui.timers.advance(TITLE_ACCOUNT.swapMs);
  assert.ok(!ui.classes.has('shown'));
  assert.equal(visible(ui.button), false);
});

void test('a sign-in is on offer only to a guest with at least one method', (): void => {
  assert.equal(offersSignIn({ kind: 'guest', google: true, email: false }), true);
  assert.equal(offersSignIn({ kind: 'guest', google: false, email: true }), true);
  assert.equal(offersSignIn({ kind: 'guest', google: false, email: false }), false);
  assert.equal(offersSignIn({ kind: 'hidden' }), false);
  assert.equal(offersSignIn({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }), false);
});

void test('a guest sees only the sign-in methods the server offers', (): void => {
  const both: Screen = screen();
  both.view.show({ kind: 'guest', google: true, email: true }, '');
  assert.deepEqual([visible(both.button), visible(both.email)], [true, true]);
  const emailOnly: Screen = screen();
  emailOnly.view.show({ kind: 'guest', google: false, email: true }, '');
  assert.deepEqual([visible(emailOnly.button), visible(emailOnly.email)], [false, true]);
});

void test('a signed-in player sees which method was used beside the name', (): void => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'signed-in', method: 'email', name: 'a•••@example.com', everywhere: false }, '');
  assert.equal(ui.method.textContent, 'Email');
  assert.equal(ui.name.textContent, 'a•••@example.com');
  assert.ok(!visible(ui.email));
  const google: Screen = screen();
  google.view.show({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }, '');
  assert.equal(google.method.textContent, 'Google');
});

function rulesFor(css: string, selector: string): string[] {
  const bodies: string[] = [];
  for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (head === undefined || body === undefined) continue;
    if (head.split(',').some((piece: string): boolean => piece.trim().split(/\s+/).at(-1)?.split(':')[0] === selector)) bodies.push(body);
  }
  return bodies;
}

void test('a rule nested in a media query is read like any other', (): void => {
  assert.deepEqual(rulesFor('.a { x: 1; } @media (max-width: 9px) { .a { x: 2; } .b .a { x: 3; } }', '.a'), [' x: 1; ', ' x: 2; ', ' x: 3; ']);
});

void test('the Google control is the page\'s own button, dressed by the same rules as the email button, so the two can never differ', (): void => {
  const css: string = readFileSync(new URL('./title-account.css', import.meta.url), 'utf8');
  const page: string = readFileSync(new URL('../play/index.html', import.meta.url), 'utf8');
  assert.match(page, /<button id="title-google" type="button" class="title-google title-signin" hidden>/);
  assert.ok(!page.includes('title-google-official'), 'the page still mounts Google\'s own widget');
  assert.ok(!css.includes('title-google-official'));
  const heads: string[] = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((rule: RegExpMatchArray): string => rule[1] ?? '');
  const dressed = (name: string): string[] =>
    heads
      .filter((head: string): boolean => head.includes(`.${name}.title-signin`))
      .map((head: string): string =>
        head
          .split(',')
          .map((piece: string): string => piece.trim())
          .filter((piece: string): boolean => piece.includes('.title-signin') && !piece.includes('.emailing') && !piece.includes('[data-busy]'))
          .map((piece: string): string => piece.replace(`.${name}`, '.it'))
          .filter((piece: string): boolean => piece.includes('.it'))
          .join(' | '),
      );
  assert.ok(dressed('title-google').length >= 2);
  assert.deepEqual(dressed('title-google'), dressed('title-email-open'));
  const radii: string[] = rulesFor(css, '.title-signin').flatMap((body: string): string[] => [...body.matchAll(/border-radius\s*:\s*([^;]+);/g)].map((found: RegExpMatchArray): string => (found[1] ?? '').trim()));
  assert.ok(radii.length > 0);
  for (const radius of radii) assert.ok(Number.parseFloat(radius) <= 4, `a sign-in button has a ${radius} radius`);
});

void test('the Signing in label swaps with the idle label by a spring fade, never as a jump', (): void => {
  const css: string = readFileSync(new URL('./title-account.css', import.meta.url), 'utf8');
  const page: string = readFileSync(new URL('../play/index.html', import.meta.url), 'utf8');
  assert.match(page, /<span class="title-signin-idle">Sign in with Google<\/span><span class="title-signin-busy" aria-hidden="true">Signing in…<\/span>/);
  for (const label of ['.title-signin-idle', '.title-signin-busy']) {
    const moving: string[] = rulesFor(css, label).filter((body: string): boolean => /transition\s*:/.test(body));
    assert.ok(moving.length > 0, `${label} has no transition`);
    for (const body of moving) assert.ok(body.includes('var(--spring-smooth-ms) var(--spring-smooth)'), body);
  }
});

void test('the button is marked busy from the press, and cannot be pressed again only while the server is answering', (): void => {
  const ui: Screen = screen();
  ui.view.show({ kind: 'guest', google: true, email: false }, '');
  const state = (): readonly (boolean | string | undefined)[] => [ui.button.attributes.has(TITLE_ACCOUNT.busyAttribute), ui.button.attributes.has('disabled'), ui.button.values.get('aria-busy')];
  assert.deepEqual(state(), [false, false, undefined]);
  ui.view.signingIn('asking');
  assert.deepEqual(state(), [true, false, 'true']);
  ui.view.signingIn('exchanging');
  assert.deepEqual(state(), [true, true, 'true']);
  ui.view.signingIn('idle');
  assert.deepEqual(state(), [false, false, 'false']);
  assert.ok(!ui.button.attributes.has('aria-busy'), 'aria-busy was written as an empty attribute, which reads as false');
  assert.ok(visible(ui.button));
});
