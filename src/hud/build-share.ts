import type { ChartPath, Content, SkillDef, SkillTreeNodeDef, SpecialtyDef } from '../../sim/content/types.ts';
import { isFields } from '../../sim/content/read.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { INVITE_LINK, sanitizeInviteName } from '../party/invite-link.ts';
import { t } from '../../sim/text/translate.ts';

export const BUILD_SHARE = {
  param: 'build',
  prefix: 'v2.',
  legacyPrefix: 'v1.',
  storageKey: 'the-lost-storm.shared-build.v1',
  maxNodes: 256,
  maxSkills: 8,
  maxNameChars: 40,
  maxEncodedChars: 4096,
  hashWidths: [3, 4],
  maxTextBytes: 255,
  maxLevel: 999,
} as const;

export interface SharedBuild {
  readonly name: string | null;
  readonly hero: string;
  readonly level: number;
  readonly allocated: readonly string[];
  readonly bar: readonly (string | null)[];
}

export interface BuildSummary {
  readonly title: string;
  readonly pathName: string | null;
  readonly pathTint: string;
  readonly specialtyName: string | null;
  readonly skills: readonly string[];
  readonly notables: readonly string[];
  readonly points: number;
}

interface WireBuild {
  readonly h: string;
  readonly l: number;
  readonly n?: string;
  readonly a: readonly string[];
  readonly b: readonly (string | null)[];
}

interface ByteReader {
  readonly bytes: Uint8Array;
  offset: number;
}

const DEFAULT_TINT: string = '#8fd8ff';

const FNV = {
  offset: 0x811c9dc5,
  prime: 0x01000193,
} as const;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary: string = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  try {
    const padded: string = encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary: string = atob(padded);
    const bytes: Uint8Array = new Uint8Array(binary.length);
    for (let index: number = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function toBase64Url(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function fromBase64Url(encoded: string): string | null {
  const bytes: Uint8Array | null = base64UrlToBytes(encoded);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return sanitizeInviteName(raw);
}

function clampLevel(level: number): number {
  return Math.max(1, Math.min(BUILD_SHARE.maxLevel, Math.round(level)));
}

export function shareHash(id: string, width: number): number {
  let hash: number = FNV.offset;
  for (const byte of new TextEncoder().encode(id)) {
    hash ^= byte;
    hash = Math.imul(hash, FNV.prime) >>> 0;
  }
  return hash >>> (8 * (4 - width));
}

function hashIndex(ids: Iterable<string>, width: number): Map<number, string | null> {
  const index: Map<number, string | null> = new Map<number, string | null>();
  for (const id of ids) {
    const hash: number = shareHash(id, width);
    index.set(hash, index.has(hash) && index.get(hash) !== id ? null : id);
  }
  return index;
}

function collisionFree(ids: readonly string[], width: number): boolean {
  const index: Map<number, string | null> = hashIndex(ids, width);
  for (const id of index.values()) if (id === null) return false;
  return true;
}

export function shareHashWidth(content: Content): number | null {
  const nodes: readonly string[] = content.skillTree.map((node: SkillTreeNodeDef): string => node.id);
  const skills: readonly string[] = [...content.skills.keys()];
  return BUILD_SHARE.hashWidths.find((width: number): boolean => collisionFree(nodes, width) && collisionFree(skills, width)) ?? null;
}

function normalizedBuild(content: Content, build: SharedBuild): SharedBuild {
  const validNodes: ReadonlySet<string> = new Set<string>(content.skillTree.map((node: SkillTreeNodeDef): string => node.id));
  const seen: Set<string> = new Set<string>();
  const allocated: string[] = [];
  for (const id of build.allocated) {
    if (validNodes.has(id) && !seen.has(id) && allocated.length < BUILD_SHARE.maxNodes) {
      seen.add(id);
      allocated.push(id);
    }
  }
  allocated.sort();
  const bar: (string | null)[] = build.bar.slice(0, BUILD_SHARE.maxSkills).map((id: string | null): string | null => (id !== null && content.skills.has(id) ? id : null));
  return { name: cleanName(build.name), hero: build.hero, level: clampLevel(build.level), allocated, bar };
}

function encodeLegacy(build: SharedBuild): string {
  const wire: WireBuild = build.name === null
    ? { h: build.hero, l: build.level, a: build.allocated, b: build.bar }
    : { h: build.hero, l: build.level, n: build.name, a: build.allocated, b: build.bar };
  return `${BUILD_SHARE.legacyPrefix}${toBase64Url(JSON.stringify(wire))}`;
}

function pushHash(out: number[], hash: number, width: number): void {
  for (let shift: number = 8 * (width - 1); shift >= 0; shift -= 8) out.push((hash >>> shift) & 0xff);
}

function encodeCompact(build: SharedBuild, width: number): string | null {
  const hero: Uint8Array = new TextEncoder().encode(build.hero);
  const name: Uint8Array = new TextEncoder().encode(build.name ?? '');
  if (hero.length === 0 || hero.length > BUILD_SHARE.maxTextBytes || name.length > BUILD_SHARE.maxTextBytes) return null;
  const out: number[] = [width, (build.level >>> 8) & 0xff, build.level & 0xff, hero.length, ...hero, name.length, ...name, build.bar.length];
  let mask: number = 0;
  build.bar.forEach((id: string | null, slot: number): void => {
    if (id !== null) mask |= 1 << slot;
  });
  out.push(mask);
  for (const id of build.bar) if (id !== null) pushHash(out, shareHash(id, width), width);
  const nodeHashes: number[] = build.allocated.map((id: string): number => shareHash(id, width)).toSorted((left: number, right: number): number => left - right);
  for (const hash of nodeHashes) pushHash(out, hash, width);
  return `${BUILD_SHARE.prefix}${bytesToBase64Url(Uint8Array.from(out))}`;
}

export function encodeBuild(content: Content, build: SharedBuild): string {
  const normalized: SharedBuild = normalizedBuild(content, build);
  const width: number | null = shareHashWidth(content);
  const compact: string | null = width === null ? null : encodeCompact(normalized, width);
  return compact ?? encodeLegacy(normalized);
}

function readByte(reader: ByteReader): number | null {
  const value: number | undefined = reader.bytes[reader.offset];
  if (value === undefined) return null;
  reader.offset += 1;
  return value;
}

function readHash(reader: ByteReader, width: number): number | null {
  let hash: number = 0;
  for (let index: number = 0; index < width; index += 1) {
    const byte: number | null = readByte(reader);
    if (byte === null) return null;
    hash = hash * 256 + byte;
  }
  return hash;
}

function readText(reader: ByteReader): string | null {
  const length: number | null = readByte(reader);
  if (length === null || reader.offset + length > reader.bytes.length) return null;
  const slice: Uint8Array = reader.bytes.subarray(reader.offset, reader.offset + length);
  reader.offset += length;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(slice);
  } catch {
    return null;
  }
}

function skillHashIndex(content: Content, width: number): Map<number, string | null> {
  const index: Map<number, string | null> = hashIndex(content.skills.keys(), width);
  for (const [old, now] of content.chart.retired.skills) {
    const hash: number = shareHash(old, width);
    if (!index.has(hash) && content.skills.has(now)) index.set(hash, now);
  }
  return index;
}

function decodeCompact(content: Content, encoded: string): SharedBuild | null {
  const bytes: Uint8Array | null = base64UrlToBytes(encoded);
  if (bytes === null) return null;
  const reader: ByteReader = { bytes, offset: 0 };
  const width: number | null = readByte(reader);
  if (width === null || !BUILD_SHARE.hashWidths.some((allowed: number): boolean => allowed === width)) return null;
  const levelHigh: number | null = readByte(reader);
  const levelLow: number | null = readByte(reader);
  if (levelHigh === null || levelLow === null) return null;
  const level: number = levelHigh * 256 + levelLow;
  const hero: string | null = readText(reader);
  const name: string | null = readText(reader);
  const barLength: number | null = readByte(reader);
  const mask: number | null = readByte(reader);
  if (level < 1 || hero === null || hero === '' || name === null || barLength === null || mask === null || barLength > BUILD_SHARE.maxSkills) return null;
  const skillIndex: Map<number, string | null> = skillHashIndex(content, width);
  const bar: (string | null)[] = [];
  for (let slot: number = 0; slot < barLength; slot += 1) {
    if ((mask & (1 << slot)) === 0) {
      bar.push(null);
      continue;
    }
    const hash: number | null = readHash(reader, width);
    if (hash === null) return null;
    bar.push(skillIndex.get(hash) ?? null);
  }
  if ((bytes.length - reader.offset) % width !== 0) return null;
  const nodeIndex: Map<number, string | null> = hashIndex(content.skillTree.map((node: SkillTreeNodeDef): string => node.id), width);
  const seen: Set<string> = new Set<string>();
  const allocated: string[] = [];
  while (reader.offset < bytes.length && allocated.length < BUILD_SHARE.maxNodes) {
    const hash: number | null = readHash(reader, width);
    if (hash === null) return null;
    const id: string | null = nodeIndex.get(hash) ?? null;
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    allocated.push(id);
  }
  return { name: cleanName(name), hero, level: clampLevel(level), allocated, bar };
}

function decodeLegacy(content: Content, encoded: string): SharedBuild | null {
  const decoded: string | null = fromBase64Url(encoded);
  if (decoded === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    return null;
  }
  if (!isFields(parsed)) return null;
  const hero: unknown = parsed['h'];
  const level: unknown = parsed['l'];
  const rawNodes: unknown = parsed['a'];
  const rawBar: unknown = parsed['b'];
  if (typeof hero !== 'string' || hero === '' || typeof level !== 'number' || !Number.isFinite(level) || level < 1 || !Array.isArray(rawNodes) || !Array.isArray(rawBar)) return null;
  const validNodes: ReadonlySet<string> = new Set<string>(content.skillTree.map((node: SkillTreeNodeDef): string => node.id));
  const seen: Set<string> = new Set<string>();
  const allocated: string[] = [];
  for (const entry of rawNodes.slice(0, BUILD_SHARE.maxNodes)) {
    if (typeof entry !== 'string' || !validNodes.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    allocated.push(entry);
  }
  const bar: (string | null)[] = rawBar.slice(0, BUILD_SHARE.maxSkills).map((entry: unknown): string | null => {
    if (typeof entry !== 'string') return null;
    const id: string = content.chart.retired.skills.get(entry) ?? entry;
    return content.skills.has(id) ? id : null;
  });
  return { name: cleanName(parsed['n']), hero, level: Math.min(BUILD_SHARE.maxLevel, Math.round(level)), allocated, bar };
}

export function decodeBuild(content: Content, raw: string | null): SharedBuild | null {
  if (raw === null || raw.length > BUILD_SHARE.maxEncodedChars) return null;
  if (raw.startsWith(BUILD_SHARE.prefix)) return decodeCompact(content, raw.slice(BUILD_SHARE.prefix.length));
  if (raw.startsWith(BUILD_SHARE.legacyPrefix)) return decodeLegacy(content, raw.slice(BUILD_SHARE.legacyPrefix.length));
  return null;
}

export function buildShareUrl(site: string | null, content: Content, build: SharedBuild): string | null {
  if (site === null) return null;
  const base: string = site.replace(/\/+$/, '');
  const url: URL = new URL(`${base}/play/`);
  url.searchParams.set(BUILD_SHARE.param, encodeBuild(content, build));
  url.searchParams.set(INVITE_LINK.sourceParam, INVITE_LINK.sourceValue);
  return url.toString();
}

export function captureSharedBuild(search: string, content: Content, store: KeyValueStore): SharedBuild | null {
  const params: URLSearchParams = new URLSearchParams(search);
  if (params.has(BUILD_SHARE.param)) {
    const fromUrl: string | null = params.get(BUILD_SHARE.param);
    const parsed: SharedBuild | null = decodeBuild(content, fromUrl);
    if (parsed !== null && fromUrl !== null) {
      store.write(BUILD_SHARE.storageKey, fromUrl);
      return parsed;
    }
    store.remove(BUILD_SHARE.storageKey);
    return null;
  }
  return decodeBuild(content, store.read(BUILD_SHARE.storageKey));
}

export function readStoredBuild(content: Content, store: KeyValueStore): SharedBuild | null {
  return decodeBuild(content, store.read(BUILD_SHARE.storageKey));
}

export function clearStoredBuild(store: KeyValueStore): void {
  store.remove(BUILD_SHARE.storageKey);
}

export function sharedBuildLine(content: Content, build: SharedBuild, touch: boolean): string | null {
  if (build.allocated.length === 0) return null;
  const title: string = summarizeBuild(content, build).title;
  return touch ? t('Shared build: {title}. Open Skills in game to follow it', { title }) : t('Shared build: {title}. Open the Skill Tree (T) in game to follow it', { title });
}

export function summarizeBuild(content: Content, build: SharedBuild): BuildSummary {
  const byId: ReadonlyMap<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>(content.skillTree.map((node: SkillTreeNodeDef): [string, SkillTreeNodeDef] => [node.id, node]));
  const pathCounts: Map<string, number> = new Map<string, number>();
  const specialtyCounts: Map<string, number> = new Map<string, number>();
  const notables: string[] = [];
  for (const id of build.allocated) {
    const node: SkillTreeNodeDef | undefined = byId.get(id);
    if (node === undefined) continue;
    if (node.path !== '') pathCounts.set(node.path, (pathCounts.get(node.path) ?? 0) + 1);
    if (node.specialty !== null) specialtyCounts.set(node.specialty, (specialtyCounts.get(node.specialty) ?? 0) + 1);
    if (node.kind === 'keystone' || node.kind === 'notable') notables.push(node.name);
  }
  let topPath: ChartPath | null = null;
  let topPathCount: number = 0;
  for (const [id, count] of pathCounts) {
    if (count > topPathCount) {
      topPath = content.chart.paths.find((path: ChartPath): boolean => path.id === id) ?? null;
      topPathCount = count;
    }
  }
  let topSpecialty: SpecialtyDef | null = null;
  let topSpecialtyCount: number = 0;
  for (const [id, count] of specialtyCounts) {
    if (count > topSpecialtyCount) {
      topSpecialty = content.chart.specialties.find((entry: SpecialtyDef): boolean => entry.id === id) ?? null;
      topSpecialtyCount = count;
    }
  }
  const skills: string[] = [];
  for (const id of build.bar) {
    if (id === null) continue;
    const skill: SkillDef | undefined = content.skills.get(id);
    if (skill !== undefined && !skills.includes(skill.name)) skills.push(skill.name);
  }
  const labelText: string = topSpecialty?.name ?? topPath?.name ?? t('Wanderer');
  const title: string = build.name === null ? t('Level {level} {build}', { level: build.level, build: labelText }) : t('{name} · Level {level} {build}', { name: build.name, level: build.level, build: labelText });
  return {
    title,
    pathName: topPath?.name ?? null,
    pathTint: topPath?.tint ?? DEFAULT_TINT,
    specialtyName: topSpecialty?.name ?? null,
    skills,
    notables: notables.slice(0, 6),
    points: build.allocated.length,
  };
}
