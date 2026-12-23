export interface RatioQuery {
  addEventListener(kind: 'change', heard: () => void, options: { readonly once: true }): void;
}

export interface RatioParts {
  readonly ratio: () => number;
  readonly query: (media: string) => RatioQuery;
}

export function ratioQuery(ratio: number): string {
  return `(resolution: ${ratio}dppx)`;
}

export function watchRatio(parts: RatioParts, changed: () => void): void {
  const wait = (): void => parts.query(ratioQuery(parts.ratio())).addEventListener('change', (): void => {
    wait();
    changed();
  }, { once: true });
  wait();
}
