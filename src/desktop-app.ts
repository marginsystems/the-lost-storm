export const DESKTOP_APP: { readonly userAgentToken: string; readonly approvePath: string } = {
  userAgentToken: 'TheLostStormDesktop/',
  approvePath: '/link/',
};

export function inDesktopApp(userAgent: string): boolean {
  return userAgent.includes(DESKTOP_APP.userAgentToken);
}

export function approveUrl(origin: string, code: string): string {
  const url: URL = new URL(DESKTOP_APP.approvePath, origin);
  url.searchParams.set('code', code);
  return url.href;
}
