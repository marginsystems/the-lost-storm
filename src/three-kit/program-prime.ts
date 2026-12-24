export interface PrimeProgram {
  getUniforms(): unknown;
}

export interface PrimeOwner {
  readonly info: { readonly programs: readonly PrimeProgram[] | null };
}

const primed: WeakSet<PrimeProgram> = new WeakSet<PrimeProgram>();

function ready(program: PrimeProgram): boolean {
  const check: unknown = Reflect.get(program, 'isReady');
  return typeof check === 'function' && Reflect.apply(check, program, []) === true;
}

export interface ProgramsLeft {
  readonly compiling: number;
  readonly unused: number;
}

export function programsLeft(owner: PrimeOwner): ProgramsLeft {
  let compiling: number = 0;
  let unused: number = 0;
  for (const program of owner.info.programs ?? []) {
    if (primed.has(program)) continue;
    unused += 1;
    if (!ready(program)) compiling += 1;
  }
  return { compiling, unused };
}

export function primeReadyPrograms(owner: PrimeOwner): boolean {
  let primedAny: boolean = false;
  while (primeNextProgram(owner)) primedAny = true;
  return primedAny;
}

export function primeNextProgram(owner: PrimeOwner): boolean {
  for (const program of owner.info.programs ?? []) {
    if (primed.has(program) || !ready(program)) continue;
    primed.add(program);
    program.getUniforms();
    return true;
  }
  return false;
}
