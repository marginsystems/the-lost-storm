import { posix } from 'node:path';

export function embedCss(css: string, path: string, encode: (file: string) => string): string {
  return css.replace(/url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^"'\s)]+))\s*\)/gi, (match: string, double: string | undefined, single: string | undefined, bare: string | undefined): string => {
    const href: string = double ?? single ?? bare ?? '';
    if (href === '' || /^data:/i.test(href) || href.startsWith('#')) return match;
    const ref: string = href.startsWith('/') ? href.slice(1) : posix.join(posix.dirname(path), href);
    return `url("${encode(ref)}")`;
  }).replace(/<\/style/gi, '<\\/style');
}
