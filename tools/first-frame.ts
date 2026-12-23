import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const FIRST_FRAME = {
  page: 'id="title-gate"',
  sheets: ['src/page-transition.css', 'src/title-gate/first-frame.css', 'src/title-gate/gate-hint.css'],
  soft: 'src/title-gate/gate-soft.css',
  tokens: 'src/tokens.css',
  preloads: '<link rel="preload"',
  expect: '<link rel="expect" href="#title-gate" blocking="render">',
  after: '<div class="title-card">',
  hold: '<script> </script>',
} as const;

const SHEET: RegExp = /[ \t]*<link rel="stylesheet"[^>]*>\n?/g;
const USED: RegExp = /var\((--[\w-]+)/g;
const DECLARED: RegExp = /(--[\w-]+):\s*([^;]+);/g;

export function sheetTag(path: string): string {
  return `<link rel="stylesheet" href="/${path}" />`;
}

function placeOf(html: string, mark: string): number {
  const at: number = html.indexOf(mark);
  if (at < 0) throw new Error(`the play page has no ${mark} for its first frame`);
  return at;
}

function declaredIn(css: string): ReadonlyMap<string, string> {
  return new Map<string, string>([...css.matchAll(DECLARED)].map((found: RegExpMatchArray): readonly [string, string] => [found[1] ?? '', found[2] ?? '']));
}

export function tokensFor(css: string, tokens: string): string {
  const own: ReadonlyMap<string, string> = declaredIn(css);
  const shared: ReadonlyMap<string, string> = declaredIn(tokens.slice(0, placeOf(tokens, '\n}')));
  const names: readonly string[] = [...new Set<string>([...css.matchAll(USED)].map((found: RegExpMatchArray): string => found[1] ?? ''))].filter((name: string): boolean => !own.has(name));
  const lines: readonly string[] = names.map((name: string): string => {
    const value: string | undefined = shared.get(name);
    if (value === undefined) throw new Error(`the first frame uses ${name}, which ${FIRST_FRAME.tokens} does not define`);
    return `  ${name}: ${value};\n`;
  });
  return `:root {\n${lines.join('')}}\n`;
}

export function inlineFirstFrame(html: string, read: (path: string) => string): string {
  if (!html.includes(FIRST_FRAME.page)) return html;
  const css: string = FIRST_FRAME.sheets.map(read).join('\n');
  const soft: string = read(FIRST_FRAME.soft);
  const at: number = placeOf(html, sheetTag(FIRST_FRAME.sheets[0]));
  const bare: string = [...FIRST_FRAME.sheets, FIRST_FRAME.soft].reduce((page: string, path: string): string => {
    const from: number = placeOf(page, sheetTag(path));
    return page.slice(0, from) + page.slice(from + sheetTag(path).length);
  }, html);
  const late: number = placeOf(bare, FIRST_FRAME.after);
  return `${bare.slice(0, at)}<style>\n${tokensFor(css + soft, read(FIRST_FRAME.tokens))}${css}</style>${bare.slice(at, late)}<style>\n${soft}</style>${bare.slice(late)}`;
}

export function paintBeforeSheets(html: string): string {
  if (!html.includes(FIRST_FRAME.page)) return html;
  const sheets: readonly string[] = (html.match(SHEET) ?? []).map((tag: string): string => tag.trim());
  if (sheets.length === 0) throw new Error('the play page has no stylesheet to move behind its first frame');
  const bare: string = html.replace(SHEET, '');
  const early: number = placeOf(bare, FIRST_FRAME.preloads);
  const late: number = placeOf(bare, FIRST_FRAME.after);
  const asked: string = sheets.map((tag: string): string => tag.replace('rel="stylesheet"', 'rel="preload" as="style"')).join('');
  return `${bare.slice(0, early)}${FIRST_FRAME.expect}${asked}${bare.slice(early, late)}${sheets.join('')}${FIRST_FRAME.hold}${bare.slice(late)}`;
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
