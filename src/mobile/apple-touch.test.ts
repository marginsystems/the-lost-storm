import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appleTouchDevice } from './apple-touch.ts';

void test('Apple phones and tablets, including iPad desktop mode, use recoverable image sources', (): void => {
  for (const userAgent of ['iPhone', 'iPad', 'iPod touch', 'Macintosh']) {
    assert.ok(appleTouchDevice({ userAgent: `Mozilla/5.0 (${userAgent}) AppleWebKit/605.1.15`, maxTouchPoints: 5 }));
  }
  assert.equal(appleTouchDevice({ userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15', maxTouchPoints: 0 }), false);
  assert.equal(appleTouchDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36', maxTouchPoints: 5 }), false);
});
