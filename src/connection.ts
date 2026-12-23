interface ReaderConnection {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

const SLOW: ReadonlySet<string> = new Set<string>(['slow-2g', '2g']);

function hasConnection(value: unknown): value is { readonly connection: ReaderConnection } {
  return typeof value === 'object' && value !== null && 'connection' in value && typeof value.connection === 'object' && value.connection !== null;
}

export function sparesData(reader: unknown): boolean {
  if (!hasConnection(reader)) return false;
  const { saveData, effectiveType }: ReaderConnection = reader.connection;
  return saveData === true || (effectiveType !== undefined && SLOW.has(effectiveType));
}
