import { warnInConsole } from './backend/console-log.ts';
import type { Timers } from './backend/backend.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { AdMoment, PortalSdk } from './portal-sdk.ts';

export const Y8_SDK = {
  script: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js',
  ready: 'y8sdk.ready',
  appIdEnv: 'VITE_Y8_APP_ID',
  gameIdEnv: 'VITE_Y8_GAME_ID',
  autoLogin: false,
  preloadAdBreaks: 'on',
  sound: 'off',
  adBeginWaitMs: 2000,
  adLongestMs: 60_000,
} as const;

export interface Y8Ids {
  readonly appId: string;
  readonly gameId: string;
}

export interface Y8AppConfig {
  readonly appId: string;
  readonly autoLogin: boolean;
}

export interface Y8AdConfig {
  readonly gameId: string;
  readonly preloadAdBreaks: 'on' | 'auto';
  readonly sound: 'on' | 'off';
}

export interface Y8Placement {
  readonly type: 'start' | 'next';
  readonly name: string;
}

export interface Y8AdRequest extends Y8Placement {
  readonly beforeAd: () => void;
  readonly afterAd: () => void;
  readonly adBreakDone: () => void;
}

export const Y8_PLACEMENTS: Readonly<Record<AdMoment, Y8Placement | null>> = {
  start: { type: 'start', name: 'start-game' },
  respawn: { type: 'next', name: 'respawn' },
  travel: null,
};

export interface Y8Sdk {
  init(app: Y8AppConfig, ads: Y8AdConfig | null): void;
  showAd(request: Y8AdRequest, failed: () => void): void;
}

export interface Y8Page {
  globals(): unknown;
  addScript(src: string): void;
  onReady(type: string, listener: () => void): void;
  warn(message: string): void;
}

export type Y8Start = 'off' | 'loading';

export interface FocusWatch {
  blurred(): boolean;
}

function fieldOf(source: unknown, key: string): unknown {
  if ((typeof source !== 'object' && typeof source !== 'function') || source === null) return undefined;
  const value: unknown = Reflect.get(source, key);
  return value;
}

function onRejection(result: unknown, rejected: () => void): void {
  const then: unknown = fieldOf(result, 'then');
  if (typeof then === 'function') Reflect.apply(then, result, [undefined, rejected]);
}

export function readY8Sdk(globals: unknown): Y8Sdk | null {
  const y8: unknown = fieldOf(globals, 'y8');
  const make: unknown = fieldOf(y8, 'sdk');
  if (typeof make !== 'function') return null;
  const made: unknown = Reflect.apply(make, y8, []);
  const init: unknown = fieldOf(made, 'init');
  if (typeof init !== 'function') return null;
  return {
    init(app: Y8AppConfig, ads: Y8AdConfig | null): void {
      onRejection(Reflect.apply(init, made, ads === null ? [app] : [app, ads]), (): void => undefined);
    },
    showAd(request: Y8AdRequest, failed: () => void): void {
      const show: unknown = fieldOf(made, 'showAd');
      if (typeof show !== 'function') {
        failed();
        return;
      }
      onRejection(Reflect.apply(show, made, [request]), failed);
    },
  };
}

export function askReadyAgain(globals: unknown): void {
  const y8: unknown = fieldOf(globals, 'y8');
  const emit: unknown = fieldOf(y8, 'emitReadyEvent');
  if (typeof emit === 'function') Reflect.apply(emit, y8, []);
}

export function startY8(page: Y8Page, ids: Y8Ids, adsReady: (sdk: Y8Sdk) => void): Y8Start {
  const appId: string = ids.appId.trim();
  const gameId: string = ids.gameId.trim();
  if (appId === '') return 'off';
  let started: boolean = false;
  page.onReady(Y8_SDK.ready, (): void => {
    if (started) return;
    try {
      const sdk: Y8Sdk | null = readY8Sdk(page.globals());
      if (sdk === null) {
        page.warn('Y8 SDK: loaded without y8.sdk().init');
        return;
      }
      started = true;
      const ads: Y8AdConfig | null = gameId === '' ? null : { gameId, preloadAdBreaks: Y8_SDK.preloadAdBreaks, sound: Y8_SDK.sound };
      sdk.init({ appId, autoLogin: Y8_SDK.autoLogin }, ads);
      if (ads !== null) adsReady(sdk);
    } catch (error: unknown) {
      page.warn(`Y8 SDK: ${String(error)}`);
    }
  });
  page.addScript(Y8_SDK.script);
  try {
    askReadyAgain(page.globals());
  } catch (error: unknown) {
    page.warn(`Y8 SDK: ${String(error)}`);
  }
  return 'loading';
}

export function watchFocus(target: EventTarget, focused: boolean): FocusWatch {
  let blurred: boolean = !focused;
  target.addEventListener('blur', (): void => {
    blurred = true;
  });
  target.addEventListener('focus', (): void => {
    blurred = false;
  });
  return { blurred: (): boolean => blurred };
}

export interface Y8AdPage {
  readonly timers: Timers;
  refocus(): void;
}

export interface Y8Ads {
  showing(): boolean;
  serve(sdk: Y8Sdk): void;
  adBreak(moment: AdMoment): Promise<void>;
}

export function createY8Ads(page: Y8AdPage): Y8Ads {
  let sdk: Y8Sdk | null = null;
  let open: symbol | null = null;
  let running: Promise<void> | null = null;

  const show = (from: Y8Sdk, placement: Y8Placement): Promise<void> =>
    new Promise<void>((resolve: () => void): void => {
      const own: symbol = Symbol(placement.name);
      let cancelWait: () => void = page.timers.after(Y8_SDK.adBeginWaitMs, resolve);
      const done = (): void => {
        cancelWait();
        if (open === own) open = null;
        resolve();
      };
      const afterAd = (): void => {
        done();
        page.refocus();
      };
      const beforeAd = (): void => {
        cancelWait();
        open = own;
        cancelWait = page.timers.after(Y8_SDK.adLongestMs, done);
      };
      try {
        from.showAd({ ...placement, beforeAd, afterAd, adBreakDone: done }, done);
      } catch {
        done();
      }
    });

  return {
    showing: (): boolean => open !== null,
    serve(from: Y8Sdk): void {
      sdk = from;
    },
    adBreak(moment: AdMoment): Promise<void> {
      const placement: Y8Placement | null = Y8_PLACEMENTS[moment];
      if (sdk === null || placement === null) return Promise.resolve();
      if (running !== null) return running;
      const current: Promise<void> = show(sdk, placement).finally((): void => {
        running = null;
      });
      running = current;
      return current;
    },
  };
}

export function y8Portal(focus: FocusWatch, ads: Y8Ads): PortalSdk {
  return {
    paused: (): boolean => ads.showing() || focus.blurred(),
    ready: (): void => undefined,
    gameplay: (): void => undefined,
    adBreak: (moment: AdMoment): Promise<void> => ads.adBreak(moment),
  };
}

function browserPage(): Y8Page {
  return {
    globals: (): unknown => window,
    addScript(src: string): void {
      const script: HTMLScriptElement = document.createElement('script');
      script.src = src;
      script.async = true;
      document.head.append(script);
    },
    onReady(type: string, listener: () => void): void {
      window.addEventListener(type, listener);
    },
    warn: warnInConsole,
  };
}

export function startPortalSdk(): Promise<PortalSdk> {
  const ads: Y8Ads = createY8Ads({ timers: createBrowserTimers(), refocus: (): void => window.focus() });
  startY8(browserPage(), { appId: import.meta.env.VITE_Y8_APP_ID ?? '', gameId: import.meta.env.VITE_Y8_GAME_ID ?? '' }, (sdk: Y8Sdk): void => ads.serve(sdk));
  return Promise.resolve(y8Portal(watchFocus(window, document.hasFocus()), ads));
}
