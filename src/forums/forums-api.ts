import { isFields } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import { parseSupporterTier } from '../backend/api.ts';
import type { FetchFn, SupporterTier } from '../backend/api.ts';

export type ForumCategory = 'general' | 'builds' | 'feedback' | 'bugs';

export const FORUM_CATEGORY_INFO: readonly { readonly id: ForumCategory; readonly label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'builds', label: 'Builds & Guides' },
  { id: 'feedback', label: 'Feedback & Ideas' },
  { id: 'bugs', label: 'Bug Reports' },
];

export interface ForumThreadSummary {
  readonly id: string;
  readonly category: ForumCategory;
  readonly title: string;
  readonly authorName: string;
  readonly avatarSeed: string;
  readonly authorSupporterTier: SupporterTier | null;
  readonly createdAt: string;
  readonly bumpedAt: string;
  readonly replyCount: number;
  readonly pinned: boolean;
  readonly locked: boolean;
  readonly preview: string;
  readonly isAuthor: boolean;
}

export interface ForumPostItem {
  readonly id: string;
  readonly threadId: string;
  readonly authorName: string;
  readonly avatarSeed: string;
  readonly authorSupporterTier: SupporterTier | null;
  readonly body: string;
  readonly createdAt: string;
  readonly editedAt: string | null;
  readonly isOpening: boolean;
  readonly isAuthor: boolean;
}

export interface ForumThreadListResult {
  readonly kind: 'ok';
  readonly threads: readonly ForumThreadSummary[];
  readonly total: number;
  readonly hasMore: boolean;
}

export interface ForumThreadDetailResult {
  readonly kind: 'ok';
  readonly thread: ForumThreadSummary;
  readonly posts: readonly ForumPostItem[];
  readonly total: number;
  readonly hasMore: boolean;
}

export interface ForumErrorResult {
  readonly kind: 'error';
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

export interface ForumsApi {
  listThreads(options: { readonly category: ForumCategory | 'all'; readonly query: string; readonly limit: number; readonly offset: number; readonly token: string | null }): Promise<ForumThreadListResult | ForumErrorResult>;
  getThread(id: string, options: { readonly limit: number; readonly offset: number; readonly token: string | null }): Promise<ForumThreadDetailResult | ForumErrorResult>;
  createThread(input: { readonly category: ForumCategory; readonly title: string; readonly body: string; readonly token: string }): Promise<{ readonly kind: 'ok'; readonly thread: ForumThreadSummary; readonly post: ForumPostItem } | ForumErrorResult>;
  createReply(input: { readonly threadId: string; readonly body: string; readonly token: string }): Promise<{ readonly kind: 'ok'; readonly post: ForumPostItem } | ForumErrorResult>;
  editPost(input: { readonly postId: string; readonly body: string; readonly token: string }): Promise<{ readonly kind: 'ok'; readonly post: ForumPostItem } | ForumErrorResult>;
  deletePost(input: { readonly postId: string; readonly token: string }): Promise<{ readonly kind: 'ok'; readonly threadDeleted: boolean } | ForumErrorResult>;
}

const TIMEOUT_MS: number = 8000;
const BUILD_LINK_RE: RegExp = /(?:https?:\/\/[^\s)]+)?\/?(?:heroes|play)?\/?\?build=([A-Za-z0-9._-]+)/g;

function str(source: Fields, key: string): string | null {
  const val: unknown = source[key];
  return typeof val === 'string' ? val : null;
}

function int(source: Fields, key: string): number {
  const val: unknown = source[key];
  return typeof val === 'number' && Number.isSafeInteger(val) && val >= 0 ? val : 0;
}

function categoryOf(raw: string | null): ForumCategory {
  if (raw === 'general' || raw === 'builds' || raw === 'feedback' || raw === 'bugs') return raw;
  return 'general';
}

function readThread(raw: unknown): ForumThreadSummary | null {
  if (!isFields(raw)) return null;
  const id: string | null = str(raw, 'id');
  const title: string | null = str(raw, 'title');
  const authorName: string | null = str(raw, 'authorName');
  const avatarSeed: string | null = str(raw, 'avatarSeed');
  const createdAt: string | null = str(raw, 'createdAt');
  const bumpedAt: string | null = str(raw, 'bumpedAt');
  if (id === null || title === null || authorName === null || avatarSeed === null || createdAt === null || bumpedAt === null) return null;
  return {
    id,
    category: categoryOf(str(raw, 'category')),
    title,
    authorName,
    avatarSeed,
    authorSupporterTier: parseSupporterTier(raw['authorSupporterTier']),
    createdAt,
    bumpedAt,
    replyCount: int(raw, 'replyCount'),
    pinned: raw['pinned'] === true,
    locked: raw['locked'] === true,
    preview: str(raw, 'preview') ?? '',
    isAuthor: raw['isAuthor'] === true,
  };
}

function readPost(raw: unknown): ForumPostItem | null {
  if (!isFields(raw)) return null;
  const id: string | null = str(raw, 'id');
  const threadId: string | null = str(raw, 'threadId');
  const authorName: string | null = str(raw, 'authorName');
  const avatarSeed: string | null = str(raw, 'avatarSeed');
  const body: string | null = str(raw, 'body');
  const createdAt: string | null = str(raw, 'createdAt');
  if (id === null || threadId === null || authorName === null || avatarSeed === null || body === null || createdAt === null) return null;
  const editedRaw: unknown = raw['editedAt'];
  return {
    id,
    threadId,
    authorName,
    avatarSeed,
    authorSupporterTier: parseSupporterTier(raw['authorSupporterTier']),
    body,
    createdAt,
    editedAt: typeof editedRaw === 'string' ? editedRaw : null,
    isOpening: raw['isOpening'] === true,
    isAuthor: raw['isAuthor'] === true,
  };
}

function readError(status: number, body: unknown): ForumErrorResult {
  if (isFields(body) && isFields(body['error'])) {
    return {
      kind: 'error',
      status,
      code: str(body['error'], 'code') ?? 'request_failed',
      message: str(body['error'], 'message') ?? 'Request could not be completed.',
    };
  }
  return { kind: 'error', status, code: 'request_failed', message: status === 0 ? 'Could not reach the forum server.' : `Server answered ${status}.` };
}

async function callJson(fetchFn: FetchFn, url: string, init: RequestInit): Promise<{ readonly status: number; readonly body: unknown }> {
  try {
    const response: Response = await fetchFn(url, init);
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

function makeHeaders(token: string | null, withJson: boolean): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  if (token !== null) out['Authorization'] = `Bearer ${token}`;
  if (withJson) out['Content-Type'] = 'application/json';
  return out;
}

export function extractBuildCodes(text: string): readonly string[] {
  const seen: Set<string> = new Set<string>();
  const out: string[] = [];
  for (const match of text.matchAll(BUILD_LINK_RE)) {
    const raw: string | undefined = match[1];
    const code: string | undefined = raw === undefined ? undefined : raw.replace(/\.+$/, '');
    if (code !== undefined && (code.startsWith('v2.') || code.startsWith('v1.')) && code.length > 3 && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

export function formatRelativeTime(iso: string, nowMs: number = Date.now()): string {
  const at: number = Date.parse(iso);
  if (!Number.isFinite(at)) return iso;
  const diffSec: number = Math.max(0, Math.floor((nowMs - at) / 1000));
  if (diffSec < 60) return 'just now';
  const mins: number = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours: number = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days: number = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function createForumsApi(baseUrl: string, fetchFn: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init)): ForumsApi {
  return {
    async listThreads(options): Promise<ForumThreadListResult | ForumErrorResult> {
      const qs: URLSearchParams = new URLSearchParams();
      if (options.category !== 'all') qs.set('category', options.category);
      if (options.query.trim() !== '') qs.set('q', options.query.trim());
      qs.set('limit', String(options.limit));
      qs.set('offset', String(options.offset));
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/threads?${qs.toString()}`, {
        method: 'GET',
        headers: makeHeaders(options.token, false),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body) || !Array.isArray(res.body['threads'])) return readError(res.status, res.body);
      const threads: readonly ForumThreadSummary[] = res.body['threads']
        .map(readThread)
        .filter((item: ForumThreadSummary | null): item is ForumThreadSummary => item !== null);
      return { kind: 'ok', threads, total: int(res.body, 'total'), hasMore: res.body['hasMore'] === true };
    },

    async getThread(id, options): Promise<ForumThreadDetailResult | ForumErrorResult> {
      const qs: URLSearchParams = new URLSearchParams({ limit: String(options.limit), offset: String(options.offset) });
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/threads/${encodeURIComponent(id)}?${qs.toString()}`, {
        method: 'GET',
        headers: makeHeaders(options.token, false),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body) || !Array.isArray(res.body['posts'])) return readError(res.status, res.body);
      const thread: ForumThreadSummary | null = readThread(res.body['thread']);
      if (thread === null) return readError(res.status, res.body);
      const posts: readonly ForumPostItem[] = res.body['posts']
        .map(readPost)
        .filter((item: ForumPostItem | null): item is ForumPostItem => item !== null);
      return { kind: 'ok', thread, posts, total: int(res.body, 'total'), hasMore: res.body['hasMore'] === true };
    },

    async createThread(input): Promise<{ readonly kind: 'ok'; readonly thread: ForumThreadSummary; readonly post: ForumPostItem } | ForumErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/threads`, {
        method: 'POST',
        headers: makeHeaders(input.token, true),
        body: JSON.stringify({ category: input.category, title: input.title, body: input.body }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 201 || !isFields(res.body)) return readError(res.status, res.body);
      const thread: ForumThreadSummary | null = readThread(res.body['thread']);
      const post: ForumPostItem | null = readPost(res.body['post']);
      if (thread === null || post === null) return readError(res.status, res.body);
      return { kind: 'ok', thread, post };
    },

    async createReply(input): Promise<{ readonly kind: 'ok'; readonly post: ForumPostItem } | ForumErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/threads/${encodeURIComponent(input.threadId)}/posts`, {
        method: 'POST',
        headers: makeHeaders(input.token, true),
        body: JSON.stringify({ body: input.body }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 201 || !isFields(res.body)) return readError(res.status, res.body);
      const post: ForumPostItem | null = readPost(res.body['post']);
      return post === null ? readError(res.status, res.body) : { kind: 'ok', post };
    },

    async editPost(input): Promise<{ readonly kind: 'ok'; readonly post: ForumPostItem } | ForumErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/posts/${encodeURIComponent(input.postId)}`, {
        method: 'PATCH',
        headers: makeHeaders(input.token, true),
        body: JSON.stringify({ body: input.body }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return readError(res.status, res.body);
      const post: ForumPostItem | null = readPost(res.body['post']);
      return post === null ? readError(res.status, res.body) : { kind: 'ok', post };
    },

    async deletePost(input): Promise<{ readonly kind: 'ok'; readonly threadDeleted: boolean } | ForumErrorResult> {
      const res = await callJson(fetchFn, `${baseUrl}/v1/forums/posts/${encodeURIComponent(input.postId)}`, {
        method: 'DELETE',
        headers: makeHeaders(input.token, false),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status !== 200 || !isFields(res.body)) return readError(res.status, res.body);
      return { kind: 'ok', threadDeleted: res.body['threadDeleted'] === true };
    },
  };
}
