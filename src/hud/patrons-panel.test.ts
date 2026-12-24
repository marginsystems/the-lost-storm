import assert from 'node:assert/strict';
import { test } from 'node:test';
import { patronFooterAction, patronGroups, PATRONS_PANEL, patronsNote } from './patrons-panel.ts';
import type { PatronEntry } from './patron-roll.ts';

void test('patronGroups groups entries by tier order and skips empty sections', (): void => {
  const entries: readonly PatronEntry[] = [
    { displayName: 'Fern', tier: 'wayfarer' },
    { displayName: 'Wren', tier: 'warden' },
    { displayName: 'Moss', tier: 'wayfarer' },
  ];
  assert.deepEqual(patronGroups(entries), [
    { tier: 'warden', heading: 'Warden Patrons', entries: [{ displayName: 'Wren', tier: 'warden' }] },
    {
      tier: 'wayfarer',
      heading: 'Wayfarers',
      entries: [
        { displayName: 'Fern', tier: 'wayfarer' },
        { displayName: 'Moss', tier: 'wayfarer' },
      ],
    },
  ]);
  assert.deepEqual(patronGroups([]), []);
});

void test('patronGroups includes Stormkeepers between Warden Patrons and Wayfarers when present', (): void => {
  const entries: readonly PatronEntry[] = [
    { displayName: 'Wren', tier: 'warden' },
    { displayName: 'Ash', tier: 'stormkeeper' },
    { displayName: 'Fern', tier: 'wayfarer' },
  ];
  assert.deepEqual(
    patronGroups(entries).map((group): string => group.heading),
    ['Warden Patrons', 'Stormkeepers', 'Wayfarers'],
  );
});

void test('patronsNote reports reading, unreachable, empty and populated states', (): void => {
  assert.equal(patronsNote(null), PATRONS_PANEL.unreachable);
  assert.equal(patronsNote({ kind: 'unreachable' }), PATRONS_PANEL.unreachable);
  assert.equal(patronsNote({ kind: 'reading' }), PATRONS_PANEL.reading);
  assert.equal(patronsNote({ kind: 'names', entries: [] }), 'No name is cut here yet. Supporters can add theirs on the Support page.');
  assert.equal(patronsNote({ kind: 'names', entries: [{ displayName: 'Wren', tier: 'warden' }] }), '');
});

void test('patronFooterAction tailors the Support link and upgrade sub-note to the player tier', (): void => {
  assert.deepEqual(patronFooterAction(null), { label: 'Support The Lost Storm', note: null });
  assert.deepEqual(patronFooterAction('wayfarer'), {
    label: 'Upgrade to Stormkeeper',
    note: 'Your Wayfarer pack counts toward upgrading',
  });
  assert.deepEqual(patronFooterAction('stormkeeper'), {
    label: 'Upgrade to Warden Patron',
    note: 'Your Stormkeeper pack counts toward upgrading',
  });
  assert.deepEqual(patronFooterAction('warden'), { label: 'Manage your name on the stone', note: null });
});
