import { el, label } from './dom.ts';
import { readEnough } from './notice-hold.ts';

const BANNERS = {
  holdMs: 2200,
  queuedHoldMs: 1300,
  zoneHoldMs: 2800,
  actHoldMs: 5200,
  removeMs: 900,
  gapMs: 160,
  passingMs: 5000,
} as const;

export type BannerTone = 'surge' | 'level' | 'zone' | 'checkpoint' | 'quest' | 'act' | 'boss';

export const ZONE_BANNER_CLASS: string = 'zone-banner';

const PATIENT_TONES: ReadonlySet<BannerTone> = new Set<BannerTone>(['checkpoint', 'quest']);

export interface BannerStage {
  readonly shown: boolean;
  readonly calm: boolean;
}

export interface Banners {
  update(stage: BannerStage, held: boolean): void;
  show(title: string, subtitle: string | null, tone: BannerTone): void;
  passing(title: string, subtitle: string | null, tone: BannerTone): void;
  busy(): boolean;
  naming(): boolean;
}

export interface BannerRequest {
  readonly title: string;
  readonly subtitle: string | null;
  readonly tone: BannerTone;
  readonly expires?: number;
}

interface LiveBanner {
  readonly request: BannerRequest;
  readonly element: HTMLElement;
  readonly since: number;
  readonly timer: number;
}

export function bannerHoldMs(tone: BannerTone, waiting: number): number {
  if (tone === 'act' || tone === 'boss') return BANNERS.actHoldMs;
  if (tone === 'zone') return BANNERS.zoneHoldMs;
  return waiting > 0 ? BANNERS.queuedHoldMs : BANNERS.holdMs;
}

export function nextBanner(queue: readonly BannerRequest[], stage: BannerStage): number {
  if (!stage.shown) return -1;
  return queue.findIndex((request: BannerRequest): boolean => stage.calm || !PATIENT_TONES.has(request.tone));
}

export function stillNews(request: BannerRequest, now: number): boolean {
  return request.expires === undefined || now < request.expires;
}

function sameBanner(a: BannerRequest, b: BannerRequest): boolean {
  return a.title === b.title && a.subtitle === b.subtitle && a.tone === b.tone;
}

export function admits(showing: BannerRequest | null, queue: readonly BannerRequest[], request: BannerRequest): boolean {
  if (showing !== null && sameBanner(showing, request)) return false;
  return !queue.some((waiting: BannerRequest): boolean => sameBanner(waiting, request));
}

export function outdated(waiting: BannerRequest, arriving: BannerRequest): boolean {
  return arriving.tone === 'zone' && waiting.tone === 'zone';
}

export function zoneBannersAfter(live: number, tone: BannerTone, step: 1 | -1): number {
  return tone === 'zone' ? Math.max(0, live + step) : live;
}

export interface LabelLayer {
  readonly classList: Pick<DOMTokenList, 'toggle'>;
}

export function quietExitLabels(labels: LabelLayer, liveZones: number): void {
  labels.classList.toggle(ZONE_BANNER_CLASS, liveZones > 0);
}

export function createBanners(root: HTMLElement, labels: HTMLElement): Banners {
  const layer: HTMLDivElement = el('div', 'hud-banners', root);
  const queue: BannerRequest[] = [];
  let busy: boolean = false;
  let live: LiveBanner | null = null;
  let liveZones: number = 0;
  let stage: BannerStage = { shown: false, calm: false };

  const markZones = (tone: BannerTone, step: 1 | -1): void => {
    liveZones = zoneBannersAfter(liveZones, tone, step);
    quietExitLabels(labels, liveZones);
  };

  const retire = (banner: LiveBanner): void => {
    window.clearTimeout(banner.timer);
    live = null;
    banner.element.classList.remove('in');
    banner.element.classList.add('out');
    window.setTimeout((): void => {
      banner.element.remove();
      markZones(banner.request.tone, -1);
    }, BANNERS.removeMs);
    window.setTimeout(next, BANNERS.gapMs);
  };

  const setAside = (banner: LiveBanner): void => {
    if (!readEnough(performance.now() - banner.since)) queue.unshift(banner.request);
    retire(banner);
  };

  const dropWhere = (gone: (waiting: BannerRequest) => boolean): void => {
    for (let at: number = queue.length - 1; at >= 0; at -= 1) {
      const waiting: BannerRequest | undefined = queue[at];
      if (waiting !== undefined && gone(waiting)) queue.splice(at, 1);
    }
  };

  const dropOld = (): void => dropWhere((waiting: BannerRequest): boolean => !stillNews(waiting, performance.now()));

  const next = (): void => {
    dropOld();
    const at: number = nextBanner(queue, stage);
    const request: BannerRequest | undefined = at < 0 ? undefined : queue.splice(at, 1)[0];
    if (request === undefined) {
      busy = false;
      return;
    }
    busy = true;
    const banner: HTMLDivElement = el('div', `banner ${request.tone}`, layer);
    markZones(request.tone, 1);
    label('banner-title', request.title, banner);
    if (request.subtitle !== null) label('banner-sub', request.subtitle, banner);
    banner.classList.add('in');
    const timer: number = window.setTimeout((): void => {
      if (live !== null) retire(live);
    }, bannerHoldMs(request.tone, queue.length));
    live = { request, element: banner, since: performance.now(), timer };
  };

  const ask = (request: BannerRequest): void => {
    dropOld();
    if (!admits(live?.request ?? null, queue, request)) return;
    dropWhere((waiting: BannerRequest): boolean => outdated(waiting, request));
    queue.push(request);
    if (!busy) next();
  };

  return {
    show: (title: string, subtitle: string | null, tone: BannerTone): void => ask({ title, subtitle, tone }),
    passing: (title: string, subtitle: string | null, tone: BannerTone): void => ask({ title, subtitle, tone, expires: performance.now() + BANNERS.passingMs }),
    update(now: BannerStage, held: boolean): void {
      stage = { shown: now.shown && !held, calm: now.calm };
      if (held && live !== null) setAside(live);
      if (!busy && queue.length > 0) next();
    },
    busy: (): boolean => busy,
    naming: (): boolean => live?.request.tone === 'zone' || queue.some((request: BannerRequest): boolean => request.tone === 'zone'),
  };
}
