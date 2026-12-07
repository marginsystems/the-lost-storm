import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acquisitionSource, ACQUISITION_SOURCES, AI_SOURCES } from './acquisition.ts';
import type { AcquisitionSource } from './acquisition.ts';

void test('the tags AI search engines append name their own source', (): void => {
  assert.equal(acquisitionSource('?utm_source=chatgpt.com'), 'chatgpt');
  assert.equal(acquisitionSource('?utm_source=ChatGPT.com&utm_medium=referral'), 'chatgpt');
  assert.equal(acquisitionSource('?utm_source=perplexity.ai'), 'perplexity');
  assert.equal(acquisitionSource('?utm_source=www.perplexity.ai'), 'perplexity');
  assert.equal(acquisitionSource('?utm_source=gemini.google.com'), 'gemini');
  assert.equal(acquisitionSource('?utm_source=copilot.microsoft.com'), 'copilot');
  assert.equal(acquisitionSource('?utm_source=https://claude.ai/'), 'claude');
});

void test('an AI search referrer counts when the link carries no known tag', (): void => {
  assert.equal(acquisitionSource('', 'https://chatgpt.com/'), 'chatgpt');
  assert.equal(acquisitionSource('', 'https://chat.openai.com/c/abc'), 'chatgpt');
  assert.equal(acquisitionSource('', 'https://www.perplexity.ai/search?q=browser+rpg'), 'perplexity');
  assert.equal(acquisitionSource('', 'https://gemini.google.com/app'), 'gemini');
  assert.equal(acquisitionSource('', 'https://copilot.microsoft.com/'), 'copilot');
  assert.equal(acquisitionSource('?utm_source=newsletter', 'https://claude.ai/chat/1'), 'claude');
});

void test('a known tag beats the referrer', (): void => {
  assert.equal(acquisitionSource('?utm_source=clip', 'https://chatgpt.com/'), 'clip');
  assert.equal(acquisitionSource('?utm_source=perplexity.ai', 'https://chatgpt.com/'), 'perplexity');
});

void test('other referrers and look-alike hosts are not AI search', (): void => {
  assert.equal(acquisitionSource('', 'https://www.google.com/'), null);
  assert.equal(acquisitionSource('', 'https://www.bing.com/search?q=lost+storm'), null);
  assert.equal(acquisitionSource('', 'https://theloststorm.com/'), null);
  assert.equal(acquisitionSource('', 'https://notchatgpt.com/'), null);
  assert.equal(acquisitionSource('', 'https://chatgpt.com.example.org/'), null);
  assert.equal(acquisitionSource('?utm_source=chatgpt.com.example.org'), null);
  assert.equal(acquisitionSource('', 'not a url'), null);
  assert.equal(acquisitionSource('', ''), null);
});

void test('every source survives the landing passing it on to the game as a tag', (): void => {
  for (const source of ACQUISITION_SOURCES) {
    const forwarded: URLSearchParams = new URLSearchParams();
    forwarded.set('utm_source', source);
    assert.equal(acquisitionSource(`?${forwarded.toString()}`, 'https://theloststorm.com/'), source);
  }
  const landed: AcquisitionSource | null = acquisitionSource('?utm_source=chatgpt.com');
  assert.ok(landed !== null);
  assert.equal(acquisitionSource(`?utm_source=${landed}`, 'https://theloststorm.com/'), 'chatgpt');
});

void test('every source fits the owner report column', (): void => {
  for (const source of [...ACQUISITION_SOURCES, ...AI_SOURCES]) assert.ok(source.length <= 11, source);
});
