type Browser = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>;

export function appleTouchDevice(browser: Browser | null = typeof navigator === 'undefined' ? null : navigator): boolean {
  if (browser === null) return false;
  return /iPhone|iPad|iPod/.test(browser.userAgent) || (browser.maxTouchPoints > 1 && /Macintosh/.test(browser.userAgent));
}
