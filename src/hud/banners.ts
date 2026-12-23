import { el, label } from './dom.ts';

const BANNERS = {
  holdMs: 2200,
  queuedHoldMs: 1300,
  zoneHoldMs: 2800,
  actHoldMs: 5200,
  removeMs: 900,
  gapMs: 160,
} as const;

export type BannerTone = 'surge' | 'level' | 'zone' | 'checkpoint' | 'quest' | 'act' | 'boss';

export const ZONE_BANNER_CLASS: string = 'zone-banner';

const PATIENT_TONES: ReadonlySet<BannerTone> = new Set<BannerTone>(['checkpoint', 'quest']);

export interface BannerStage {
  readonly shown: boolean;
  readonly calm: boolean;
}

export interface Banners {
  update(stage: BannerStage): void;
  show(title: string, subtitle: string | null, tone: BannerTone): void;
  busy(): boolean;
  naming(): boolean;
}

export interface BannerRequest {
  readonly title: string;
  readonly subtitle: string | null;
  readonly tone: BannerTone;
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

function sameBanner(a: BannerRequest, b: BannerRequest): boolean {
  return a.title === b.title && a.subtitle === b.subtitle && a.tone === b.tone;
}

export function admits(showing: BannerRequest | null, queue: readonly BannerRequest[], request: BannerRequest): boolean {
  if (showing !== null && sameBanner(showing, request)) return false;
  return !queue.some((waiting: BannerRequest): boolean => sameBanner(waiting, request));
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
  let showing: BannerRequest | null = null;
  let liveZones: number = 0;
  let stage: BannerStage = { shown: false, calm: false };

  const markZones = (tone: BannerTone, step: 1 | -1): void => {
    liveZones = zoneBannersAfter(liveZones, tone, step);
    quietExitLabels(labels, liveZones);
  };

  const next = (): void => {
    const at: number = nextBanner(queue, stage);
    const request: BannerRequest | undefined = at < 0 ? undefined : queue.splice(at, 1)[0];
    if (request === undefined) {
      busy = false;
      showing = null;
      return;
    }
    busy = true;
    showing = request;
    const banner: HTMLDivElement = el('div', `banner ${request.tone}`, layer);
    markZones(request.tone, 1);
    label('banner-title', request.title, banner);
    if (request.subtitle !== null) label('banner-sub', request.subtitle, banner);
    banner.classList.add('in');
    window.setTimeout((): void => {
      banner.classList.remove('in');
      banner.classList.add('out');
      showing = null;
      window.setTimeout((): void => {
        banner.remove();
        markZones(request.tone, -1);
      }, BANNERS.removeMs);
      window.setTimeout(next, BANNERS.gapMs);
    }, bannerHoldMs(request.tone, queue.length));
  };

  return {
    show(title: string, subtitle: string | null, tone: BannerTone): void {
      const request: BannerRequest = { title, subtitle, tone };
      if (!admits(showing, queue, request)) return;
      queue.push(request);
      if (!busy) next();
    },
    update(now: BannerStage): void {
      stage = now;
      if (!busy && queue.length > 0) next();
    },
    busy: (): boolean => busy,
    naming: (): boolean => showing?.tone === 'zone' || queue.some((request: BannerRequest): boolean => request.tone === 'zone'),
  };
}
