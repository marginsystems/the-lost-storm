import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector2 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { createLootLabels } from './loot-labels.ts';
import type { TagSize, TagSizes } from './tag-sizes.ts';

class FakeClassList {
  private readonly tokens: Set<string> = new Set<string>();
  private readonly log: string[];

  constructor(log: string[]) {
    this.log = log;
  }

  set className(value: string) {
    this.tokens.clear();
    for (const part of value.split(/\s+/)) if (part.length > 0) this.tokens.add(part);
  }

  add(token: string): void {
    this.log.push(`write:add:${token}`);
    this.tokens.add(token);
  }

  remove(token: string): void {
    this.log.push(`write:remove:${token}`);
    this.tokens.delete(token);
  }

  toggle(token: string, force?: boolean): boolean {
    this.log.push(`write:toggle:${token}`);
    const next: boolean = force ?? !this.tokens.has(token);
    if (next) this.tokens.add(token);
    else this.tokens.delete(token);
    return next;
  }

  contains(token: string): boolean {
    return this.tokens.has(token);
  }
}

class FakeStyle {
  private readonly props: Map<string, string> = new Map<string, string>();
  private readonly log: string[];
  private currentTransform: string = '';

  constructor(log: string[]) {
    this.log = log;
  }

  get transform(): string {
    return this.currentTransform;
  }

  set transform(value: string) {
    this.log.push('write:transform');
    this.currentTransform = value;
  }

  setProperty(name: string, value: string): void {
    this.log.push(`write:prop:${name}`);
    this.props.set(name, value);
  }

  getPropertyValue(name: string): string {
    return this.props.get(name) ?? '';
  }
}

class FakeElement {
  readonly classList: FakeClassList;
  readonly style: FakeStyle;
  readonly dataset: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  textContent: string = '';

  constructor(log: string[]) {
    this.classList = new FakeClassList(log);
    this.style = new FakeStyle(log);
  }

  set className(value: string) {
    this.classList.className = value;
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }

  addEventListener(): void {}

  remove(): void {}

  contains(node: unknown): boolean {
    return node === this || this.children.some((child: FakeElement): boolean => child.contains(node));
  }
}

function makeDrop(id: number, x: number, z: number, rarity: string, base: string): GroundItem {
  const item: ItemInstance = { uid: id, base, rarity, level: 50, affixes: [], ledger: null };
  return { id, pos: { x, z }, from: { x, z }, content: { kind: 'item', item }, age: 2, kept: false, find: null };
}

void test('loot label updates batch all size reads without interleaved DOM writes and skip redundant style writes', (): void => {
  const log: string[] = [];
  const prevWindow: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevDocument: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const prevHtmlElement: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
  Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: FakeElement });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener: (): void => undefined } });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (): FakeElement => new FakeElement(log),
      elementFromPoint: (): null => null,
    },
  });
  try {
    const content: Content = loadContent();
    const world: World = createWorld(content, { now: 1000, seed: 7, save: null });
    world.lootFilter = { rare: ['weapon'] };
    const bases: readonly string[] = ['rusted_blade', 'leather_cap', 'traveller_cloak'];
    world.ground = Array.from({ length: 12 }, (_: unknown, index: number): GroundItem => makeDrop(index + 1, world.player.pos.x + (index % 4) * 0.6, world.player.pos.z + Math.floor(index / 4) * 0.6, index % 2 === 0 ? 'rare' : 'magic', bases[index % bases.length] ?? 'rusted_blade'));
    const camera = {
      project(x: number, _y: number, z: number, out: Vector2): boolean {
        out.set(400 + (x - world.player.pos.x) * 20, 300 + (z - world.player.pos.z) * 20);
        return true;
      },
    };
    const itemNames = { shown: (): boolean => true };
    const tagSizes: TagSizes<HTMLElement> = {
      size(): TagSize {
        log.push('read:size');
        return { width: 110, height: 24 };
      },
    };
    const layer: HTMLDivElement = document.createElement('div');
    const loot = createLootLabels(layer, camera, { onPickup: (): void => undefined, onLootEnter: (): void => undefined, onLootMove: (): void => undefined, onLootLeave: (): void => undefined }, itemNames, tagSizes);

    log.length = 0;
    loot.update(0.016, world, [], { width: 1280, height: 720 }, []);
    const firstRead: number = log.indexOf('read:size');
    const lastRead: number = log.lastIndexOf('read:size');
    assert.ok(firstRead >= 0 && lastRead > firstRead);
    const betweenReads: string[] = log.slice(firstRead, lastRead + 1).filter((entry: string): boolean => entry !== 'read:size');
    assert.deepEqual(betweenReads, []);
    assert.ok(log.includes('write:transform'));

    log.length = 0;
    loot.update(0.016, world, [], { width: 1280, height: 720 }, []);
    const steadyWrites: string[] = log.filter((entry: string): boolean => entry.startsWith('write:'));
    assert.deepEqual(steadyWrites, []);
  } finally {
    if (prevWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.defineProperty(globalThis, 'window', prevWindow);
    if (prevDocument === undefined) Reflect.deleteProperty(globalThis, 'document');
    else Object.defineProperty(globalThis, 'document', prevDocument);
    if (prevHtmlElement === undefined) Reflect.deleteProperty(globalThis, 'HTMLElement');
    else Object.defineProperty(globalThis, 'HTMLElement', prevHtmlElement);
  }
});
