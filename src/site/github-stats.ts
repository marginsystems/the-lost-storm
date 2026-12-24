import { fetchSiteGitHubEndpoint } from '../backend/api.ts';
import type { FetchFn, SiteGitHubStatsPayload } from '../backend/api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';

export type SiteGitHubStats = SiteGitHubStatsPayload;

export const FALLBACK_GITHUB_STATS: SiteGitHubStats = {
  repo: 'marginsystems/the-lost-storm',
  url: 'https://github.com/marginsystems/the-lost-storm',
  stars: 18,
  forks: 11,
  openIssues: 23,
  license: 'MIT',
  live: false,
};

export async function fetchSiteGitHubStats(rawServerUrl: string | undefined, fetchFn: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init)): Promise<SiteGitHubStats> {
  const parsed: ServerUrl = readServerUrl(rawServerUrl);
  if (parsed.kind !== 'ok') return FALLBACK_GITHUB_STATS;
  const loaded: SiteGitHubStats | null = await fetchSiteGitHubEndpoint(parsed.url, FALLBACK_GITHUB_STATS, fetchFn, AbortSignal.timeout(4000));
  return loaded ?? FALLBACK_GITHUB_STATS;
}

export function mountGitHubStats(root: Document, rawServerUrl: string | undefined): void {
  const starNodes: readonly Element[] = [...root.querySelectorAll('[data-github-stars]')];
  const forkNodes: readonly Element[] = [...root.querySelectorAll('[data-github-forks]')];
  if (starNodes.length === 0 && forkNodes.length === 0) return;
  const apply = (stats: SiteGitHubStats): void => {
    for (const el of starNodes) el.textContent = stats.stars.toLocaleString('en-US');
    for (const el of forkNodes) el.textContent = stats.forks.toLocaleString('en-US');
  };
  apply(FALLBACK_GITHUB_STATS);
  void fetchSiteGitHubStats(rawServerUrl).then(apply);
}
