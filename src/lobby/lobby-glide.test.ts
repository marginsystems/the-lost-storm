import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGlide, LOBBY_GLIDE } from './lobby-glide.ts';
import type { Glide, GlideBody } from './lobby-glide.ts';

interface Panel extends GlideBody {
  place: number;
  scrollTop: number;
  readonly drawn: string[];
}

function shiftOf(transform: string): number {
  const read: RegExpExecArray | null = /translateY\((-?[\d.]+)px\)/.exec(transform);
  return read === null ? 0 : Number(read[1]);
}

function panel(place: number): Panel {
  const classes: Set<string> = new Set<string>();
  const style: { transform: string } = { transform: '' };
  const drawn: string[] = [];
  const made: Panel = {
    place,
    scrollTop: 0,
    drawn,
    style,
    classList: {
      add: (...names: string[]): void => {
        for (const name of names) classes.add(name);
      },
      remove: (...names: string[]): void => {
        for (const name of names) classes.delete(name);
      },
    },
    getBoundingClientRect: (): { readonly top: number } => {
      const top: number = made.place + shiftOf(style.transform);
      drawn.push(`${classes.has(LOBBY_GLIDE.heldClass) ? 'held' : 'free'} ${top}`);
      return { top };
    },
  };
  return made;
}

void test('a panel whose place changes starts from where it was drawn and is then let go', (): void => {
  const body: Panel = panel(220);
  const glide: Glide = createGlide(body);
  glide((): void => {
    body.place = 40;
  }, true);
  assert.deepEqual(body.drawn, ['free 220', 'held 40', 'held 220']);
  assert.equal(body.style.transform, '');
});

void test('a panel nobody sees, or that stays where it is, is not moved', (): void => {
  const hidden: Panel = panel(220);
  createGlide(hidden)((): void => {
    hidden.place = 40;
  }, false);
  assert.deepEqual(hidden.drawn, []);
  const still: Panel = panel(220);
  createGlide(still)((): void => undefined, true);
  assert.deepEqual(still.drawn, ['free 220', 'held 220']);
});

void test('a change inside a change is one movement', (): void => {
  const body: Panel = panel(100);
  const glide: Glide = createGlide(body);
  glide((): void => {
    body.place = 80;
    glide((): void => {
      body.place = 10;
    }, true);
  }, true);
  assert.deepEqual(body.drawn, ['free 100', 'held 10', 'held 100']);
});

void test('a list scrolled inside the panel counts as moved by what it scrolled', (): void => {
  const body: Panel = panel(0);
  body.scrollTop = 60;
  createGlide(body)((): void => {
    body.scrollTop = 0;
  }, true);
  assert.deepEqual(body.drawn, ['free 0', 'held 0', 'held -60']);
});
