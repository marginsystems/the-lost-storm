import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { place } from './overlay-place.ts';
import type { PanelCover } from './panel-cover.ts';
import { createPanelCover } from './panel-cover.ts';
import type { TagSize } from './tag-sizes.ts';

type Box = readonly [left: number, top: number, right: number, bottom: number];

const PAGE: Box = [0, 0, 390, 844];
const SHEET: Box = [8, 399, 330, 652];
const CHIP: Box = [88, 668, 308, 696];
const NAME: TagSize = { width: 100, height: 22 };

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly style = { transform: '' };
  parentElement: FakeElement | null = null;
  className: string = '';
  box: Box = PAGE;
  reads: number = 0;
  visibility: string = 'visible';

  readonly classList = {
    contains: (name: string): boolean => this.className.split(' ').includes(name),
    toggle: (name: string, on: boolean): void => {
      const others: string[] = this.className.split(' ').filter((one: string): boolean => one !== name && one !== '');
      this.className = (on ? [...others, name] : others).join(' ');
    },
  };

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  getBoundingClientRect(): Record<string, number> {
    this.reads += 1;
    const [left, top, right, bottom] = this.box;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  querySelector(selector: string): FakeElement | null {
    const name: string = selector.replace(':scope > .', '');
    return this.children.find((child: FakeElement): boolean => child.classList.contains(name)) ?? null;
  }

  querySelectorAll(selector: string): readonly FakeElement[] {
    const names: readonly string[] = selector.split(', ').map((one: string): string => one.slice(1));
    return this.children.filter((child: FakeElement): boolean => names.some((name: string): boolean => child.classList.contains(name)));
  }

  add(className: string, box: Box = PAGE): FakeElement {
    const child: FakeElement = Object.assign(new FakeElement(), { className, box });
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
}

interface Screen {
  readonly cover: PanelCover;
  readonly hud: FakeElement;
  readonly chat: FakeElement;
  readonly chip: FakeElement;
  readonly at: (className: string, x: number, y: number) => FakeElement;
  readonly frame: (due?: boolean) => void;
  readonly reads: () => number;
}

function onPhone(work: (screen: Screen) => void): void {
  const made: FakeElement[] = [];
  const hud: FakeElement = new FakeElement();
  hud.className = 'hud ph-chat-dock';
  const chat: FakeElement = hud.add('hideout-chat open', SHEET);
  const chip: FakeElement = chat.add('chat-chip', CHIP);
  const page: Readonly<Record<string, unknown>> = {
    document: {
      getElementById: (id: string): FakeElement | null => (id === 'hud' ? hud : null),
      createElement: (): FakeElement => {
        const element: FakeElement = new FakeElement();
        made.push(element);
        return element;
      },
    },
    HTMLElement: FakeElement,
    getComputedStyle: (element: FakeElement): { readonly visibility: string } => ({ visibility: element.visibility }),
  };
  const before: [string, PropertyDescriptor | undefined][] = Object.keys(page).map((name: string): [string, PropertyDescriptor | undefined] => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(page)) Object.defineProperty(globalThis, name, { configurable: true, value });
  try {
    const root: HTMLDivElement = document.createElement('div');
    const names: FakeElement = must(made[0], 'the layer of names');
    const cover: PanelCover = createPanelCover(root, { size: (): TagSize => NAME });
    work({
      cover,
      hud,
      chat,
      chip,
      at: (className: string, x: number, y: number): FakeElement => {
        const label: FakeElement = names.add(className);
        label.add('plate');
        place(label, { x, y });
        return label;
      },
      frame: (due: boolean = true): void => {
        cover.read(due);
        cover.cover();
      },
      reads: (): number => [names, ...names.children, ...names.children.flatMap((one: FakeElement): FakeElement[] => one.children), chat, chip].reduce((sum: number, one: FakeElement): number => sum + one.reads, 0),
    });
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

const hidden = (label: FakeElement): boolean => label.classList.contains('under-panel');

void test('a folded chat on a phone covers the names under its chip and none beside it', (): void => {
  onPhone(({ at, frame, chat }: Screen): void => {
    const beside: FakeElement = at('loot-label', 200, 500);
    const under: FakeElement = at('loot-label', 200, 690);
    frame();
    assert.deepEqual([beside, under].map(hidden), [false, true]);
    chat.classList.toggle('unfolded', true);
    frame(false);
    assert.deepEqual([beside, under].map(hidden), [true, false]);
    chat.classList.toggle('unfolded', false);
    frame(false);
    assert.deepEqual([beside, under].map(hidden), [false, true]);
  });
});

void test('names come back once the last panel closes, and a hidden panel covers nothing', (): void => {
  onPhone(({ at, frame, chat, chip }: Screen): void => {
    const under: FakeElement = at('npc-label', 200, 690);
    frame();
    assert.equal(hidden(under), true);
    chip.visibility = 'hidden';
    frame();
    assert.equal(hidden(under), false);
    chip.visibility = 'visible';
    frame();
    chat.classList.toggle('open', false);
    frame(false);
    assert.equal(hidden(under), false);
  });
});

void test('a number that appears under a panel is hidden in its very first frame', (): void => {
  onPhone(({ at, frame, cover, hud }: Screen): void => {
    hud.add('hud-panel open', [0, 0, 390, 300]);
    frame();
    const under: FakeElement = at('damage-number crit', 100, 200);
    const beside: FakeElement = at('damage-number', 100, 400);
    cover.cover();
    assert.deepEqual([under, beside].map(hidden), [true, false]);
  });
});

void test('between two readings a frame asks the page for no box at all', (): void => {
  onPhone(({ at, frame, reads }: Screen): void => {
    const label: FakeElement = at('loot-label', 200, 500);
    frame();
    const before: number = reads();
    for (let step: number = 0; step < 30; step += 1) {
      place(label, { x: 200, y: 500 + step * 6 });
      frame(false);
    }
    assert.equal(hidden(label), true);
    assert.equal(reads(), before);
  });
});
