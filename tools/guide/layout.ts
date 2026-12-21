import type { Question } from '../site/answers.ts';
import { esc } from './html.ts';

export interface NavEntry {
  readonly href: string;
  readonly label: string;
}

export interface PageBody {
  readonly kicker: string;
  readonly title: string;
  readonly lede: string;
  readonly description: string;
  readonly body: string;
  readonly hero?: string;
  readonly answers?: readonly Question[];
}

export interface PageFrame {
  readonly href: string;
  readonly kicker: string;
  readonly title: string;
  readonly lede: string;
  readonly body: string;
  readonly hero?: string;
  readonly nav: readonly NavEntry[];
  readonly next: NavEntry | null;
  readonly current: string;
}

function navLink(entry: NavEntry, current: string): string {
  const here: boolean = entry.href === current;
  return `<a href="${esc(entry.href)}"${here ? ' aria-current="page"' : ''}>${esc(entry.label)}</a>`;
}

export function frame(page: PageFrame): string {
  const next: string = page.next === null ? '' : `<nav class="next" aria-label="Next page"><a href="${esc(page.next.href)}"><span>Next</span>${esc(page.next.label)}</a></nav>`;
  const intro: string =
    page.hero ??
    `<header class="intro">
<p class="kicker">${esc(page.kicker)}</p>
<h1>${esc(page.title)}</h1>
<p class="lede">${page.lede}</p>
</header>`;
  return `<div class="site-header-mount" data-site-header></div>
<main class="page">
<nav class="pages" aria-label="Guide">${page.nav.map((entry: NavEntry): string => navLink(entry, page.current)).join('')}</nav>
${intro}
${page.body}
${next}
</main>
<footer class="foot">
<p>Open beta guide. Every number on these pages is read from the game itself when the site is built, so a change to the game changes the guide with it.</p>
<p><a href="/">Home</a><span aria-hidden="true">·</span><a href="/heroes/">Heroes &amp; Tree</a><span aria-hidden="true">·</span><a href="/forums/">Forums</a><span aria-hidden="true">·</span><a href="/guide/">Guide</a><span aria-hidden="true">·</span><a href="/story/">Story</a><span aria-hidden="true">·</span><a href="/changelog/">Updates</a><span aria-hidden="true">·</span><a href="/support/">Support</a><span aria-hidden="true">·</span><a href="/privacy.html">Privacy</a><span aria-hidden="true">·</span><a href="/terms.html">Terms</a><span aria-hidden="true">·</span><a href="https://openwebarcade.com/games/the-lost-storm">Open Web Arcade</a><span aria-hidden="true">·</span><a href="https://mergestorm.ai">Built by Mergestorm</a></p>
</footer>`;
}
