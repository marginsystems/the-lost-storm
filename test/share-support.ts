export function shareOf<T>(items: Iterable<T>, part: number, parts: number): readonly T[] {
  return [...items].filter((_item: T, index: number): boolean => index % parts === part - 1);
}
