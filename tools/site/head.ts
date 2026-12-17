import links from '../../data/links.json' with { type: 'json' };
import { esc } from '../guide/html.ts';
import type { Links, OutboundLink } from '../../src/launch/links.ts';
import { outboundLinks, readLinks } from '../../src/launch/links.ts';
import type { Answer } from './answers.ts';
import { answersFor, answersHtml, FAQ_MARK, faqPage } from './answers.ts';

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
  description: 'Play The Lost Storm, a free open-source 3D action RPG in your browser. Battle through three voiced acts, hunt legendary loot and build a hero. No download required.',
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
    { path: '/landing/tree-1200.webp', width: 1200, height: 675, caption: 'The 1,283-place Skill Tree: five weapon paths spiral outward with an allocated build glowing across the Gathering Storm.' },
    { path: '/landing/hideout-1200.webp', width: 1200, height: 675, caption: 'The Hideout at night: roaring campfire flames, warm lanterns, wet reflective stone, the solid waypoint, and the Wardens.' },
  ],
  trailer: {
    path: '/landing/fight.mp4',
    poster: '/landing/fight-poster.webp',
    width: 1280,
    height: 720,
    duration: 'PT5S',
    uploaded: '2026-12-16T21:15:00Z',
    name: 'The Lost Storm gameplay: combat in the Hall of Time',
    description: 'In the rain-slicked Hall of Time, the Mage unleashes Standing Storm and Storm Bolt through a pack of echoes as crits rise.',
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

export const HOME_LD_MARK: string = '<script type="application/ld+json" data-ld="home"></script>';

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

export function ldScript(nodes: readonly JsonObject[]): string {
  const text: string = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${text}</script>`;
}

export function fillHome(html: string, hasServer: boolean = false): string {
  const answers: readonly Answer[] = answersFor(hasServer);
  return html.replace(HOME_LD_MARK, ldScript([webSite(), brand(), videoGame(hasServer), sourceCode(), faqPage(answers, absolute('/'))])).replace(FAQ_MARK, answersHtml(answers));
}
