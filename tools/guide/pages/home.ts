import type { GuideData } from '../data.ts';
import { playerSkills } from '../data.ts';
import { esc, link, para, section } from '../html.ts';
import type { PageBody } from '../layout.ts';
import type { AnswerPage } from './answers.ts';
import { ANSWER_PAGES } from './answers.ts';
import { BUILD_NOTES } from './build-notes.ts';
import { buildCards } from './builds.ts';

export interface GuideTopic {
  readonly href: string;
  readonly name: string;
  readonly line: string;
}

export const GUIDE_TOPICS: readonly GuideTopic[] = [
  { href: '/guide/start/', name: 'Getting started', line: 'The keys, the first ten minutes, flasks, the Hideout, the trader and the auction house.' },
  { href: '/guide/combat/', name: 'How combat works', line: 'Damage, critical strikes, armour, resistances, stagger, experience, packs and the first boss.' },
  { href: '/guide/skills/', name: 'Skills', line: 'Every skill: what it does, what it costs, how you get it and what changes it.' },
  { href: '/guide/tree/', name: 'The Skill Tree', line: 'Points, the five paths, keystones, and what it costs to change your mind.' },
  { href: '/guide/items/', name: 'Items', line: 'Slots, rarities, every rolled line, every weapon and the legendaries.' },
  { href: '/guide/builds/', name: 'Builds', line: 'Five builds with routes and measured numbers, side by side.' },
];

function topicCard(topic: GuideTopic): string {
  return `<li><a href="${esc(topic.href)}"><span class="card-name">${esc(topic.name)}</span><span class="card-line">${esc(topic.line)}</span></a></li>`;
}

function guideShowcase(title: string, lede: string, nodeCount: number, skillCount: number): string {
  return `<header class="guide-showcase">
<div class="guide-showcase-copy">
<p class="kicker">The Lost Storm · Live Reference</p>
<h1>${esc(title)}</h1>
<p class="lede">${esc(lede)}</p>
<div class="guide-showcase-stats">
<div class="guide-stat"><strong>${nodeCount.toLocaleString('en-US')}</strong><span>Skill Tree Places</span></div>
<div class="guide-stat"><strong>${skillCount}</strong><span>Playable Skills</span></div>
<div class="guide-stat"><strong>5</strong><span>Measured Builds</span></div>
</div>
<div class="guide-showcase-actions">
<a class="guide-cta" href="/play/">Play free now</a>
<a class="guide-cta quiet" href="/heroes/">Explore Heroes &amp; Tree</a>
</div>
</div>
<div class="guide-showcase-stage" data-guide-hero-stage data-hero="man">
<div class="guide-showcase-glow" aria-hidden="true"></div>
<picture class="guide-stage-still" data-guide-still="man">
<source type="image/avif" srcset="/landing/hero-man.avif" />
<img src="/landing/hero-man.webp" width="840" height="1120" alt="Wayfarer standing in warm storm light" decoding="async" />
</picture>
<picture class="guide-stage-still" data-guide-still="woman">
<source type="image/avif" data-srcset="/landing/hero-woman.avif" />
<img data-src="/landing/hero-woman.webp" width="840" height="1120" alt="Mage standing in warm storm light" decoding="async" />
</picture>
<video class="guide-stage-video" data-guide-video="man" muted loop playsinline disablepictureinpicture preload="none" width="840" height="1120" aria-hidden="true">
<source data-src="/landing/hero-man.webm" type="video/webm; codecs=av01.0.05M.08" />
<source data-src="/landing/hero-man.mp4" type="video/mp4" />
</video>
<video class="guide-stage-video" data-guide-video="woman" muted loop playsinline disablepictureinpicture preload="none" width="840" height="1120" aria-hidden="true">
<source data-src="/landing/hero-woman.webm" type="video/webm; codecs=av01.0.05M.08" />
<source data-src="/landing/hero-woman.mp4" type="video/mp4" />
</video>
<div class="guide-stage-pick" role="group" aria-label="Preview hero">
<button type="button" class="guide-pick-btn" data-guide-pick="man" aria-pressed="true">Wayfarer</button>
<button type="button" class="guide-pick-btn" data-guide-pick="woman" aria-pressed="false">Mage</button>
</div>
</div>
</header>`;
}

export function homePage(data: GuideData): PageBody {
  const title: string = 'Player\'s guide';
  const lede: string = 'Everything the game does not stop to explain, and five ways to build a character, measured in the game itself.';
  const skillCount: number = playerSkills(data).length;
  return {
    kicker: 'The Lost Storm',
    title,
    lede,
    description: 'The player\'s guide to The Lost Storm: getting started, how combat works, every skill, the Skill Tree, items and five measured builds.',
    hero: guideShowcase(title, lede, data.content.skillTree.length, skillCount),
    body: [
      section('contents', 'In this guide', `<ul class="cards cards-wide">${GUIDE_TOPICS.map(topicCard).join('')}</ul>`),
      section('builds', 'Builds', [para(`Not sure where to put your points? Pick the build that sounds like you and follow its route. ${link('/guide/builds/', 'Compare all five')}.`), buildCards(data, BUILD_NOTES)].join('\n')),
      section('new-here', 'New to the game?', `<ul class="cards cards-wide">${ANSWER_PAGES.map((page: AnswerPage): string => topicCard({ href: page.href, name: page.label, line: page.line })).join('')}</ul>`),
      section('alpha', 'About this guide', para('The Lost Storm is in beta, and it changes often. This guide only describes what is in the game today. Every number, name, cost and route in it is read from the game when the site is built, so when the game changes, the guide changes with it.')),
    ].join('\n'),
  };
}
