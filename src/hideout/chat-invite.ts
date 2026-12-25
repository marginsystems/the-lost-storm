import type { OutboundLink } from '../launch/links.ts';
import { parsedUrl } from '../parsed-url.ts';
import { key } from '../../sim/text/translate.ts';

export const CHAT_INVITE = {
  said: '!discord',
  link: 'discord',
  copiedMs: 1600,
  copy: key('Copy'),
  copied: key('Copied'),
  label: key('Join the Discord'),
  copyLabel: key('Copy the Discord invite'),
} as const;

export function isInviteCall(text: string): boolean {
  return text.trim().toLowerCase() === CHAT_INVITE.said;
}

export function inviteFor(text: string, links: readonly OutboundLink[]): OutboundLink | null {
  if (!isInviteCall(text)) return null;
  return links.find((link: OutboundLink): boolean => link.id === CHAT_INVITE.link) ?? null;
}

export function shownHref(href: string): string {
  const url: URL | null = parsedUrl(href);
  return url === null ? href : `${url.host}${url.pathname}${url.search}`.replace(/\/$/, '');
}
