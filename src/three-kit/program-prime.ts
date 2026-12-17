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

export function primeNextProgram(owner: PrimeOwner): boolean {
  for (const program of owner.info.programs ?? []) {
    if (primed.has(program) || !ready(program)) continue;
    primed.add(program);
    program.getUniforms();
    return true;
  }
  return false;
}
