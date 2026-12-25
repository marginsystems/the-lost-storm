import { esc } from '../guide/html.ts';
import type { Crumb } from '../site/head.ts';
import { article, breadcrumbList, ldScript, shareTags, SITE } from '../site/head.ts';
import type { ChangelogEntry, ChangelogHighlight, ChangelogSection } from '../../src/changelog/entry.ts';
import { CHANGELOG, latestEntry, versionLabel } from '../../src/changelog/entry.ts';

export const CHANGELOG_PATH: string = '/changelog/';
export const LATEST_MARK: string = '<div class="changelog-latest" data-changelog></div>';
export const PAGE_MARK: string = '<div id="changelog"></div>';

export const CHANGELOG_COPY: { readonly title: string; readonly heading: string; readonly kicker: string; readonly lede: string; readonly description: string; readonly more: string; readonly read: string; readonly tech: string; readonly highlights: string } = {
  title: `Changelog · ${SITE.name}`,
  heading: 'Every update',
  kicker: 'Changelog',
  lede: 'What changed in the game, newest first. A new entry lands with every major update.',
  description: `Every major update to ${SITE.name}, the free browser action RPG: new acts, skills, items, co-op and fixes, newest first.`,
  more: 'Every update',
  read: 'Read the full notes',
  tech: 'Technical notes',
  highlights: 'Highlights',
};

export const LANDING_PICKS: number = 3;
const LATEST_PREVIEW_LINES: number = 4;

const MONTHS: readonly string[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TITLE: RegExp = /<title>[\s\S]*?<\/title>/;

export function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  const name: string | undefined = MONTHS[Number(month) - 1];
  if (year === undefined || name === undefined || day === undefined) throw new Error(`not a date: ${date}`);
  return `${Number(day)} ${name} ${year}`;
}

export function anchorOf(entry: ChangelogEntry): string {
  return `update-${entry.date}`;
}

function stamp(entry: ChangelogEntry): string {
  return `<time datetime="${esc(entry.date)}">${esc(formatDate(entry.date))}</time>`;
}

function versionTag(entry: ChangelogEntry, className: string): string {
  return `<span class="${className}">${esc(versionLabel(entry))}</span>`;
}

function lineList(lines: readonly string[], className: string): string {
  return `<ul class="${className}">${lines.map((line: string): string => `<li>${esc(line)}</li>`).join('')}</ul>`;
}

function picture(highlight: ChangelogHighlight, className: string): string {
  if (highlight.image === null) return '';
  return `<img class="${className}" src="${esc(highlight.image.src)}" width="${CHANGELOG.image.width}" height="${CHANGELOG.image.height}" loading="lazy" decoding="async" alt="${esc(highlight.image.alt)}" />`;
}

function highlightItem(highlight: ChangelogHighlight, prefix: string): string {
  const pictured: string = highlight.image === null ? '' : ` ${prefix}-pick-pictured`;
  return `<li class="${prefix}-pick${pictured}">${picture(highlight, `${prefix}-pick-image`)}<div class="${prefix}-pick-copy"><h3 class="${prefix}-pick-title">${esc(highlight.title)}</h3><p class="${prefix}-pick-text">${esc(highlight.text)}</p></div></li>`;
}

function highlightList(highlights: readonly ChangelogHighlight[], prefix: string): string {
  if (highlights.length === 0) return '';
  return `<ul class="${prefix}-picks" aria-label="${esc(CHANGELOG_COPY.highlights)}">${highlights.map((one: ChangelogHighlight): string => highlightItem(one, prefix)).join('')}</ul>`;
}

function summary(entry: ChangelogEntry, className: string): string {
  return entry.summary === null ? '' : `<p class="${className}">${esc(entry.summary)}</p>`;
}

function sectionHtml(section: ChangelogSection): string {
  const heading: string = section.heading === null ? '' : `<h3 class="update-heading">${esc(section.heading)}</h3>`;
  return `<section class="update-section">${heading}${lineList(section.lines, 'update-lines')}</section>`;
}

function techHtml(entry: ChangelogEntry): string {
  if (entry.tech.length === 0) return '';
  return `<section class="update-section update-tech"><h3 class="update-heading">${esc(CHANGELOG_COPY.tech)}</h3>${lineList(entry.tech, 'update-lines')}</section>`;
}

function landingBody(entry: ChangelogEntry): string {
  const pictured: readonly ChangelogHighlight[] = entry.highlights.filter((one: ChangelogHighlight): boolean => one.image !== null);
  const picks: readonly ChangelogHighlight[] = pictured.length > 0 ? pictured : entry.highlights;
  if (picks.length > 0) return `${summary(entry, 'changelog-summary')}${highlightList(picks.slice(0, LANDING_PICKS), 'changelog')}`;
  const lines: readonly string[] = entry.sections.flatMap((section: ChangelogSection): readonly string[] => section.lines);
  return `${summary(entry, 'changelog-summary')}${lineList(lines.slice(0, LATEST_PREVIEW_LINES), 'changelog-lines')}`;
}

export function latestHtml(entry: ChangelogEntry): string {
  const link: string = `${CHANGELOG_PATH}#${anchorOf(entry)}`;
  const label: string = entry.highlights.length > 0 ? CHANGELOG_COPY.read : CHANGELOG_COPY.more;
  return `<div class="changelog-latest" data-changelog>
<div class="changelog-head">
<p class="changelog-date">${versionTag(entry, 'changelog-version')}${stamp(entry)}</p>
<h3 class="changelog-name"><a href="${esc(link)}">${esc(entry.title)}</a></h3>
<a class="changelog-more" href="${esc(entry.highlights.length > 0 ? link : CHANGELOG_PATH)}">${esc(label)}</a>
</div>
<div class="changelog-body">${landingBody(entry)}</div>
</div>`;
}

export function fillLatest(html: string, entries: readonly ChangelogEntry[]): string {
  return html.replace(LATEST_MARK, (): string => latestHtml(latestEntry(entries)));
}

function updateHtml(entry: ChangelogEntry, index: number): string {
  const latest: string = index === 0 ? '<span class="update-latest">Latest</span>' : '';
  return `<li class="update" id="${esc(anchorOf(entry))}">
<p class="update-date">${versionTag(entry, 'update-version')}${stamp(entry)}${latest}</p>
<div class="update-body">
<h2><a href="#${esc(anchorOf(entry))}">${esc(entry.title)}</a></h2>
${summary(entry, 'update-summary')}${highlightList(entry.highlights, 'update')}<div class="update-sections">${entry.sections.map(sectionHtml).join('')}${techHtml(entry)}</div>
</div>
</li>`;
}

export function pageBody(entries: readonly ChangelogEntry[]): string {
  return `<div class="site-header-mount" data-site-header></div>
<main class="page changelog-page">
<header class="intro">
<p class="kicker">${esc(CHANGELOG_COPY.kicker)}</p>
<h1>${esc(CHANGELOG_COPY.heading)}</h1>
<p class="lede">${esc(CHANGELOG_COPY.lede)}</p>
</header>
<ol class="updates">
${entries.map(updateHtml).join('\n')}
</ol>
</main>
<footer class="foot">
<p><a href="/">Home</a><span aria-hidden="true">·</span><a href="/heroes/">Heroes &amp; Tree</a><span aria-hidden="true">·</span><a href="/forums/">Forums</a><span aria-hidden="true">·</span><a href="/guide/">Player’s guide</a><span aria-hidden="true">·</span><a href="/story/">Story</a><span aria-hidden="true">·</span><a href="/support/">Support</a><span aria-hidden="true">·</span><a href="/privacy.html">Privacy</a><span aria-hidden="true">·</span><a href="/terms.html">Terms</a><span aria-hidden="true">·</span><a href="https://openwebarcade.com/games/the-lost-storm">Open Web Arcade</a><span aria-hidden="true">·</span><a href="https://mergestorm.ai">Built by Mergestorm</a></p>
</footer>`;
}

export function changelogCrumbs(): readonly Crumb[] {
  return [
    { name: SITE.name, path: '/' },
    { name: CHANGELOG_COPY.kicker, path: CHANGELOG_PATH },
  ];
}

export function pageHead(entries: readonly ChangelogEntry[]): readonly string[] {
  const latest: ChangelogEntry = latestEntry(entries);
  return [
    `<title>${esc(CHANGELOG_COPY.title)}</title>`,
    `<meta name="description" content="${esc(CHANGELOG_COPY.description)}" />`,
    `<link rel="canonical" href="${esc(SITE.origin + CHANGELOG_PATH)}" />`,
    ...shareTags({ path: CHANGELOG_PATH, title: CHANGELOG_COPY.title, description: CHANGELOG_COPY.description, kind: 'article' }),
    ldScript([breadcrumbList(changelogCrumbs()), { ...article({ path: CHANGELOG_PATH, headline: CHANGELOG_COPY.title, description: CHANGELOG_COPY.description }), dateModified: latest.date }]),
  ];
}

export function fillChangelogPage(html: string, entries: readonly ChangelogEntry[]): string {
  if (!html.includes(PAGE_MARK)) return html;
  return html.replace(TITLE, (): string => pageHead(entries).join('\n    ')).replace(PAGE_MARK, (): string => pageBody(entries));
}

export function fillChangelog(html: string, entries: readonly ChangelogEntry[]): string {
  return fillChangelogPage(fillLatest(html, entries), entries);
}
