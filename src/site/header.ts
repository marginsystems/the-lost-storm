import { createPixelAvatarSvg } from './pixel-avatar.ts';
import { createSiteSignInModal } from './sign-in-modal.ts';
import type { SignInModalHandle } from './sign-in-modal.ts';
import { getSiteAuth } from './site-auth.ts';
import type { SiteAuthController, SiteAuthState } from './site-auth.ts';
import { createSupporterMark } from './supporter-badge.ts';

export interface SiteNavLink {
  readonly href: string;
  readonly label: string;
  readonly matchPrefix?: string;
}

export const SITE_NAV_LINKS: readonly SiteNavLink[] = [
  { href: '/play/', label: 'Play' },
  { href: '/guide/', label: 'Guide', matchPrefix: '/guide/' },
  { href: '/story/', label: 'Story', matchPrefix: '/story/' },
  { href: '/armory/', label: 'Armory', matchPrefix: '/armory/' },
  { href: '/auction/', label: 'Auction', matchPrefix: '/auction/' },
  { href: '/heroes/', label: 'Heroes', matchPrefix: '/heroes/' },
  { href: '/forums/', label: 'Forums', matchPrefix: '/forums/' },
  { href: '/changelog/', label: 'Updates', matchPrefix: '/changelog/' },
  { href: '/support/', label: 'Support', matchPrefix: '/support/' },
];

export interface MountedSiteHeader {
  readonly auth: SiteAuthController;
  openSignIn(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg' as const;

function createBrandMark(): SVGSVGElement {
  const svg: SVGSVGElement = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'site-nav-mark');
  const defs: SVGDefsElement = document.createElementNS(SVG_NS, 'defs');
  const radial: SVGRadialGradientElement = document.createElementNS(SVG_NS, 'radialGradient');
  radial.setAttribute('id', 'tls-mark-bg');
  radial.setAttribute('cx', '50%');
  radial.setAttribute('cy', '38%');
  radial.setAttribute('r', '60%');
  const stop1: SVGStopElement = document.createElementNS(SVG_NS, 'stop');
  stop1.setAttribute('offset', '0');
  stop1.setAttribute('stop-color', '#3c2414');
  const stop2: SVGStopElement = document.createElementNS(SVG_NS, 'stop');
  stop2.setAttribute('offset', '1');
  stop2.setAttribute('stop-color', '#120d0a');
  radial.append(stop1, stop2);
  const linear: SVGLinearGradientElement = document.createElementNS(SVG_NS, 'linearGradient');
  linear.setAttribute('id', 'tls-mark-bolt');
  linear.setAttribute('x1', '0');
  linear.setAttribute('y1', '0');
  linear.setAttribute('x2', '0');
  linear.setAttribute('y2', '1');
  const b1: SVGStopElement = document.createElementNS(SVG_NS, 'stop');
  b1.setAttribute('offset', '0');
  b1.setAttribute('stop-color', '#fff6e5');
  const b2: SVGStopElement = document.createElementNS(SVG_NS, 'stop');
  b2.setAttribute('offset', '0.52');
  b2.setAttribute('stop-color', '#ffb85c');
  const b3: SVGStopElement = document.createElementNS(SVG_NS, 'stop');
  b3.setAttribute('offset', '1');
  b3.setAttribute('stop-color', '#f59e3d');
  linear.append(b1, b2, b3);
  defs.append(radial, linear);
  const bg: SVGRectElement = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', '64');
  bg.setAttribute('height', '64');
  bg.setAttribute('rx', '8');
  bg.setAttribute('fill', 'url(#tls-mark-bg)');
  bg.setAttribute('stroke', 'rgba(245,158,61,0.34)');
  bg.setAttribute('stroke-width', '2');
  const bolt: SVGPathElement = document.createElementNS(SVG_NS, 'path');
  bolt.setAttribute('d', 'M39 6 17 35h12l-6 23 25-32H36l7-20z');
  bolt.setAttribute('fill', 'url(#tls-mark-bolt)');
  svg.append(defs, bg, bolt);
  return svg;
}

export function isNavCurrent(link: SiteNavLink, pathname: string): boolean {
  if (pathname === link.href) return true;
  if (link.matchPrefix !== undefined && pathname.startsWith(link.matchPrefix)) return true;
  return false;
}

function menuLink(href: string, label: string, current: boolean, meta: string = ''): HTMLAnchorElement {
  const anchor: HTMLAnchorElement = document.createElement('a');
  anchor.className = current ? 'site-menu-item active' : 'site-menu-item';
  anchor.href = href;
  if (current) anchor.setAttribute('aria-current', 'page');
  const text: HTMLSpanElement = document.createElement('span');
  text.textContent = label;
  anchor.append(text);
  if (meta !== '') {
    const tag: HTMLSpanElement = document.createElement('span');
    tag.className = 'site-menu-meta';
    tag.textContent = meta;
    anchor.append(tag);
  }
  return anchor;
}

let mountedSingleton: MountedSiteHeader | null = null;

export function mountSiteHeader(target: Element, auth: SiteAuthController = getSiteAuth()): MountedSiteHeader {
  if (mountedSingleton !== null && target.getAttribute('data-mounted') === '1') return mountedSingleton;
  target.setAttribute('data-mounted', '1');

  const pathname: string = window.location.pathname;


  const header: HTMLElement = document.createElement('header');
  header.className = 'site-nav';
  header.setAttribute('aria-label', 'Site');

  const row: HTMLDivElement = document.createElement('div');
  row.className = 'site-nav-row';

  const brand: HTMLAnchorElement = document.createElement('a');
  brand.className = 'site-nav-brand';
  brand.href = '/';
  brand.setAttribute('aria-label', 'The Lost Storm home');
  const brandText: HTMLSpanElement = document.createElement('span');
  brandText.textContent = 'The Lost Storm';
  brand.append(createBrandMark(), brandText);

  const nav: HTMLElement = document.createElement('nav');
  nav.className = 'site-nav-links';
  nav.setAttribute('aria-label', 'Main');
  for (const link of SITE_NAV_LINKS) {
    const anchor: HTMLAnchorElement = document.createElement('a');
    anchor.className = 'site-nav-link';
    anchor.href = link.href;
    if (isNavCurrent(link, pathname)) anchor.setAttribute('aria-current', 'page');
    const span: HTMLSpanElement = document.createElement('span');
    span.className = 'site-nav-label';
    span.textContent = link.label;
    anchor.append(span);
    nav.append(anchor);
  }

  const right: HTMLDivElement = document.createElement('div');
  right.className = 'site-nav-right';

  const userWrap: HTMLDivElement = document.createElement('div');
  userWrap.className = 'site-user-wrap';

  const trigger: HTMLButtonElement = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'site-avatar-trigger';
  trigger.setAttribute('aria-label', 'Account menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-haspopup', 'dialog');

  const avatarSlot: HTMLSpanElement = document.createElement('span');
  avatarSlot.className = 'site-avatar-slot';
  trigger.append(avatarSlot);

  const scrim: HTMLButtonElement = document.createElement('button');
  scrim.type = 'button';
  scrim.className = 'site-menu-scrim';
  scrim.setAttribute('aria-label', 'Close menu');
  scrim.tabIndex = -1;

  const panel: HTMLDivElement = document.createElement('div');
  panel.className = 'site-menu-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Account and site menu');
  panel.inert = true;

  userWrap.append(trigger, panel);
  right.append(userWrap);
  row.append(brand, nav, right);
  header.append(row);
  target.replaceChildren(header, scrim);
  const modal: SignInModalHandle = createSiteSignInModal(auth, target);

  let open: boolean = false;
  let lastAvatarSeed: string = '';
  let hydrated: boolean = false;

  const setOpen = (next: boolean): void => {
    open = next;
    trigger.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('open', open);
    scrim.classList.toggle('open', open);
    panel.inert = !open;
  };

  trigger.addEventListener('click', (): void => setOpen(!open));
  scrim.addEventListener('click', (): void => setOpen(false));

  document.addEventListener('mousedown', (event: MouseEvent): void => {
    if (!open) return;
    const node: EventTarget | null = event.target;
    if (node instanceof Node && !userWrap.contains(node)) setOpen(false);
  });

  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (!open || event.key !== 'Escape') return;
    setOpen(false);
    trigger.focus();
  });

  const renderState = (state: SiteAuthState): void => {
    if (state.pixelSeed !== lastAvatarSeed) {
      const shouldMorph: boolean = hydrated && lastAvatarSeed !== '';
      lastAvatarSeed = state.pixelSeed;
      avatarSlot.replaceChildren(createPixelAvatarSvg(state.pixelSeed, 30));
      if (shouldMorph) {
        avatarSlot.classList.remove('morphing');
        void avatarSlot.offsetWidth;
        avatarSlot.classList.add('morphing');
      }
    }
    trigger.setAttribute('aria-label', state.signedIn ? `${state.displayName} account menu` : 'Navigation and guest menu');

    panel.replaceChildren();

    const head: HTMLDivElement = document.createElement('div');
    head.className = 'site-menu-head';
    const ident: HTMLDivElement = document.createElement('div');
    ident.className = 'site-menu-ident';
    const name: HTMLParagraphElement = document.createElement('p');
    name.className = 'site-menu-name';
    name.textContent = state.displayName;
    const sub: HTMLParagraphElement = document.createElement('p');
    sub.className = 'site-menu-sub';
    sub.textContent = state.signedIn
      ? `${state.characters.length > 0 ? `${state.characters.length} ${state.characters.length === 1 ? 'hero' : 'heroes'}` : 'Signed in'} · ${state.kind}`
      : 'Not signed in';
    const nameLine: HTMLDivElement = document.createElement('div');
    nameLine.className = 'site-menu-nameline';
    nameLine.append(name);
    if (state.supporterTier !== null) nameLine.append(createSupporterMark(state.supporterTier));
    ident.append(nameLine, sub);
    head.append(createPixelAvatarSvg(state.pixelSeed, 36), ident);
    panel.append(head);

    if (!state.signedIn && !state.probing && state.status !== 'offline') {
      const cta: HTMLButtonElement = document.createElement('button');
      cta.type = 'button';
      cta.className = 'site-menu-cta';
      cta.textContent = 'Sign in with Google or Email';
      cta.addEventListener('click', (): void => {
        setOpen(false);
        modal.open();
      });
      panel.append(cta);
    }

    const div1: HTMLDivElement = document.createElement('div');
    div1.className = 'site-menu-divider';
    panel.append(div1);

    const primaryGroup: HTMLElement = document.createElement('nav');
    primaryGroup.className = 'site-menu-group';
    primaryGroup.setAttribute('aria-label', 'Site navigation');
    for (const link of SITE_NAV_LINKS) {
      const meta: string =
        link.href === '/play/'
          ? 'Free'
          : link.href === '/heroes/' && state.characters.length > 0
            ? String(state.characters.length)
            : '';
      const label: string = link.href === '/heroes/' && state.signedIn ? 'My Heroes & Skill Tree' : link.label;
      primaryGroup.append(menuLink(link.href, label, isNavCurrent(link, pathname), meta));
    }
    panel.append(primaryGroup);

    if (state.signedIn) {
      const div2: HTMLDivElement = document.createElement('div');
      div2.className = 'site-menu-divider';
      const actionGroup: HTMLDivElement = document.createElement('div');
      actionGroup.className = 'site-menu-group';
      const signOutBtn: HTMLButtonElement = document.createElement('button');
      signOutBtn.type = 'button';
      signOutBtn.className = 'site-menu-item danger';
      signOutBtn.textContent = 'Sign out';
      const signOutNote: HTMLParagraphElement = document.createElement('p');
      signOutNote.className = 'site-menu-note';
      signOutNote.hidden = true;
      signOutBtn.addEventListener('click', (): void => {
        signOutBtn.disabled = true;
        void (async (): Promise<void> => {
          const outcome = await auth.signOut();
          signOutBtn.disabled = false;
          if (outcome === 'unsynced') {
            signOutNote.textContent = 'Open the game to finish syncing your save before signing out.';
            signOutNote.hidden = false;
            return;
          }
          setOpen(false);
        })();
      });
      actionGroup.append(signOutBtn, signOutNote);
      panel.append(div2, actionGroup);
    }

    const div3: HTMLDivElement = document.createElement('div');
    div3.className = 'site-menu-divider';
    const foot: HTMLDivElement = document.createElement('div');
    foot.className = 'site-menu-foot';
    const links: readonly { readonly href: string; readonly label: string }[] = [
      { href: 'https://github.com/marginsystems/the-lost-storm', label: 'GitHub' },
      { href: 'https://openwebarcade.com/games/the-lost-storm', label: 'Open Web Arcade' },
      { href: 'https://mergestorm.ai', label: 'Built by Mergestorm' },
    ];
    for (const item of links) {
      const a: HTMLAnchorElement = document.createElement('a');
      a.href = item.href;
      a.textContent = item.label;
      foot.append(a);
    }
    panel.append(div3, foot);
  };

  renderState(auth.snapshot());
  window.requestAnimationFrame((): void => {
    window.requestAnimationFrame((): void => {
      hydrated = true;
    });
  });
  auth.subscribe(renderState);
  void auth.refresh();

  mountedSingleton = {
    auth,
    openSignIn: (): void => modal.open(),
  };
  return mountedSingleton;
}
