export const CAMPAIGN_SOURCES = ['stream', 'clip', 'discord', 'friend', 'portal', 'creator'] as const;

export const AI_SOURCES = ['chatgpt', 'perplexity', 'gemini', 'copilot', 'claude'] as const;

export const ACQUISITION_SOURCES = [...CAMPAIGN_SOURCES, ...AI_SOURCES] as const;

export type CampaignSource = (typeof CAMPAIGN_SOURCES)[number];

export type AiSource = (typeof AI_SOURCES)[number];

export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];

export const AI_HOSTS: Readonly<Record<AiSource, readonly string[]>> = {
  chatgpt: ['chatgpt.com', 'chat.openai.com'],
  perplexity: ['perplexity.ai'],
  gemini: ['gemini.google.com', 'bard.google.com'],
  copilot: ['copilot.microsoft.com', 'copilot.cloud.microsoft'],
  claude: ['claude.ai'],
};

function isAcquisitionSource(tag: string): tag is AcquisitionSource {
  return ACQUISITION_SOURCES.some((source: AcquisitionSource): boolean => source === tag);
}

function underHost(host: string, root: string): boolean {
  return host === root || host.endsWith(`.${root}`);
}

function hostSource(host: string): AiSource | null {
  const bare: string = host.toLowerCase().replace(/\.$/, '');
  if (bare === '') return null;
  return AI_SOURCES.find((source: AiSource): boolean => AI_HOSTS[source].some((root: string): boolean => underHost(bare, root))) ?? null;
}

function tagSource(tag: string): AcquisitionSource | null {
  if (isAcquisitionSource(tag)) return tag;
  const host: string = tag.replace(/^https?:\/\//, '').split(/[/?#]/)[0] ?? '';
  return hostSource(host);
}

function referrerSource(referrer: string): AiSource | null {
  if (!URL.canParse(referrer)) return null;
  const url: URL = new URL(referrer);
  return url.protocol === 'https:' || url.protocol === 'http:' ? hostSource(url.hostname) : null;
}

export function acquisitionSource(search: string, referrer: string = ''): AcquisitionSource | null {
  const tag: string = new URLSearchParams(search).get('utm_source')?.trim().toLowerCase() ?? '';
  return (tag === '' ? null : tagSource(tag)) ?? referrerSource(referrer);
}
