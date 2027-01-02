const WEBP = {
  header: 12,
  chunkHead: 8,
  lossless: 'VP8L',
} as const;

function word(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

export function isLosslessWebp(bytes: Uint8Array): boolean {
  if (word(bytes, 0) !== 'RIFF' || word(bytes, 8) !== 'WEBP') return false;
  const view: DataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at: number = WEBP.header;
  while (at + WEBP.chunkHead <= bytes.length) {
    if (word(bytes, at) === WEBP.lossless) return true;
    const size: number = view.getUint32(at + 4, true);
    at += WEBP.chunkHead + size + (size % 2);
  }
  return false;
}
