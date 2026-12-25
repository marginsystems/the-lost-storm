import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { clearMoments } from '../../sim/world/moments.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { World } from '../../sim/world/types.ts';
import { enterZone } from '../../sim/world/zones.ts';
import { QUEST_FOLD } from './quest-fold.ts';
import type { QuestTracker } from './quest-tracker.ts';
import { createEntrances, type Entrances } from './entrances.ts';
import { createQuestTracker } from './quest-tracker.ts';

const CONTENT: Content = loadContent();
const HIDEOUT: string = 'hideout';
const HALL: string = 'hall_of_time';
const LESSON: string = nameOf('wardens_lesson');
const ROAD: string = nameOf('road_storm');
const RATE: number = 30;
const LOOK_SECONDS: number = 1;
const HEIGHT: number = 65;
const FOLDED: string = `-${HEIGHT}px`;

function nameOf(quest: string): string {
  return must(CONTENT.quests.get(quest), quest).name;
}

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly offsetHeight: number = HEIGHT;
  readonly style = { marginBottom: '', transition: '', setProperty: (): void => undefined };
  readonly setAttribute = (): void => undefined;
  readonly addEventListener = (): void => undefined;
  readonly getBoundingClientRect = (): void => undefined;
  parent: FakeElement | null = null;
  className: string = '';
  own: string = '';

  readonly classList = {
    contains: (name: string): boolean => this.className.split(' ').includes(name),
    add: (name: string): void => {
      if (!this.classList.contains(name)) this.className = `${this.className} ${name}`;
    },
    remove: (name: string): void => {
      this.className = this.className.split(' ').filter((one: string): boolean => one !== name).join(' ');
    },
    toggle: (name: string, on: boolean): void => {
      if (on) this.classList.add(name);
      else this.classList.remove(name);
    },
  };

  get textContent(): string {
    return this.own + this.children.map((child: FakeElement): string => child.textContent).join('');
  }

  set textContent(value: string) {
    this.children.length = 0;
    this.own = value;
  }

  appendChild(child: FakeElement): void {
    child.remove();
    this.children.push(child);
    child.parent = this;
  }

  remove(): void {
    if (this.parent !== null) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }

  part(className: string): FakeElement {
    return must(this.children.find((child: FakeElement): boolean => child.classList.contains(className)), className);
  }
}

interface Screen {
  readonly tracker: QuestTracker;
  readonly entrances: Entrances;
  readonly timers: FakeTimers;
  readonly lines: () => readonly FakeElement[];
}

async function onScreen(work: (screen: Screen) => Promise<void>): Promise<void> {
  const made: FakeElement[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const page: Readonly<Record<string, unknown>> = {
    document: {
      createElement: (): FakeElement => {
        const element: FakeElement = new FakeElement();
        made.push(element);
        return element;
      },
    },
    window: { setTimeout: (task: () => void, ms: number): unknown => timers.timers.after(ms, task) },
  };
  const before: [string, PropertyDescriptor | undefined][] = Object.keys(page).map((name: string): [string, PropertyDescriptor | undefined] => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(page)) Object.defineProperty(globalThis, name, { configurable: true, value });
  try {
    const entrances: Entrances = createEntrances({ request: (): void => undefined });
    const tracker: QuestTracker = createQuestTracker(document.createElement('div'), undefined, entrances);
    const element: FakeElement = must(made.find((one: FakeElement): boolean => one.classList.contains('hud-quests')), 'the tracker');
    await work({ tracker, entrances, timers, lines: (): readonly FakeElement[] => element.children });
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
}

function newcomer(zone: string): World {
  const world: World = withoutGlitches(worldIn(CONTENT, zone, 3));
  world.player.level = 2;
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1, to_the_waystation: 1, wardens_lesson: 0, road_storm: 0 };
  Object.assign(world.player.flags, { first_moment: 'cleared', camp: 'reached', warden_met: 'met' });
  clearMoments(world);
  return world;
}

function look(world: World, tracker: QuestTracker): void {
  tracker.update(world);
  for (let step: number = 0; step < LOOK_SECONDS * RATE; step += 1) stepWorld(world, [], 1 / RATE);
  clearMoments(world);
  tracker.update(world);
}

function go(world: World, zone: string, exit: string): void {
  enterZone(world, zoneOf(CONTENT, zone), { type: 'exit', exit });
  clearMoments(world);
}

function names(lines: readonly FakeElement[]): string[] {
  return lines.map((line: FakeElement): string => line.part('quest-name').textContent);
}

function goalOf(line: FakeElement | undefined): FakeElement {
  return must(line, 'the line').part('quest-goal');
}

function leaving(lines: readonly FakeElement[]): string[] {
  return names(lines.filter((line: FakeElement): boolean => line.classList.contains('complete')));
}

void test('on the way out of the Hideout the lesson folds away without being struck through, and the road takes its place', (): Promise<void> => onScreen(async ({ tracker, entrances, timers, lines }: Screen): Promise<void> => {
  const world: World = newcomer(HIDEOUT);
  look(world, tracker);
  entrances.settle();
  assert.deepEqual(names(lines()), [LESSON]);
  assert.equal(lines()[0]?.classList.contains('in'), true);
  assert.equal(goalOf(lines()[0]).textContent, 'Talk to the Warden Guide');
  go(world, HALL, 'east');
  tracker.update(world);
  assert.deepEqual([names(lines()), leaving(lines())], [[LESSON, ROAD], [LESSON]]);
  assert.equal(lines()[0]?.style.marginBottom, '');
  assert.equal(lines()[1]?.classList.contains('in'), false);
  entrances.settle();
  assert.equal(lines()[0]?.style.marginBottom, FOLDED);
  assert.equal(lines()[1]?.classList.contains('in'), true);
  assert.equal(goalOf(lines()[0]).classList.contains('done'), false);
  await timers.advance(QUEST_FOLD.leaveMs);
  tracker.update(world);
  assert.deepEqual(names(lines()), [ROAD]);
}));

void test('back in the Hideout the road folds away unstruck and the lesson returns', (): Promise<void> => onScreen(async ({ tracker, timers, lines }: Screen): Promise<void> => {
  const world: World = newcomer(HALL);
  look(world, tracker);
  assert.deepEqual(names(lines()), [ROAD]);
  go(world, HIDEOUT, 'west');
  tracker.update(world);
  assert.deepEqual([names(lines()), leaving(lines())], [[ROAD, LESSON], [ROAD]]);
  assert.equal(goalOf(lines()[0]).classList.contains('done'), false);
  await timers.advance(QUEST_FOLD.leaveMs);
  tracker.update(world);
  assert.deepEqual(names(lines()), [LESSON]);
}));

void test('a finished lesson is struck through as it leaves, and the road follows it', (): Promise<void> => onScreen(async ({ tracker, timers, lines }: Screen): Promise<void> => {
  const world: World = newcomer(HIDEOUT);
  look(world, tracker);
  world.player.quests['wardens_lesson'] = 1;
  tracker.update(world);
  assert.deepEqual([names(lines()), leaving(lines())], [[LESSON, ROAD], [LESSON]]);
  assert.equal(goalOf(lines()[0]).classList.contains('done'), true);
  await timers.advance(QUEST_FOLD.leaveMs);
  assert.deepEqual(names(lines()), [ROAD]);
}));

void test('with nothing else to do the tracker names the way back to the lesson', (): Promise<void> => onScreen((screen: Screen): Promise<void> => {
  const { tracker, lines } = screen;
  const world: World = newcomer(HALL);
  world.player.level = 22;
  for (const quest of CONTENT.quests.values()) if (quest.id !== 'wardens_lesson') world.player.quests[quest.id] = quest.objectives.length;
  look(world, tracker);
  assert.deepEqual(lines().map((line: FakeElement): string => `${line.part('quest-name').textContent}: ${goalOf(line).textContent}`), [`${LESSON}: Go to the Hideout`]);
  return Promise.resolve();
}));
