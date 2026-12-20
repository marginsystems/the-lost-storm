import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { companyVoice } from './company-voice.ts';

void test('muting prevents a request and late audio is dropped after a second jump', async (): Promise<void> => {
  const world = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const fighter = must(world.minions[0], 'echo');
  const requests: string[] = [];
  let audible: boolean = false;
  let present: boolean = true;
  let played: number = 0;
  const call = companyVoice({
    language: 'en',
    server: 'https://game.example',
    audible: (): boolean => audible,
    fetch: (url: string): Promise<Response> => {
      requests.push(url);
      return Promise.resolve(new Response('clip', { headers: { 'content-type': 'audio/mpeg' } }));
    },
    speak: (): Promise<void> => {
      played += 1;
      return Promise.resolve();
    },
  });
  call('pip-return', fighter, (): boolean => present);
  assert.equal(requests.length, 0);
  audible = true;
  call('pip-return', fighter, (): boolean => present);
  present = false;
  await new Promise<void>((resolve): void => { setImmediate(resolve); });
  assert.equal(played, 0);
  present = true;
  call('ash-guard', fighter, (): boolean => present);
  await new Promise<void>((resolve): void => { setImmediate(resolve); });
  assert.equal(played, 1);
  assert.deepEqual(requests, ['https://game.example/v1/voice/echo/pip-return', 'https://game.example/v1/voice/echo/ash-guard']);
});

void test('localized Echo speech requests only a cue and a game language', (): void => {
  const world = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const urls: string[] = [];
  const call = companyVoice({
    language: 'ja',
    server: 'https://game.example',
    audible: (): boolean => true,
    fetch: (url: string): Promise<Response> => {
      urls.push(url);
      return Promise.resolve(new Response(null, { status: 404 }));
    },
    speak: (): Promise<void> => Promise.resolve(),
  });
  call('rook-secret', must(world.minions[0], 'echo'), (): boolean => true);
  assert.deepEqual(urls, ['https://game.example/v1/voice/echo/rook-secret?lang=ja']);
});
