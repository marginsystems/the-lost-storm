import type { Plugin } from 'vite';

const DYNAMIC_JSON_IMPORT: RegExp = /import\((\s*["'][^"']+\.json["']\s*),\s*\{\s*with:\s*\{\s*type:\s*["']json["']\s*\}\s*\}\s*\)/g;

export function dropDynamicJsonAttributes(code: string): string | null {
  const next: string = code.replace(DYNAMIC_JSON_IMPORT, 'import($1)');
  return next === code ? null : next;
}

export function devJsonImports(): Plugin {
  return {
    name: 'lost-storm-dev-json-imports',
    apply: 'serve',
    transform(code: string): string | null {
      return dropDynamicJsonAttributes(code);
    },
  };
}
