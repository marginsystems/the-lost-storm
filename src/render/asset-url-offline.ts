const embeddedUrls: Map<string, string> = new Map<string, string>();

export function assetUrl(path: string): string {
  const key: string = path.replace(/^\.?\/+/, '');
  const cached: string | undefined = embeddedUrls.get(key);
  if (cached !== undefined) return cached;
  const source: HTMLElement | null = document.getElementById(`offline-asset:${key}`);
  if (!(source instanceof HTMLScriptElement)) throw new Error(`The offline build is missing ${key}`);
  const bytes: Uint8Array<ArrayBuffer> = Uint8Array.from(atob(source.text), (value: string): number => value.charCodeAt(0));
  const url: string = URL.createObjectURL(new Blob([bytes], { type: source.dataset['mediaType'] ?? '' }));
  embeddedUrls.set(key, url);
  source.remove();
  return url;
}
