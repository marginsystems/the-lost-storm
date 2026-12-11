import assert from 'node:assert/strict';
import test from 'node:test';
import { dropDynamicJsonAttributes } from './dev-json-imports.ts';

void test('a dynamic JSON import loses its attribute so the dev server can serve it as a module', (): void => {
  const source: string = `const de = async () => (await import("../../data/locales/de.json", { with: { type: "json" } })).default;`;
  assert.equal(dropDynamicJsonAttributes(source), `const de = async () => (await import("../../data/locales/de.json")).default;`);
  assert.equal(dropDynamicJsonAttributes(`import('./a.json', { with: { type: 'json' } })`), `import('./a.json')`);
});

void test('code with no dynamic JSON import is left alone', (): void => {
  assert.equal(dropDynamicJsonAttributes(`import raw from '../../data/life.json' with { type: 'json' };`), null);
  assert.equal(dropDynamicJsonAttributes(`await import('./module.ts')`), null);
});
