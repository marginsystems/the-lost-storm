import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_GITHUB_STATS, fetchSiteGitHubStats } from './github-stats.ts';

void test('github stats reader accepts live payloads and falls back when server is offline or invalid', async (): Promise<void> => {
  const live = await fetchSiteGitHubStats('https://theloststorm.com', (): Promise<Response> =>
    Promise.resolve(
      new Response(JSON.stringify({ repo: 'marginsystems/the-lost-storm', url: 'https://github.com/marginsystems/the-lost-storm', stars: 44, forks: 19, openIssues: 5, license: 'MIT', live: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
  assert.equal(live.stars, 44);
  assert.equal(live.forks, 19);
  assert.equal(live.live, true);

  const offline = await fetchSiteGitHubStats(undefined);
  assert.deepEqual(offline, FALLBACK_GITHUB_STATS);

  const broken = await fetchSiteGitHubStats('https://theloststorm.com', (): Promise<Response> => Promise.reject(new Error('offline')));
  assert.deepEqual(broken, FALLBACK_GITHUB_STATS);

  const malformed = await fetchSiteGitHubStats('https://theloststorm.com', (): Promise<Response> => Promise.resolve(Response.json({ stars: -1, forks: 2 })));
  assert.deepEqual(malformed, FALLBACK_GITHUB_STATS);
});
