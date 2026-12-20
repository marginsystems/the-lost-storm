import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequestTimes } from './request-times.ts';

void test('requests retain their answer and report only aggregate timings by operation', async (): Promise<void> => {
  let now: number = 0;
  const meter = createRequestTimes((): number => now, (): string => 'first');
  meter.observeZone((): string => 'camp');
  const success = (): Promise<Response> => {
    now += 245;
    return Promise.resolve(new Response('{"secret":"private"}'));
  };
  const down = (): Promise<Response> => {
    now += 501;
    return Promise.reject(new Error('offline'));
  };
  const result = await meter.request('mint', success, 'private', { body: 'private' });
  assert.deepEqual(result?.body, { secret: 'private' });
  assert.equal(await meter.request('mint', down, 'private', {}), null);
  await meter.request('save', (): Promise<Response> => Promise.resolve(new Response('{}', { status: 409 })), '', {});
  assert.deepEqual(meter.drain(123), [
    { kind: 'network', at: 123, zone: 'camp', fields: { operation: 'mint', count: 2, failed: 1, mean_ms: 373, max_ms: 501 } },
    { kind: 'network', at: 123, zone: 'camp', fields: { operation: 'save', count: 1, failed: 1, mean_ms: 0, max_ms: 0 } },
  ]);
  assert.deepEqual(meter.drain(124), []);
});

const emptyResponse = (): Promise<Response> => Promise.resolve(new Response('{}'));

void test('a new play drops prior samples and late responses', async (): Promise<void> => {
  let play: string = 'first';
  const meter = createRequestTimes((): number => 0, (): string => play);
  await meter.request('load', emptyResponse, '', {});
  const pending = meter.request('tickets', emptyResponse, '', {});
  play = 'second';
  await pending;
  assert.deepEqual(meter.drain(123), []);
});

void test('a late request keeps its starting zone across travel and a pulse', async (): Promise<void> => {
  const meter = createRequestTimes((): number => 0, (): string => 'first');
  await meter.request('load', emptyResponse, '', {});
  let zone: string = 'camp';
  meter.observeZone((): string => zone);
  const pending = meter.request('save', emptyResponse, '', {});
  zone = 'hall';
  assert.equal(meter.drain(1)[0]?.zone, 'boot');
  await pending;
  await meter.request('save', emptyResponse, '', {});
  assert.deepEqual(meter.drain(2).map((event): string => event.zone), ['camp', 'hall']);
});
