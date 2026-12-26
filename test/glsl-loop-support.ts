interface Span {
  readonly from: number;
  readonly to: number;
}

interface Loop extends Span {
  readonly early: boolean;
}

interface ShaderFunction {
  readonly name: string;
  readonly body: string;
}

const SIZED_BY_SCREEN: RegExp = /\b(?:texture|texture2D|textureCube|texture2DProj|textureProj|textureOffset|textureProjOffset)\s*\(\s*([A-Za-z_]\w*)/g;
const DEFINITION: RegExp = /\b[A-Za-z_]\w*\s+([A-Za-z_]\w*)\s*\([^(){};]*\)\s*\{/g;
const LOOP_HEAD: RegExp = /\b(?:for|while)\s*\(/g;
const SWITCH_HEAD: RegExp = /\bswitch\s*\(/g;
const EXIT: RegExp = /\b(continue|break|return|discard)\b/g;
const NOT_CALLS: ReadonlySet<string> = new Set(['if', 'for', 'while', 'switch', 'return', 'else']);

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

type Branch = 'first' | 'last';

function oneBranch(source: string, branch: Branch): string {
  const kept: string[] = [];
  const open: { text: string[]; best: string[] | null }[] = [];
  const put = (text: string): void => {
    (open.at(-1)?.text ?? kept).push(text);
  };
  for (const line of source.split('\n')) {
    const word: string = /^\s*#\s*(\w+)/.exec(line)?.[1] ?? '';
    const at = open.at(-1);
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') open.push({ text: [], best: null });
    else if ((word === 'else' || word === 'elif') && at !== undefined) {
      if (at.best === null || branch === 'last') at.best = at.text;
      at.text = [];
    } else if (word === 'endif' && at !== undefined) {
      open.pop();
      put((at.best === null || branch === 'last' ? at.text : at.best).join('\n'));
    } else if (word === '') put(line);
  }
  return kept.join('\n');
}

function closing(source: string, open: number): number {
  const opens: string = source.charAt(open);
  const closes: string = opens === '(' ? ')' : '}';
  let depth: number = 0;
  for (let at: number = open; at < source.length; at += 1) {
    const char: string = source.charAt(at);
    if (char === opens) depth += 1;
    else if (char === closes) depth -= 1;
    if (depth === 0) return at;
  }
  return source.length;
}

function skipSpace(source: string, at: number): number {
  let next: number = at;
  while (next < source.length && /\s/.test(source.charAt(next))) next += 1;
  return next;
}

function statementEnd(source: string, start: number): number {
  const at: number = skipSpace(source, start);
  if (source.charAt(at) === '{') return closing(source, at) + 1;
  const headed: RegExpExecArray | null = /^(?:for|while|if|switch)\s*\(/.exec(source.slice(at, at + 16));
  if (headed !== null) {
    const end: number = statementEnd(source, closing(source, at + headed[0].length - 1) + 1);
    const after: number = skipSpace(source, end);
    return /^else\b/.test(source.slice(after, after + 5)) ? statementEnd(source, after + 4) : end;
  }
  const stop: number = source.indexOf(';', at);
  return stop < 0 ? source.length : stop + 1;
}

function blocks(source: string, head: RegExp): readonly Span[] {
  return [...source.matchAll(head)].map((match: RegExpMatchArray): Span => {
    const from: number = skipSpace(source, closing(source, (match.index ?? 0) + match[0].length - 1) + 1);
    return { from, to: statementEnd(source, from) };
  });
}

function inside(spans: readonly Span[], at: number): readonly Span[] {
  return spans.filter((span: Span): boolean => span.from <= at && at < span.to);
}

function innermost(spans: readonly Span[], at: number): Span | null {
  return inside(spans, at).reduce<Span | null>((best: Span | null, span: Span): Span => (best === null || span.from > best.from ? span : best), null);
}

function depthAt(source: string, from: number, at: number): number {
  let depth: number = 0;
  for (let index: number = from; index < at; index += 1) {
    const char: string = source.charAt(index);
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
  }
  return depth;
}

function takenByAll(source: string, loop: Span, at: number): boolean {
  const before: string = source.slice(loop.from, at).trimEnd();
  return depthAt(source, loop.from, at) === 1 && /[;{}]$/.test(before);
}

function loopsOf(source: string): readonly Loop[] {
  const loops: readonly Span[] = blocks(source, LOOP_HEAD);
  const switches: readonly Span[] = blocks(source, SWITCH_HEAD);
  const early: Set<Span> = new Set<Span>();
  for (const match of source.matchAll(EXIT)) {
    const at: number = match.index;
    const nearest: Span | null = innermost(loops, at);
    if (nearest === null || takenByAll(source, nearest, at)) continue;
    const word: string = match[1] ?? '';
    if (word === 'return' || word === 'discard') for (const loop of inside(loops, at)) early.add(loop);
    else if (word === 'continue' || (innermost(switches, at)?.from ?? -1) < nearest.from) early.add(nearest);
  }
  return loops.map((loop: Span): Loop => ({ from: loop.from, to: loop.to, early: early.has(loop) }));
}

function functionsOf(source: string): readonly ShaderFunction[] {
  const found: ShaderFunction[] = [];
  let past: number = 0;
  for (const match of source.matchAll(DEFINITION)) {
    const name: string = match[1] ?? '';
    if (match.index < past || NOT_CALLS.has(name)) continue;
    const open: number = match.index + match[0].length - 1;
    past = closing(source, open);
    found.push({ name, body: source.slice(open, past + 1) });
  }
  return found;
}

function readsOfBranch(source: string): readonly string[] {
  const functions: readonly ShaderFunction[] = functionsOf(source);
  const names: ReadonlySet<string> = new Set(functions.map((entry: ShaderFunction): string => entry.name));
  const known: Map<string, ReadonlySet<string>> = new Map<string, ReadonlySet<string>>();
  const readsIn = (text: string): ReadonlySet<string> => {
    const reads: Set<string> = new Set([...text.matchAll(SIZED_BY_SCREEN)].map((match: RegExpMatchArray): string => match[1] ?? ''));
    for (const match of text.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) if (names.has(match[1] ?? '')) for (const read of readsOf(match[1] ?? '')) reads.add(read);
    return reads;
  };
  const readsOf = (name: string): ReadonlySet<string> => {
    const done: ReadonlySet<string> | undefined = known.get(name);
    if (done !== undefined) return done;
    known.set(name, new Set<string>());
    const reads: ReadonlySet<string> = readsIn(functions.filter((entry: ShaderFunction): boolean => entry.name === name).map((entry: ShaderFunction): string => entry.body).join('\n'));
    known.set(name, reads);
    return reads;
  };
  return functions.flatMap(({ name, body }: ShaderFunction): string[] => {
    const reads: Set<string> = new Set<string>();
    for (const loop of loopsOf(body)) if (loop.early) for (const read of readsIn(body.slice(loop.from, loop.to))) reads.add(read);
    return [...reads].map((read: string): string => `${read} is read at full size by Direct3D, from a loop in ${name} that can end early`);
  });
}

export function fullSizeReads(source: string): string[] {
  const plain: string = withoutComments(source);
  return [...new Set((['first', 'last'] as const).flatMap((branch: Branch): readonly string[] => readsOfBranch(oneBranch(plain, branch))))];
}
