import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GuidePage } from '../guide/site.ts';
import { GUIDE_PAGES } from '../guide/site.ts';
import { esc } from '../guide/html.ts';
import { CHANGELOG_PATH } from '../changelog/page.ts';
import { absolute, SITE } from './head.ts';

export const HIDDEN_PAGES: readonly string[] = ['/privacy.html', '/terms.html'];
export const NOINDEX_APP_PAGES: readonly string[] = ['/armory/', '/auction/'];
export const CLOSED_PATHS: readonly string[] = ['/v1/', '/sounds/', '/models/', '/textures/', '/audio/'];
export const SITEMAP_PATH: string = '/sitemap.xml';

export const HEROES_PATH: string = '/heroes/';
export const FORUMS_PATH: string = '/forums/';
export const SUPPORT_PATH: string = '/support/';
export const STORY_PATH: string = '/story/';

const ISO_DATE: RegExp = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}):(\d{2})Z)?$/;
const CHANGELOG_FILE: RegExp = /^(\d{4}-\d{2}-\d{2})\.json$/;
const DEFAULT_CHANGELOG_DIR: string = resolve(import.meta.dirname, '../../data/changelog');
const CLOCK_LIMITS = { hour: 23, minute: 59, second: 59 } as const;

function isValidIsoDate(value: string): boolean {
  const match: RegExpExecArray | null = ISO_DATE.exec(value);
  const datePart: string | undefined = match?.[1];
  if (datePart === undefined) return false;
  const parsed: Date = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== datePart) return false;
  if (match?.[2] !== undefined) {
    const hour: number = Number(match[2]);
    const minute: number = Number(match[3]);
    const second: number = Number(match[4]);
    if (hour > CLOCK_LIMITS.hour || minute > CLOCK_LIMITS.minute || second > CLOCK_LIMITS.second) return false;
  }
  return true;
}

export function latestSiteDate(changelogDir: string = DEFAULT_CHANGELOG_DIR): string {
  const dates: readonly string[] = readdirSync(changelogDir)
    .flatMap((name: string): readonly string[] => {
      const match: RegExpExecArray | null = CHANGELOG_FILE.exec(name);
      return match?.[1] === undefined ? [] : [match[1]];
    })
    .toSorted();
  const latest: string | undefined = dates.at(-1);
  if (latest === undefined || !isValidIsoDate(latest)) throw new Error(`no dated changelog files in ${changelogDir}`);
  return latest;
}

export function indexedPages(): readonly string[] {
  return ['/', SITE.playPath, HEROES_PATH, FORUMS_PATH, SUPPORT_PATH, STORY_PATH, CHANGELOG_PATH, ...GUIDE_PAGES.map((page: GuidePage): string => page.href)];
}

export function sitemapXml(paths: readonly string[] = indexedPages(), lastmod: string = latestSiteDate()): string {
  if (!isValidIsoDate(lastmod)) throw new Error(`invalid sitemap lastmod date: ${lastmod}`);
  const urls: string = paths.map((path: string): string => `  <url><loc>${esc(absolute(path))}</loc><lastmod>${esc(lastmod)}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function robotsTxt(): string {
  return ['User-agent: *', 'Allow: /', ...CLOSED_PATHS.map((path: string): string => `Disallow: ${path}`), '', `Sitemap: ${absolute(SITEMAP_PATH)}`, ''].join('\n');
}
