import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ImportGraph } from './affected.ts';
import { buildImportGraph, dependents, specifiersOf } from './affected.ts';

void test('an import or a re-export of types only leaves no trace when the code runs, so it is not an edge', (): void => {
  assert.deepEqual(specifiersOf("import type { World } from './types.ts';\nexport type { Actor } from './actor.ts';\nimport type {\n  Vec2,\n  Side,\n} from '../math.ts';\n"), []);
});

void test('an import that brings in a value stays an edge, also beside a type and after an exported type', (): void => {
  assert.deepEqual(specifiersOf("import { type World, step } from './step.ts';\nexport type Side = number;\nexport { wake } from './wake.ts';\nexport * from './all.ts';\nimport './effect.ts';\nimport { typeOf } from './kinds.ts';\n").toSorted(), ['./all.ts', './effect.ts', './kinds.ts', './step.ts', './wake.ts']);
});

void test('a change to a file of types reaches the tests that load it and not those that only name its types', (): void => {
  const graph: ImportGraph = buildImportGraph([
    { path: 'sim/types.ts', text: 'export interface World { readonly time: number }\nexport const LIMIT = 3;\n' },
    { path: 'sim/names.ts', text: "import type { World } from './types.ts';\nexport function timeOf(world: World): number { return world.time; }\n" },
    { path: 'sim/names.test.ts', text: "import { timeOf } from './names.ts';\n" },
    { path: 'sim/limit.ts', text: "import { LIMIT } from './types.ts';\nexport const LAST = LIMIT - 1;\n" },
    { path: 'sim/limit.test.ts', text: "import { LAST } from './limit.ts';\n" },
  ]);
  const reached: Set<string> = dependents(graph, 'sim/types.ts');
  assert.equal(reached.has('sim/limit.test.ts'), true);
  assert.equal(reached.has('sim/names.test.ts'), false);
});
