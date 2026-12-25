import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem, WorldEvent } from '../sim/world/types.ts';
import { createPlayEvents } from './play-events.ts';
import type { PlayEvents } from './play-events.ts';
import type { MomentWeight } from './render/time-moment.ts';
import { MOMENT } from './render/time-moment.ts';

const XP: WorldEvent = { type: 'xp', hero: 1, amount: 5, reduced: null };
const LEVEL_UP: WorldEvent = { type: 'level_up', hero: 1, level: 2 };
const CHANGED: WorldEvent = { type: 'character_changed' };
const HIT_AT = 10;
const IN_THE_DIP: number = HIT_AT + MOMENT.dip + MOMENT.hold / 2;

interface Bench {
  readonly events: PlayEvents;
  readonly calls: string[];
  momentous: boolean;
}

function bench(): Bench {
  const calls: string[] = [];
  const note = (name: string) => (): void => void calls.push(name);
  const state: Bench = {
    calls,
    momentous: false,
    events: createPlayEvents({
      listeners: [note('tracker'), note('actors'), note('effects')],
      play: (event: WorldEvent): void => void calls.push(`sound ${event.type}`),
      unseen: (): boolean => false,
      lying: (): readonly GroundItem[] => [],
      hud: note('hud'),
      takeMoment: (): MomentWeight | null => (state.momentous ? 'kill' : null),
      changed: note('changed'),
      hurry: note('hurry'),
      wantCarried: note('carried'),
      rewear: note('rewear'),
      seconds: (): number => HIT_AT,
    }),
  };
  return state;
}

void test('listeners hear a batch in order, then each event sounds, then the HUD hears it', (): void => {
  const { events, calls } = bench();
  events.present([]);
  assert.deepEqual(calls, ['tracker', 'actors', 'effects', 'hud']);
  calls.length = 0;
  events.present([XP, XP]);
  assert.deepEqual(calls, ['tracker', 'actors', 'effects', 'sound xp', 'sound xp', 'changed', 'carried', 'hud']);
});

void test('a zone change is presented without the HUD', (): void => {
  const { events, calls } = bench();
  events.presentScene([]);
  assert.deepEqual(calls, ['tracker', 'actors', 'effects']);
});

void test('only an event that changes the save marks it and asks for the carried pictures', (): void => {
  const { events, calls } = bench();
  events.present([]);
  assert.ok(!calls.includes('changed') && !calls.includes('carried'));
  events.present([XP]);
  assert.ok(calls.includes('changed') && calls.includes('carried') && !calls.includes('hurry'));
});

void test('an urgent event marks the save before it hurries it', (): void => {
  const { events, calls } = bench();
  events.present([LEVEL_UP]);
  assert.ok(calls.indexOf('changed') >= 0 && calls.indexOf('hurry') > calls.indexOf('changed'));
  assert.ok(!calls.includes('rewear'));
});

void test('a changed character loads its gear once, however many changes came', (): void => {
  const { events, calls } = bench();
  events.present([CHANGED, CHANGED]);
  assert.equal(calls.filter((call: string): boolean => call === 'rewear').length, 1);
});

void test('the world slows when the effects ask for it, and a zone change clears it', (): void => {
  const state: Bench = bench();
  state.events.present([]);
  assert.equal(state.events.scale(IN_THE_DIP), 1);
  state.momentous = true;
  state.events.present([]);
  assert.equal(state.events.scale(IN_THE_DIP), MOMENT.low);
  state.events.clearMoment();
  assert.equal(state.events.scale(IN_THE_DIP), 1);
});
