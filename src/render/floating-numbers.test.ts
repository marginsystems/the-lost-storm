import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector2 } from 'three';
import { must } from '../../test/support.ts';
import type { FloatingNumbers, NumberShow } from './floating-numbers.ts';
import { createFloatingNumbers, FLOATING_NUMBERS } from './floating-numbers.ts';

const STEP: number = 1 / 30;

interface Words {
  readonly nodeType: number;
  readonly nextSibling: null;
  nodeValue: string;
}

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly style = { transform: '', setProperty: (): void => undefined };
  parent: FakeElement | null = null;
  className: string = '';
  firstChild: Words | null = null;
  changes: number = 0;

  readonly classList = {
    add: (name: string): void => {
      this.className = `${this.className} ${name}`;
    },
  };

  get textContent(): string {
    return this.firstChild?.nodeValue ?? '';
  }

  set textContent(value: string) {
    this.changes += 1;
    this.firstChild = { nodeType: 3, nextSibling: null, nodeValue: value };
  }

  append(child: FakeElement): void {
    this.changes += 1;
    this.children.push(child);
    child.parent = this;
  }

  remove(): void {
    if (this.parent === null) return;
    this.parent.changes += 1;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }

  all(): readonly FakeElement[] {
    return [this, ...this.children.flatMap((child: FakeElement): readonly FakeElement[] => child.all())];
  }
}

interface Bench {
  readonly numbers: FloatingNumbers;
  readonly hit: (key: number, amount?: number) => void;
  readonly pass: (seconds: number) => void;
  readonly shown: () => readonly string[];
  readonly nodes: () => number;
  readonly changes: () => number;
}

function onPage(work: (bench: Bench) => void): void {
  const made: FakeElement[] = [];
  const before: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (): FakeElement => {
        const element: FakeElement = new FakeElement();
        made.push(element);
        return element;
      },
    },
  });
  try {
    const layer: HTMLDivElement = document.createElement('div');
    const page: FakeElement = must(made[0], 'the layer');
    const numbers: FloatingNumbers = createFloatingNumbers(layer, {
      project: (x: number, _y: number, z: number, out: Vector2): boolean => {
        out.set(x, z);
        return true;
      },
    });
    const live = (): readonly FakeElement[] => page.children.filter((one: FakeElement): boolean => one.className.split(' ').includes('damage-number'));
    work({
      numbers,
      hit: (key: number, amount: number = 5): void => {
        const number: NumberShow = { amount, kind: 'plain', key, x: key * 10, y: 0, z: 0 };
        numbers.show(number);
      },
      pass: (seconds: number): void => {
        for (let gone: number = 0; gone < seconds; gone += STEP) numbers.update(STEP);
      },
      shown: (): readonly string[] => live().map((one: FakeElement): string => one.all().map((part: FakeElement): string => part.textContent).join('')),
      nodes: (): number => page.children.length,
      changes: (): number => page.all().reduce((sum: number, one: FakeElement): number => sum + one.changes, 0),
    });
  } finally {
    if (before === undefined) Reflect.deleteProperty(globalThis, 'document');
    else Object.defineProperty(globalThis, 'document', before);
  }
}

void test('a fight writes its numbers into elements the page already has', (): void => {
  onPage(({ hit, pass, shown, nodes, changes }: Bench): void => {
    const start: number = changes();
    assert.deepEqual([shown().length, nodes()], [0, FLOATING_NUMBERS.atHand]);
    for (let round: number = 0; round < 6; round += 1) {
      for (let key: number = 1; key <= 5; key += 1) hit(key, round + key);
      pass(STEP);
      assert.deepEqual(shown().toSorted(), [1, 2, 3, 4, 5].map((key: number): string => String(round + key)).toSorted());
      pass(FLOATING_NUMBERS.numberLife + STEP * 2);
      assert.deepEqual(shown(), []);
    }
    assert.deepEqual([nodes(), changes()], [FLOATING_NUMBERS.atHand, start]);
  });
});

void test('a crowd gets more elements once and keeps them for the next crowd, up to a limit', (): void => {
  onPage(({ hit, pass, shown, nodes, changes }: Bench): void => {
    const crowd: number = FLOATING_NUMBERS.atHand + 8;
    const strike = (many: number): void => {
      for (let key: number = 1; key <= many; key += 1) hit(key);
      pass(STEP);
    };
    const rest = (): void => pass(FLOATING_NUMBERS.numberLife + STEP * 2);
    strike(crowd);
    assert.equal(shown().length, crowd);
    rest();
    const after: number = changes();
    strike(crowd);
    rest();
    assert.deepEqual([nodes(), changes()], [crowd, after]);
    strike(FLOATING_NUMBERS.numberPool + 10);
    rest();
    assert.equal(nodes(), FLOATING_NUMBERS.numberPool);
  });
});
