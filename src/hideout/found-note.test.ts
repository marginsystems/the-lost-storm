import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPointedItems } from '../hud/pointed-items.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import { createFoundNotes, foundNote } from './found-note.ts';
import type { ToastNoteOptions } from './social-toasts.ts';

void test('an item that cannot be shown from here is said to be where it lies, and one that is shown needs no words', (): void => {
  assert.equal(foundNote('Vital Hood', 'in_stash')?.title, 'Vital Hood is in your stash');
  assert.equal(foundNote('Vital Hood', 'in_satchel')?.title, 'Vital Hood is in your porter’s satchel');
  assert.equal(foundNote('Vital Hood', 'shown'), null);
  assert.equal(foundNote('Vital Hood', 'missed'), null);
});

void test('the notice leaves once the item is shown, so it never lies over the open stash', (): void => {
  const pointed: PointedItems = createPointedItems();
  const shown: string[] = [];
  const say = createFoundNotes(
    {
      note: (options: ToastNoteOptions): void => void shown.push(options.key ?? ''),
      dismiss: (key: string): void => void shown.splice(0, shown.length, ...shown.filter((held: string): boolean => held !== key)),
    },
    pointed,
  );
  pointed.find(7, false);
  say('Vital Hood', 'in_stash');
  assert.deepEqual(shown, ['found-item'], 'it stays while the item waits to be shown');
  pointed.reach(7);
  assert.deepEqual(shown, []);
  pointed.find(8, false);
  say('Vital Hood', 'in_stash');
  pointed.worn([8]);
  pointed.worn([]);
  pointed.point([]);
  assert.deepEqual(shown, [], 'advice he gives next takes it away as well');
});
