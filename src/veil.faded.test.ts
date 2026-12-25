import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface FadedPiece {
  readonly file: string;
  readonly rest: string;
  readonly shown: string;
}

const PIECES: readonly FadedPiece[] = [
  { file: './hud/target.css', rest: '.hud-target', shown: '.hud-target.visible' },
  { file: './minimap/minimap.css', rest: '.minimap-overlay', shown: '.minimap.overlay .minimap-overlay' },
  { file: './hud/weapon-hud.css', rest: '.slot-changes', shown: '.slot.changes .slot-changes' },
  { file: './objective/objective.css', rest: '.objective-arrow', shown: '.objective-arrow.visible' },
  { file: './objective/arrow-name.css', rest: '.objective-arrow-name', shown: '.objective-arrow-name.visible' },
  { file: './hud/boss.css', rest: '.hud-boss', shown: '.hud-boss.visible' },
  { file: './hud/boss.css', rest: '.hud-bark', shown: '.hud-bark.visible' },
  { file: './hud/hud.css', rest: '.hud-notice', shown: '.hud-notice.visible' },
  { file: './hud/hud.css', rest: '.xp-note', shown: '.xp-note.visible' },
  { file: './hud/hud.css', rest: '.hud-tooltip', shown: '.hud-tooltip.visible' },
  { file: './hud/fps.css', rest: '.hud-fps', shown: '.hud-fps.shown' },
  { file: './hud/pause.css', rest: '.pause-hurt', shown: '.pause-hurt.shown' },
  { file: './hud/globes.css', rest: '.globe-frost', shown: '.hud-globe.low.life .globe-frost' },
  { file: './hud/globes.css', rest: '.globe-flash', shown: '.hud-globe.hit .globe-flash' },
  { file: './hud/globes.css', rest: '.globe-mend', shown: '.hud-globe.mending .globe-mend' },
  { file: './hud/flasks.css', rest: '.globe-restore', shown: '.hud-globe.restoring .globe-restore' },
  { file: './hud/flasks.css', rest: '.fv-mark', shown: '.flask-vessel.fv-upgrade .fv-mark' },
  { file: './hud/dialogue.css', rest: '.hud-dialogue', shown: '.hud-dialogue.open' },
];

function ruleBody(css: string, selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

function transitions(body: string): string[] {
  const found: RegExpExecArray | null = /transition:([^;]*);/.exec(body);
  return (found?.[1] ?? '').split(',').map((part: string): string => part.trim().replace(/\s+/g, ' '));
}

function opacityMs(list: readonly string[]): string {
  const opacity: string | undefined = list.find((part: string): boolean => part.startsWith('opacity '));
  return /var\(--spring-[a-z]+-ms\)/.exec(opacity ?? '')?.[0] ?? '';
}

void test('a piece that fades out leaves hit testing once its fade ends and is back before its fade-in starts', (): void => {
  for (const piece of PIECES) {
    const css: string = readFileSync(new URL(piece.file, import.meta.url), 'utf8');
    const rest: string = ruleBody(css, piece.rest);
    const shown: string = ruleBody(css, piece.shown);
    const restList: string[] = transitions(rest);
    const shownList: string[] = transitions(shown);
    const fade: string = opacityMs(restList);
    assert.notEqual(fade, '', piece.rest);
    assert.ok(rest.includes('opacity: 0;'), piece.rest);
    assert.ok(rest.includes('visibility: hidden;'), piece.rest);
    assert.ok(restList.includes(`visibility 0s linear ${fade}`), piece.rest);
    assert.ok(shown.includes('visibility: visible;'), piece.shown);
    assert.deepEqual(shownList, restList.map((part: string): string => (part.startsWith('visibility ') ? 'visibility 0s' : part)), piece.shown);
  }
});
