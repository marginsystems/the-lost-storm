export type TextParams = Readonly<Record<string, string | number>>;

export type UiText = ReadonlyMap<string, string>;

const PARAM: RegExp = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

let catalog: UiText = new Map<string, string>();

export function setUiText(next: UiText): void {
  catalog = next;
}

export function fill(template: string, params: TextParams): string {
  return template.replace(PARAM, (whole: string, key: string): string => {
    const value: string | number | undefined = params[key];
    return value === undefined ? whole : String(value);
  });
}

export function t(source: string, params: TextParams = {}): string {
  return fill(catalog.get(source) ?? source, params);
}
