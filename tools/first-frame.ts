import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const FIRST_FRAME = {
  page: 'id="title-gate"',
  sheets: ['src/title-gate/first-frame.css', 'src/title-gate/gate-hint.css'],
  preloads: '<link rel="preload"',
  after: '<div class="title-card">',
  hold: '<script> </script>',
} as const;

const SHEET: RegExp = /[ \t]*<link rel="stylesheet"[^>]*>\n?/g;

export function sheetTag(path: string): string {
  return `<link rel="stylesheet" href="/${path}" />`;
}

function placeOf(html: string, mark: string): number {
  const at: number = html.indexOf(mark);
  if (at < 0) throw new Error(`the play page has no ${mark} for its first frame`);
  return at;
}

export function inlineFirstFrame(html: string, read: (path: string) => string): string {
  if (!html.includes(FIRST_FRAME.page)) return html;
  return FIRST_FRAME.sheets.reduce((page: string, path: string): string => {
    const tag: string = sheetTag(path);
    const at: number = placeOf(page, tag);
    return `${page.slice(0, at)}<style>\n${read(path)}</style>${page.slice(at + tag.length)}`;
  }, html);
}

export function paintBeforeSheets(html: string): string {
  if (!html.includes(FIRST_FRAME.page)) return html;
  const sheets: readonly string[] = (html.match(SHEET) ?? []).map((tag: string): string => tag.trim());
  if (sheets.length === 0) throw new Error('the play page has no stylesheet to move behind its first frame');
  const bare: string = html.replace(SHEET, '');
  const early: number = placeOf(bare, FIRST_FRAME.preloads);
  const late: number = placeOf(bare, FIRST_FRAME.after);
  const asked: string = sheets.map((tag: string): string => tag.replace('rel="stylesheet"', 'rel="preload" as="style"')).join('');
  return `${bare.slice(0, early)}${asked}${bare.slice(early, late)}${sheets.join('')}${FIRST_FRAME.hold}${bare.slice(late)}`;
}

export function firstFrame(root: string): Plugin[] {
  return [
    {
      name: 'lost-storm-first-frame-styles',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler: (html: string): string => inlineFirstFrame(html, (path: string): string => readFileSync(resolve(root, path), 'utf8')),
      },
    },
    {
      name: 'lost-storm-first-frame-order',
      apply: 'build',
      transformIndexHtml: { order: 'post', handler: paintBeforeSheets },
    },
  ];
}
