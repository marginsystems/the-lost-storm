import links from '../../data/links.json' with { type: 'json' };
import skillTree from '../../data/skill-tree.json' with { type: 'json' };
import { esc } from '../guide/html.ts';
import type { Links, OutboundLink } from '../../src/launch/links.ts';
import { outboundLinks, readLinks } from '../../src/launch/links.ts';
import type { Answer } from './answers.ts';
import { answersFor, answersHtml, FAQ_MARK, faqPage, SUPPORT_ANSWERS, SUPPORT_FAQ_MARK, supportAnswersHtml } from './answers.ts';

export type Json = string | number | boolean | null | readonly Json[] | JsonObject;

export interface JsonObject {
  readonly [key: string]: Json;
}

export interface ShareImage {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export interface Organization {
  readonly name: string;
  readonly url: string;
}

export interface SitePicture {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly caption: string;
}

export interface SiteVideo {
  readonly path: string;
  readonly poster: string;
  readonly width: number;
  readonly height: number;
  readonly duration: string;
  readonly uploaded: string;
  readonly name: string;
  readonly description: string;
}

export interface SiteLogo {
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

export interface SiteFacts {
  readonly origin: string;
  readonly name: string;
  readonly alternateNames: readonly string[];
  readonly language: string;
  readonly description: string;
  readonly genres: readonly string[];
  readonly platform: string;
  readonly devices: readonly string[];
  readonly operatingSystem: string;
  readonly license: string;
  readonly category: string;
  readonly currency: string;
  readonly playPath: string;
  readonly image: ShareImage;
  readonly logo: SiteLogo;
  readonly manifestPath: string;
  readonly publisher: Organization;
  readonly screenshots: readonly SitePicture[];
  readonly trailer: SiteVideo;
}

export const SITE: SiteFacts = {
  origin: 'https://theloststorm.com',
  name: 'The Lost Storm',
  alternateNames: ['Lost Storm', 'theloststorm.com'],
  language: 'en',
  description: 'Play The Lost Storm, a free open-source 3D action RPG in your browser. Battle through four voiced acts, hunt legendary loot and build a hero. No download required.',
  genres: ['Action role-playing game', 'Hack and slash'],
  platform: 'Web browser',
  devices: ['Desktop computer', 'Mobile phone'],
  operatingSystem: 'Any',
  license: 'https://opensource.org/licenses/MIT',
  category: 'GameApplication',
  currency: 'USD',
  playPath: '/play/',
  image: { path: '/og.jpg', width: 1200, height: 630, alt: 'The hero stands with a sword in a shaft of pale light in the mist, beside the words The Lost Storm.' },
  logo: { path: '/icon-512.png', width: 512, height: 512 },
  manifestPath: '/site.webmanifest',
  publisher: { name: 'Mergestorm', url: 'https://mergestorm.ai' },
  screenshots: [
    { path: '/landing/tree-1200.webp', width: 1200, height: 675, caption: 'The 1,293-place Skill Tree: five weapon paths spiral outward with an allocated build glowing across the Gathering Storm.' },
    { path: '/landing/hideout-1200.webp', width: 1200, height: 675, caption: 'The Hideout at night: roaring campfire flames, warm lanterns, wet reflective stone, the solid waypoint, and the Wardens.' },
  ],
  trailer: {
    path: '/landing/fire.mp4',
    poster: '/landing/fire.webp',
    width: 1152,
    height: 648,
    duration: 'PT9S',
    uploaded: '2026-12-17T20:45:15Z',
    name: 'The Lost Storm gameplay in the Hourfall Caves',
    description: 'The developer introduces a fire build as a pack of enemies closes in underground.',
  },
};

export type ShareKind = 'website' | 'article';

export interface SharePage {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly kind: ShareKind;
}

export interface Crumb {
  readonly name: string;
  readonly path: string;
}

export interface ArticlePage {
  readonly path: string;
  readonly headline: string;
  readonly description: string;
}

export interface WebPageSpec {
  readonly path: string;
  readonly name: string;
  readonly description: string;
}

export interface SitePageMeta {
  readonly path: string;
  readonly crumb: string;
  readonly title: string;
  readonly description: string;
}

export const SITE_PAGES: {
  readonly play: SitePageMeta;
  readonly story: SitePageMeta;
  readonly support: SitePageMeta;
  readonly forums: SitePageMeta;
  readonly heroes: SitePageMeta;
} = {
  play: {
    path: '/play/',
    crumb: 'Play',
    title: 'Play The Lost Storm · Free in your browser',
    description: 'Play The Lost Storm, a free hack-and-slash action RPG, right in your browser. Pick a hero, wake in a white mist and fight under a night storm. No download.',
  },
  story: {
    path: '/story/',
    crumb: 'The Story',
    title: 'The Story · The Lost Storm',
    description: 'The story of The Lost Storm: a life made of moments, the gap between them, the Timekeepers who count them, and the storm you carry. Spoilers stay folded.',
  },
  support: {
    path: '/support/',
    crumb: 'Support',
    title: 'Support & Supporter Packs · The Lost Storm',
    description: 'Free to play, no pay-to-win. One-time Supporter Packs add a crest, an emote, a storm portal and an aura, and keep the servers running.',
  },
  forums: {
    path: '/forums/',
    crumb: 'Forums',
    title: 'Community Forums · The Lost Storm',
    description: 'Discuss The Lost Storm with other players: share Skill Tree builds, trade stories from the Hideout, leave feedback, and report bugs.',
  },
  heroes: {
    path: '/heroes/',
    crumb: 'Heroes & Skill Tree',
    title: 'Heroes & Skill Tree · The Lost Storm',
    description: "Inspect your characters, equipped gear, lifetime stats, and plan builds across The Lost Storm's 1,293-place interactive Skill Tree right in your browser.",
  },
};

export const HOME_LD_MARK: string = '<script type="application/ld+json" data-ld="home"></script>';
export const PLAY_LD_MARK: string = '<script type="application/ld+json" data-ld="play" data-outside></script>';
export const STORY_LD_MARK: string = '<script type="application/ld+json" data-ld="story"></script>';
export const SUPPORT_LD_MARK: string = '<script type="application/ld+json" data-ld="support"></script>';
export const FORUMS_LD_MARK: string = '<script type="application/ld+json" data-ld="forums"></script>';
export const HEROES_LD_MARK: string = '<script type="application/ld+json" data-ld="heroes"></script>';

export function absolute(path: string): string {
  return `${SITE.origin}${path}`;
}

function meta(attribute: 'name' | 'property', key: string, value: string): string {
  return `<meta ${attribute}="${key}" content="${esc(value)}" />`;
}

export function shareTags(page: SharePage): readonly string[] {
  const image: string = absolute(SITE.image.path);
  return [
    meta('property', 'og:type', page.kind),
    meta('property', 'og:site_name', SITE.name),
    meta('property', 'og:url', absolute(page.path)),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', String(SITE.image.width)),
    meta('property', 'og:image:height', String(SITE.image.height)),
    meta('property', 'og:image:alt', SITE.image.alt),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', image),
    meta('name', 'twitter:image:alt', SITE.image.alt),
  ];
}

const SITE_LINKS: Links = readLinks(links);
const SKILL_TREE_PLACES: string = skillTree.length.toLocaleString('en-US');

export function socialProfiles(): readonly string[] {
  return outboundLinks(SITE_LINKS).map((link: OutboundLink): string => link.href);
}

function organization(): JsonObject {
  return { '@type': 'Organization', name: SITE.publisher.name, url: SITE.publisher.url };
}

function siteRef(): JsonObject {
  return { '@type': 'WebSite', name: SITE.name, url: absolute('/') };
}

function gameRef(): JsonObject {
  return { '@type': 'VideoGame', name: SITE.name, url: absolute('/') };
}

function picture(entry: SitePicture): JsonObject {
  return { '@type': 'ImageObject', contentUrl: absolute(entry.path), url: absolute(entry.path), width: entry.width, height: entry.height, caption: entry.caption };
}

function video(entry: SiteVideo): JsonObject {
  return {
    '@type': 'VideoObject',
    name: entry.name,
    description: entry.description,
    thumbnailUrl: [absolute(entry.poster)],
    uploadDate: entry.uploaded,
    duration: entry.duration,
    contentUrl: absolute(entry.path),
    width: entry.width,
    height: entry.height,
    inLanguage: SITE.language,
  };
}

export function webSite(): JsonObject {
  return {
    ...siteRef(),
    '@id': absolute('/#website'),
    alternateName: [...SITE.alternateNames],
    description: SITE.description,
    inLanguage: SITE.language,
    publisher: organization(),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${absolute('/heroes/')}?name={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function sourceCode(): JsonObject {
  return {
    '@type': 'SoftwareSourceCode',
    '@id': absolute('/#source'),
    name: SITE.name,
    description: SITE.description,
    codeRepository: SITE_LINKS.github,
    license: SITE.license,
    programmingLanguage: ['TypeScript', 'GLSL'],
    runtimePlatform: SITE.platform,
    author: organization(),
  };
}

export function brand(): JsonObject {
  const logo: string = absolute(SITE.logo.path);
  return {
    '@type': 'Organization',
    '@id': absolute('/#brand'),
    name: SITE.name,
    alternateName: [...SITE.alternateNames],
    url: absolute('/'),
    logo: { '@type': 'ImageObject', url: logo, contentUrl: logo, width: SITE.logo.width, height: SITE.logo.height },
    image: absolute(SITE.image.path),
    sameAs: [...socialProfiles()],
    parentOrganization: organization(),
  };
}

export function playModes(hasServer: boolean): readonly string[] {
  return hasServer ? ['SinglePlayer', 'CoOp'] : ['SinglePlayer'];
}

export function videoGame(hasServer: boolean = false): JsonObject {
  return {
    ...gameRef(),
    '@id': absolute('/#game'),
    description: SITE.description,
    image: absolute(SITE.image.path),
    genre: [...SITE.genres],
    gamePlatform: SITE.platform,
    availableOnDevice: [...SITE.devices],
    playMode: [...playModes(hasServer)],
    operatingSystem: SITE.operatingSystem,
    license: SITE.license,
    applicationCategory: SITE.category,
    inLanguage: SITE.language,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: SITE.currency, url: absolute(SITE.playPath) },
    screenshot: SITE.screenshots.map(picture),
    trailer: video(SITE.trailer),
    sameAs: [...socialProfiles()],
    publisher: organization(),
  };
}

export function breadcrumbList(crumbs: readonly Crumb[]): JsonObject {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb: Crumb, index: number): JsonObject => ({ '@type': 'ListItem', position: index + 1, name: crumb.name, item: absolute(crumb.path) })),
  };
}

export function article(page: ArticlePage): JsonObject {
  const url: string = absolute(page.path);
  return {
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: page.headline,
    description: page.description,
    url,
    mainEntityOfPage: url,
    image: [absolute(SITE.image.path)],
    inLanguage: SITE.language,
    author: organization(),
    publisher: organization(),
    isPartOf: siteRef(),
    about: gameRef(),
  };
}

export function webPage(page: WebPageSpec): JsonObject {
  const url: string = absolute(page.path);
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    name: page.name,
    description: page.description,
    url,
    inLanguage: SITE.language,
    isPartOf: siteRef(),
    about: gameRef(),
    publisher: organization(),
  };
}

export function webApplication(hasServer: boolean = false): JsonObject {
  const url: string = absolute(SITE_PAGES.play.path);
  return {
    '@type': 'WebApplication',
    '@id': `${url}#app`,
    name: SITE.name,
    description: SITE_PAGES.play.description,
    url,
    applicationCategory: SITE.category,
    operatingSystem: SITE.operatingSystem,
    browserRequirements: 'Requires JavaScript and WebGL 2',
    availableOnDevice: [...SITE.devices],
    inLanguage: SITE.language,
    isAccessibleForFree: true,
    license: SITE.license,
    offers: { '@type': 'Offer', price: '0', priceCurrency: SITE.currency, url },
    publisher: organization(),
    about: { '@id': absolute('/#game') },
    featureList: hasServer ? `Four voiced acts, ${SKILL_TREE_PLACES}-place Skill Tree, live co-op, shared Hideout, cloud sync` : `Four voiced acts, ${SKILL_TREE_PLACES}-place Skill Tree, offline browser saves`,
  };
}

function pageCrumbs(page: SitePageMeta): JsonObject {
  return breadcrumbList([{ name: SITE.name, path: '/' }, { name: page.crumb, path: page.path }]);
}

export function ldScript(nodes: readonly JsonObject[]): string {
  const text: string = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${text}</script>`;
}

export function fillHome(html: string, hasServer: boolean = false): string {
  const answers: readonly Answer[] = answersFor(hasServer);
  return html
    .replace(HOME_LD_MARK, (): string => ldScript([webSite(), brand(), videoGame(hasServer), sourceCode(), faqPage(answers, absolute('/'))]))
    .replace(FAQ_MARK, (): string => answersHtml(answers));
}

export function fillSitePage(html: string, hasServer: boolean = false): string {
  let out: string = fillHome(html, hasServer);
  if (out.includes(PLAY_LD_MARK)) {
    out = out.replace(PLAY_LD_MARK, (): string => ldScript([pageCrumbs(SITE_PAGES.play), videoGame(hasServer), webApplication(hasServer)]));
  }
  if (out.includes(STORY_LD_MARK)) {
    out = out.replace(STORY_LD_MARK, (): string => ldScript([pageCrumbs(SITE_PAGES.story), article({ path: SITE_PAGES.story.path, headline: SITE_PAGES.story.title, description: SITE_PAGES.story.description })]));
  }
  if (out.includes(SUPPORT_LD_MARK)) {
    out = out.replace(SUPPORT_LD_MARK, (): string => ldScript([pageCrumbs(SITE_PAGES.support), webPage({ path: SITE_PAGES.support.path, name: SITE_PAGES.support.title, description: SITE_PAGES.support.description }), faqPage(SUPPORT_ANSWERS, absolute(SITE_PAGES.support.path))]));
  }
  if (out.includes(SUPPORT_FAQ_MARK)) {
    out = out.replace(SUPPORT_FAQ_MARK, (): string => supportAnswersHtml(SUPPORT_ANSWERS));
  }
  if (out.includes(FORUMS_LD_MARK)) {
    out = out.replace(FORUMS_LD_MARK, (): string => ldScript([pageCrumbs(SITE_PAGES.forums), webPage({ path: SITE_PAGES.forums.path, name: SITE_PAGES.forums.title, description: SITE_PAGES.forums.description })]));
  }
  if (out.includes(HEROES_LD_MARK)) {
    out = out.replace(HEROES_LD_MARK, (): string => ldScript([pageCrumbs(SITE_PAGES.heroes), webPage({ path: SITE_PAGES.heroes.path, name: SITE_PAGES.heroes.title, description: SITE_PAGES.heroes.description })]));
  }
  return out;
}
