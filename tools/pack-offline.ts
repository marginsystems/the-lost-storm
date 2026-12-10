import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, posix, resolve } from 'node:path';
import { build } from 'vite';
import { OFFLINE, PORTAL, filesUnder, localRefs, megabytes } from './portal.ts';
import type { PortalFile } from './portal.ts';

const ROOT: string = resolve(import.meta.dirname, '..');
const OUT: string = join(ROOT, OFFLINE.outDir);
const ENTRY: string = 'The Lost Storm.html';
const MEDIA: Readonly<Record<string, string>> = {
  '.avif': 'image/avif',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function mediaType(path: string): string {
  return MEDIA[extname(path)] ?? 'application/octet-stream';
}

function file64(path: string): string {
  return readFileSync(join(OUT, path)).toString('base64');
}

function dataUrl(path: string): string {
  return `data:${mediaType(path)};base64,${file64(path)}`;
}

function inlineCss(path: string): string {
  const css: string = readFileSync(join(OUT, path), 'utf8');
  return css.replace(/url\(\s*(["']?)([^"'\s)]+)\1\s*\)/g, (match: string, _quote: string, href: string): string => {
    if (href.startsWith('data:') || href.startsWith('#')) return match;
    const ref: string = href.startsWith('/') ? href.slice(1) : posix.normalize(posix.join(posix.dirname(path), href));
    return `url("${dataUrl(ref)}")`;
  }).replace(/<\/style/gi, '<\\/style');
}

function embeddedFile(file: PortalFile): string {
  if (!/^[\w./-]+$/.test(file.path)) throw new Error(`Unexpected offline asset path ${file.path}`);
  return `<script id="offline-asset:${file.path}" type="application/octet-stream" data-media-type="${mediaType(file.path)}">${file64(file.path)}</script>`;
}

function offlinePage(): string {
  const html: string = readFileSync(join(OUT, PORTAL.page.to), 'utf8');
  const chunks: readonly PortalFile[] = filesUnder(join(OUT, 'assets')).filter((file: PortalFile): boolean => extname(file.path) === '.js');
  if (chunks.length !== 1) throw new Error(`Expected one offline JavaScript bundle, found ${chunks.length}`);
  const script: RegExp = /<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/;
  const entry: string | undefined = script.exec(html)?.[1];
  if (entry === undefined || entry !== `assets/${chunks[0]?.path}`) throw new Error('The offline entry does not point at its JavaScript bundle');
  const page: string = html.replace(script, '').replace(/<link\b[^>]+>/g, (tag: string): string => {
    const href: string | undefined = /\bhref="\.\/([^"]+)"/.exec(tag)?.[1];
    if (href === undefined) return tag;
    if (tag.includes('rel="stylesheet"')) return `<style>${inlineCss(href)}</style>`;
    return tag.replace(`./${href}`, dataUrl(href));
  });
  const paths: readonly string[] = localRefs(page);
  if (paths.length > 0) throw new Error(`The offline page still references ${paths.join(', ')}`);
  const code: string = readFileSync(join(OUT, entry), 'utf8').replace(/<\/script/gi, '<\\/script');
  const payload: readonly string[] = filesUnder(OUT).filter((file: PortalFile): boolean => file.path !== PORTAL.page.to && !file.path.startsWith('assets/')).map(embeddedFile);
  return page.replace('</body>', (): string => `${payload.join('\n')}\n<script type="module">\n${code}\n</script>\n</body>`);
}

await build({ root: ROOT, mode: OFFLINE.mode, build: { modulePreload: false, rollupOptions: { output: { codeSplitting: false } } } });
const stage: string = mkdtempSync(join(OUT, '.pack-'));
try {
  const archive: string = join(stage, OFFLINE.zip);
  writeFileSync(join(stage, ENTRY), offlinePage());
  const documents: readonly string[] = ['LICENSE', 'ASSETS.md', 'licenses'];
  for (const document of documents) cpSync(join(ROOT, document), join(stage, document), { recursive: true });
  execFileSync('zip', ['-q', '-r', '-D', '-X', basename(archive), ENTRY, ...documents], { cwd: stage });
  renameSync(archive, join(ROOT, OFFLINE.zip));
  process.stdout.write(`offline: wrote ${OFFLINE.zip} (${megabytes(statSync(join(ROOT, OFFLINE.zip)).size)})\n`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
