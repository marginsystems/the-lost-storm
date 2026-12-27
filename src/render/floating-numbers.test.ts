import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector2 } from 'three';
import { must } from '../../test/support.ts';
import type { FloatingNumbers, NumberShow } from './floating-numbers.ts';
import type { NumberKind } from './number-crowd.ts';
import { createFloatingNumbers, FLOATING_NUMBERS } from './floating-numbers.ts';
import { NUMBER_CROWD } from './number-crowd.ts';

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
  readonly hit: (key: number, amount?: number, kind?: NumberKind) => void;
  readonly pass: (seconds: number) => void;
  readonly shown: () => readonly string[];
  readonly standing: () => ReadonlySet<object>;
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
      hit: (key: number, amount: number = 5, kind: NumberKind = 'plain'): void => {
        const number: NumberShow = { amount, kind, key, x: key * 10, y: 0, z: 0 };
        numbers.show(number);
      },
      pass: (seconds: number): void => {
        for (let gone: number = 0; gone < seconds; gone += STEP) numbers.update(STEP);
      },
      shown: (): readonly string[] => live().map((one: FakeElement): string => one.all().map((part: FakeElement): string => part.textContent).join('')),
      standing: (): ReadonlySet<object> => new Set<object>(live()),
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

void test('a blow on forty enemies builds only the numbers left standing, never the ones it pushes out in the same frame', (): void => {
  onPage(({ hit, pass, shown, nodes, changes }: Bench): void => {
    const strike = (turn: number): void => {
      for (let key: number = 1; key <= 40; key += 1) hit(turn * 100 + key, key);
      pass(STEP);
      assert.deepEqual(shown().toSorted(), Array.from({ length: NUMBER_CROWD.crowdCap }, (_: unknown, index: number): string => String(40 - index)).toSorted());
    };
    strike(0);
    assert.equal(nodes(), FLOATING_NUMBERS.atHand);
    strike(1);
    const settled: number = changes();
    for (let turn: number = 2; turn < 6; turn += 1) strike(turn);
    assert.equal(nodes(), NUMBER_CROWD.crowdCap * 2);
    assert.equal(changes(), settled);
  });
});

void test('a number pushed out by a later blow leaves in that frame, and its element rests a frame before it is used again so its motion starts afresh', (): void => {
  onPage(({ hit, pass, standing }: Bench): void => {
    for (let key: number = 1; key <= NUMBER_CROWD.crowdCap; key += 1) hit(key);
    pass(STEP);
    const first: ReadonlySet<object> = standing();
    for (let key: number = 101; key <= 100 + NUMBER_CROWD.crowdCap; key += 1) hit(key);
    pass(STEP);
    const second: ReadonlySet<object> = standing();
    assert.equal(second.size, NUMBER_CROWD.crowdCap);
    assert.equal([...second].filter((element: object): boolean => first.has(element)).length, 0);
  });
});

void test('hits that merge before they are drawn show their sum once', (): void => {
  onPage(({ hit, pass, shown }: Bench): void => {
    hit(1, 5);
    hit(1, 7);
    hit(1, 8);
    pass(STEP);
    assert.deepEqual(shown(), ['20']);
    hit(1, 10);
    pass(STEP);
    assert.deepEqual(shown(), ['30']);
  });
});

void test('a crowd gets more elements once and keeps them for the next crowd, up to a limit', (): void => {
  onPage(({ hit, pass, shown, nodes, changes }: Bench): void => {
    const crowd: number = FLOATING_NUMBERS.atHand + 8;
    const strike = (many: number): void => {
      for (let key: number = 1; key <= many; key += 1) hit(key, key, 'crit');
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
