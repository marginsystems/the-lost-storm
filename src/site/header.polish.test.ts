import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SITE_HTML: readonly string[] = [
  'index.html',
  'heroes/index.html',
  'forums/index.html',
  'support/index.html',
  'changelog/index.html',
  'guide/index.html',
];

const SITE_CSS: readonly string[] = [
  'src/site/header.css',
  'src/site/auth-modal.css',
  'src/site/supporter-badge.css',
  'src/heroes/heroes.css',
  'src/heroes/tree.css',
  'src/forums/forums.css',
  'src/guide/guide.css',
  'src/guide/guide-parts.css',
  'src/changelog/changelog-page.css',
  'src/support/support.css',
  'src/landing/faq.css',
];

void test('site header stays transparent, borderless, fixed, and renders a bare circular user PFP on desktop and mobile', (): void => {
  const tokens: string = readFileSync('src/tokens.css', 'utf8');
  for (const token of ['--ease-ios:', '--spring-ios-smooth:', '--spring-ios-interactive:', '--spring-ios-sheet:', '--ui-heading:', '--ui-sans:']) {
    assert.ok(tokens.includes(token), `src/tokens.css missing ${token}`);
  }
  const css: string = readFileSync('src/site/header.css', 'utf8');
  const ts: string = readFileSync('src/site/header.ts', 'utf8');
  const navBlock: RegExpMatchArray | null = css.match(/\.site-nav\s*\{([\s\S]*?)\}/);
  if (navBlock === null) assert.fail('missing .site-nav rule in src/site/header.css');
  const body: string = navBlock[1] ?? '';
  assert.match(body, /position:\s*fixed;/);
  assert.match(body, /background:\s*transparent;/);
  assert.match(body, /border:\s*0;/);
  assert.ok(!body.includes('border-bottom:'), '.site-nav must stay borderless');
  const triggerBlock: RegExpMatchArray | null = css.match(/\.site-avatar-trigger\s*\{([\s\S]*?)\}/);
  if (triggerBlock === null) assert.fail('missing .site-avatar-trigger rule in src/site/header.css');
  const triggerBody: string = triggerBlock[1] ?? '';
  assert.match(triggerBody, /border-radius:\s*999px;/);
  assert.match(triggerBody, /border:\s*0;/);
  assert.match(triggerBody, /background:\s*transparent;/);
  assert.ok(!css.includes('.site-mobile-bars'), 'mobile header must not render hamburger bars');
  assert.ok(!ts.includes('site-mobile-bars'), 'header.ts must not inject mobile hamburger bars');
  assert.ok(!css.includes('.site-nav-signin') && !css.includes('.site-signin-slot'), 'header must not render a separate Sign in pill beside the PFP');
  assert.ok(!ts.includes('site-nav-signin') && !ts.includes('site-signin-slot'), 'header.ts must keep Sign in inside the PFP menu');
  const mobileBlock: RegExpMatchArray | null = css.match(/@media\s*\(max-width:\s*860px\)\s*\{([\s\S]*?)\n\}/);
  if (mobileBlock === null) assert.fail('missing mobile media query in src/site/header.css');
  assert.ok(!(mobileBlock[1] ?? '').includes('.site-avatar-trigger'), 'mobile header must keep the exact same circular PFP trigger without a pill box');
  assert.ok(css.includes('--spring-ios-smooth'), 'header must use iOS spring motion');
});

void test('every website HTML shell loads the self-hosted fonts, viewport-fit=cover, and reserves zero-CLS markup', (): void => {
  for (const path of SITE_HTML) {
    const html: string = readFileSync(path, 'utf8');
    assert.ok(html.includes('href="/src/site/fonts.css"'), `${path} missing the self-hosted fonts stylesheet`);
    assert.ok(!html.includes('fonts.googleapis.com') && !html.includes('fonts.gstatic.com'), `${path} still loads Google Fonts`);
    assert.ok(html.includes('viewport-fit=cover'), `${path} missing viewport-fit=cover`);
  }
  const heroes: string = readFileSync('heroes/index.html', 'utf8');
  assert.ok(heroes.includes('hero-roster-skel'), 'heroes/index.html missing roster skeleton');
  assert.ok(heroes.includes('hero-ladder-skel'), 'heroes/index.html missing ladder skeleton');
  const forums: string = readFileSync('forums/index.html', 'utf8');
  assert.ok(forums.includes('forum-thread-skel'), 'forums/index.html missing thread skeleton');
  assert.ok(forums.includes('All Boards'), 'forums/index.html missing static category tabs');
  const home: string = readFileSync('index.html', 'utf8');
  assert.ok(home.includes('id="hero-canvas"'), 'index.html missing interactive hero canvas');
  assert.ok(home.includes('data-reveal'), 'index.html missing scroll reveal markers');
  assert.ok(home.includes('hero-portrait'), 'index.html missing framed hero-portrait wrapper');
});

void test('website stylesheets keep crisp border-radius and wrap mobile footers cleanly', (): void => {
  const radiusRe: RegExp = /border-radius:\s*(\d+)px/g;
  for (const path of SITE_CSS) {
    const css: string = readFileSync(path, 'utf8');
    for (const match of css.matchAll(radiusRe)) {
      const px: number = Number(match[1]);
      assert.ok(px <= 8 || px === 999, `${path} uses oversized border-radius: ${px}px`);
    }
  }
  const socials: string = readFileSync('src/landing/socials.css', 'utf8');
  const navBlock: RegExpMatchArray | null = socials.match(/footer nav\s*\{([\s\S]*?)\}/);
  if (navBlock === null) assert.fail('missing footer nav rule in src/landing/socials.css');
  assert.match(navBlock[1] ?? '', /flex-wrap:\s*wrap;/);
  const landingCss: string = readFileSync('src/landing/landing.css', 'utf8');
  const sectionsCss: string = readFileSync('src/landing/sections.css', 'utf8');
  const canvasTs: string = readFileSync('src/landing/storm-canvas.ts', 'utf8');
  assert.ok(!landingCss.includes('radial-gradient('), 'src/landing/landing.css must not use muddy radial background fades');
  assert.ok(!sectionsCss.includes('radial-gradient('), 'src/landing/sections.css must not use muddy radial background fades');
  assert.ok(!canvasTs.includes('createRadialGradient'), 'src/landing/storm-canvas.ts must render crisp pixel motes without radial fog blobs');
});
