import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embedCss } from './offline-css.ts';

void test('embedded gradients stay inside their SVG and adjacent assets are inlined', (): void => {
  const svg: string = `url("data:image/svg+xml,%3csvg%20stroke='url(%23brass)'%20fill='url(%23gold)'/%3e")`;
  const mask: string = `url('data:image/svg+xml,%3cpath%20filter="url(%23shadow)"/%3e')`;
  const css: string = `background:${svg},url(../floor.webp);mask:${mask};fill:url(#paint);src:url("/fonts/game.woff2")`;
  const files: string[] = [];
  const result: string = embedCss(css, 'assets/game.css', (path: string): string => {
    files.push(path);
    return 'data:packed';
  });
  assert.deepEqual(files, ['floor.webp', 'fonts/game.woff2']);
  assert.equal(result, `background:${svg},url("data:packed");mask:${mask};fill:url(#paint);src:url("data:packed")`);
});
