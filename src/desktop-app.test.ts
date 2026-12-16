import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveUrl, inDesktopApp } from './desktop-app.ts';

void test('the desktop app is told apart from a browser by its own user agent token', (): void => {
  assert.ok(inDesktopApp('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/156.0.0.0 Safari/537.36 TheLostStormDesktop/0.2.0'));
  assert.ok(!inDesktopApp('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/156.0.0.0 Safari/537.36'));
});

void test('the approve link is the site link page with the code in its query', (): void => {
  assert.equal(approveUrl('https://theloststorm.com', 'K7QM-3XPD'), 'https://theloststorm.com/link/?code=K7QM-3XPD');
  assert.equal(approveUrl('http://localhost:5193', 'ABCD-EFGH'), 'http://localhost:5193/link/?code=ABCD-EFGH');
});
