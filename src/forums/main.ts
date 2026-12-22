import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { mountSiteHeader } from '../site/header.ts';
import type { MountedSiteHeader } from '../site/header.ts';
import { createPixelAvatarSvg } from '../site/pixel-avatar.ts';
import { createSupporterBadge, createSupporterMark } from '../site/supporter-badge.ts';
import type { SiteAuthState } from '../site/site-auth.ts';
import { createForumsApi, extractBuildCodes, FORUM_CATEGORY_INFO, formatRelativeTime } from './forums-api.ts';
import type { ForumCategory, ForumPostItem, ForumsApi, ForumThreadSummary } from './forums-api.ts';

const PAGE_SIZE: number = 20;

function byId<T extends HTMLElement>(id: string, kind: new () => T): T | null {
  const found: HTMLElement | null = document.getElementById(id);
  return found instanceof kind ? found : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string = '', text: string = ''): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  if (className !== '') node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function categoryLabel(category: ForumCategory): string {
  return FORUM_CATEGORY_INFO.find((entry): boolean => entry.id === category)?.label ?? 'General';
}

const headerMount: Element | null = document.querySelector('[data-site-header]');
const header: MountedSiteHeader | null = headerMount === null ? null : mountSiteHeader(headerMount);
const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
const api: ForumsApi | null = server.kind === 'ok' ? createForumsApi(server.url) : null;

const tabsEl: HTMLElement | null = byId('forum-tabs', HTMLElement);
const searchForm: HTMLFormElement | null = byId('forum-search-form', HTMLFormElement);
const searchInput: HTMLInputElement | null = byId('forum-search-input', HTMLInputElement);
const newThreadBtn: HTMLButtonElement | null = byId('forum-new-btn', HTMLButtonElement);
const statusEl: HTMLElement | null = byId('forum-status', HTMLElement);
const listView: HTMLElement | null = byId('forum-list-view', HTMLElement);
const threadListEl: HTMLElement | null = byId('forum-thread-list', HTMLElement);
const loadMoreBtn: HTMLButtonElement | null = byId('forum-load-more', HTMLButtonElement);
const detailView: HTMLElement | null = byId('forum-detail-view', HTMLElement);
const composerBackdrop: HTMLElement | null = byId('forum-composer-backdrop', HTMLElement);
const composerForm: HTMLFormElement | null = byId('forum-composer-form', HTMLFormElement);
const composerClose: HTMLButtonElement | null = byId('forum-composer-close', HTMLButtonElement);
const composerCat: HTMLSelectElement | null = byId('forum-composer-category', HTMLSelectElement);
const composerTitle: HTMLInputElement | null = byId('forum-composer-title', HTMLInputElement);
const composerBody: HTMLTextAreaElement | null = byId('forum-composer-body', HTMLTextAreaElement);
const composerError: HTMLElement | null = byId('forum-composer-error', HTMLElement);

let activeCategory: ForumCategory | 'all' = 'all';
let activeQuery: string = '';
let threads: ForumThreadSummary[] = [];
let threadsOffset: number = 0;
let threadsHasMore: boolean = false;
let activeThreadId: string | null = null;

const authState = (): SiteAuthState | null => header?.auth.snapshot() ?? null;

const setStatus = (message: string, isError: boolean = false): void => {
  if (statusEl === null) return;
  statusEl.textContent = message;
  statusEl.className = isError ? 'forum-status error' : 'forum-status';
  statusEl.hidden = message === '';
};

const syncUrl = (threadId: string | null): void => {
  const url: URL = new URL(window.location.href);
  if (threadId !== null) url.searchParams.set('thread', threadId);
  else url.searchParams.delete('thread');
  if (activeCategory !== 'all') url.searchParams.set('category', activeCategory);
  else url.searchParams.delete('category');
  window.history.pushState(null, '', url.toString());
};

const renderBodyParagraphs = (container: HTMLElement, body: string): void => {
  const blocks: readonly string[] = body.split(/\n{2,}/);
  for (const block of blocks) {
    const trimmed: string = block.trim();
    if (trimmed === '') continue;
    const p: HTMLParagraphElement = el('p', 'forum-post-para');
    const lines: readonly string[] = trimmed.split('\n');
    lines.forEach((line: string, index: number): void => {
      if (index > 0) p.append(document.createElement('br'));
      p.append(document.createTextNode(line));
    });
    container.append(p);
  }
  const codes: readonly string[] = extractBuildCodes(body);
  if (codes.length > 0) {
    const strip: HTMLDivElement = el('div', 'forum-build-links');
    for (const code of codes) {
      const a: HTMLAnchorElement = el('a', 'forum-build-chip', 'Inspect linked Skill Tree build →');
      a.href = `/heroes/?build=${encodeURIComponent(code)}`;
      strip.append(a);
    }
    container.append(strip);
  }
};

const renderTabs = (): void => {
  if (tabsEl === null) return;
  tabsEl.replaceChildren();
  const options: readonly { readonly id: ForumCategory | 'all'; readonly label: string }[] = [
    { id: 'all', label: 'All Boards' },
    ...FORUM_CATEGORY_INFO.map((entry) => ({ id: entry.id, label: entry.label })),
  ];
  for (const opt of options) {
    const btn: HTMLButtonElement = el('button', activeCategory === opt.id ? 'forum-tab active' : 'forum-tab', opt.label);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(activeCategory === opt.id));
    btn.addEventListener('click', (): void => {
      activeCategory = opt.id;
      activeThreadId = null;
      syncUrl(null);
      renderTabs();
      void loadThreads(true);
    });
    tabsEl.append(btn);
  }
};

const renderThreadRows = (): void => {
  if (listView === null || detailView === null || threadListEl === null) return;
  listView.hidden = false;
  detailView.hidden = true;
  threadListEl.replaceChildren();

  if (threads.length === 0) {
    const empty: HTMLDivElement = el('div', 'forum-empty');
    empty.append(
      el('h3', '', activeQuery !== '' ? 'No matching threads' : 'Start the conversation'),
      el(
        'p',
        '',
        activeQuery !== ''
          ? `Nothing matched "${activeQuery}". Try a broader search or start a new thread.`
          : 'No threads in this board yet. Be the first to share a build, report a bug, or say hello.',
      ),
    );
    threadListEl.append(empty);
  } else {
    for (const thread of threads) {
      const card: HTMLElement = el('article', thread.pinned ? 'forum-thread-row pinned' : 'forum-thread-row');
      const left: HTMLDivElement = el('div', 'forum-thread-avatar');
      left.append(createPixelAvatarSvg(thread.avatarSeed, 36));

      const body: HTMLDivElement = el('div', 'forum-thread-main');
      const badges: HTMLDivElement = el('div', 'forum-badges');
      badges.append(el('span', `forum-cat-pill cat-${thread.category}`, categoryLabel(thread.category)));
      if (thread.pinned) badges.append(el('span', 'forum-flag pinned', 'Pinned'));
      if (thread.locked) badges.append(el('span', 'forum-flag locked', 'Locked'));

      const titleBtn: HTMLButtonElement = el('button', 'forum-thread-title', thread.title);
      titleBtn.type = 'button';
      titleBtn.addEventListener('click', (): void => {
        activeThreadId = thread.id;
        syncUrl(thread.id);
        void loadThreadDetail(thread.id);
      });

      const preview: HTMLParagraphElement = el('p', 'forum-thread-preview', thread.preview);
      const meta: HTMLParagraphElement = el('p', 'forum-thread-meta');
      meta.append(document.createTextNode(thread.authorName));
      if (thread.authorSupporterTier !== null) {
        meta.append(document.createTextNode(' '), createSupporterMark(thread.authorSupporterTier));
      }
      meta.append(document.createTextNode(` · ${formatRelativeTime(thread.bumpedAt)}`));
      body.append(badges, titleBtn, preview, meta);

      const stats: HTMLDivElement = el('div', 'forum-thread-stats');
      stats.append(
        el('strong', '', String(thread.replyCount)),
        el('span', '', thread.replyCount === 1 ? 'reply' : 'replies'),
      );

      card.append(left, body, stats);
      threadListEl.append(card);
    }
  }

  if (loadMoreBtn !== null) loadMoreBtn.hidden = !threadsHasMore;
};

let threadsRequestSeq: number = 0;
let detailRequestSeq: number = 0;

const loadThreads = async (reset: boolean): Promise<void> => {
  detailRequestSeq += 1;
  if (api === null) {
    setStatus('Community Forums connect to the live game server when configured.', true);
    renderThreadRows();
    return;
  }
  const reqId: number = ++threadsRequestSeq;
  const requestedCategory: ForumCategory | 'all' = activeCategory;
  const requestedQuery: string = activeQuery;
  const requestedOffset: number = reset ? 0 : threadsOffset;
  if (reset) {
    threads = [];
    threadsOffset = 0;
    threadsHasMore = false;
  }
  setStatus('Loading discussions...');
  const res = await api.listThreads({
    category: requestedCategory,
    query: requestedQuery,
    limit: PAGE_SIZE,
    offset: requestedOffset,
    token: authState()?.token ?? null,
  });
  if (reqId !== threadsRequestSeq || activeCategory !== requestedCategory || activeQuery !== requestedQuery) return;
  if (res.kind !== 'ok') {
    setStatus(res.message, true);
    renderThreadRows();
    return;
  }
  setStatus('');
  threads = reset ? [...res.threads] : [...threads, ...res.threads];
  threadsOffset = threads.length;
  threadsHasMore = res.hasMore;
  renderThreadRows();
};

const renderPostCard = (post: ForumPostItem, threadLocked: boolean, onChanged: () => void): HTMLElement => {
  const card: HTMLElement = el('article', post.isOpening ? 'forum-post opening' : 'forum-post');
  const head: HTMLDivElement = el('div', 'forum-post-head');
  const author: HTMLDivElement = el('div', 'forum-post-author');
  author.append(createPixelAvatarSvg(post.avatarSeed, 34));
  const authorText: HTMLDivElement = el('div', 'forum-post-author-text');
  const nameLine: HTMLDivElement = el('div', 'forum-post-nameline');
  nameLine.append(el('strong', '', post.authorName));
  if (post.authorSupporterTier !== null) nameLine.append(createSupporterBadge(post.authorSupporterTier));
  if (post.isOpening) nameLine.append(el('span', 'forum-flag op', 'OP'));
  const stamp: HTMLSpanElement = el(
    'span',
    'forum-post-time',
    `${formatRelativeTime(post.createdAt)}${post.editedAt !== null ? ' · edited' : ''}`,
  );
  authorText.append(nameLine, stamp);
  author.append(authorText);
  head.append(author);

  const contentWrap: HTMLDivElement = el('div', 'forum-post-body');
  renderBodyParagraphs(contentWrap, post.body);

  if (post.isAuthor && !threadLocked && api !== null) {
    const actions: HTMLDivElement = el('div', 'forum-post-actions');
    const editBtn: HTMLButtonElement = el('button', 'forum-link-btn', 'Edit');
    editBtn.type = 'button';
    const delBtn: HTMLButtonElement = el('button', 'forum-link-btn danger', post.isOpening ? 'Delete thread' : 'Delete');
    delBtn.type = 'button';

    editBtn.addEventListener('click', (): void => {
      const form: HTMLFormElement = el('form', 'forum-inline-edit');
      const area: HTMLTextAreaElement = el('textarea', 'forum-textarea');
      area.value = post.body;
      area.rows = 4;
      area.maxLength = 4000;
      area.required = true;
      const err: HTMLParagraphElement = el('p', 'forum-inline-error');
      err.hidden = true;
      const row: HTMLDivElement = el('div', 'forum-inline-actions');
      const saveBtn: HTMLButtonElement = el('button', 'forum-btn', 'Save changes');
      saveBtn.type = 'submit';
      const cancelBtn: HTMLButtonElement = el('button', 'forum-btn quiet', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', onChanged);
      row.append(saveBtn, cancelBtn);
      form.append(area, err, row);
      form.addEventListener('submit', (event: SubmitEvent): void => {
        event.preventDefault();
        const token: string | null = authState()?.token ?? null;
        if (token === null) return;
        saveBtn.disabled = true;
        void (async (): Promise<void> => {
          const result = await api.editPost({ postId: post.id, body: area.value, token });
          saveBtn.disabled = false;
          if (result.kind === 'ok') {
            onChanged();
          } else {
            err.textContent = result.message;
            err.hidden = false;
          }
        })();
      });
      contentWrap.replaceChildren(form);
    });

    let confirmingDelete: boolean = false;
    const cancelDeleteBtn: HTMLButtonElement = el('button', 'forum-btn quiet', 'Cancel');
    cancelDeleteBtn.type = 'button';
    cancelDeleteBtn.hidden = true;

    const resetDeleteConfirm = (): void => {
      confirmingDelete = false;
      delBtn.textContent = 'Delete';
      cancelDeleteBtn.hidden = true;
    };

    cancelDeleteBtn.addEventListener('click', resetDeleteConfirm);

    delBtn.addEventListener('click', (): void => {
      const token: string | null = authState()?.token ?? null;
      if (token === null) return;
      if (!confirmingDelete) {
        confirmingDelete = true;
        delBtn.textContent = post.isOpening ? 'Confirm delete thread' : 'Confirm delete';
        cancelDeleteBtn.hidden = false;
        return;
      }
      delBtn.disabled = true;
      cancelDeleteBtn.disabled = true;
      void (async (): Promise<void> => {
        const result = await api.deletePost({ postId: post.id, token });
        delBtn.disabled = false;
        cancelDeleteBtn.disabled = false;
        resetDeleteConfirm();
        if (result.kind === 'ok') {
          if (result.threadDeleted) {
            activeThreadId = null;
            syncUrl(null);
            void loadThreads(true);
          } else {
            onChanged();
          }
        } else {
          setStatus(result.message, true);
        }
      })();
    });

    actions.append(editBtn, delBtn, cancelDeleteBtn);
    head.append(actions);
  }

  card.append(head, contentWrap);
  return card;
};

const loadThreadDetail = async (threadId: string): Promise<void> => {
  if (api === null || listView === null || detailView === null) return;
  threadsRequestSeq += 1;
  const reqId: number = ++detailRequestSeq;
  listView.hidden = true;
  detailView.hidden = false;
  setStatus('Loading thread...');
  const res = await api.getThread(threadId, { limit: 50, offset: 0, token: authState()?.token ?? null });
  if (reqId !== detailRequestSeq || activeThreadId !== threadId) return;
  if (res.kind !== 'ok') {
    setStatus(res.message, true);
    detailView.replaceChildren();
    const backBtn: HTMLButtonElement = el('button', 'forum-btn quiet', '← Back to Forums');
    backBtn.type = 'button';
    backBtn.addEventListener('click', (): void => {
      activeThreadId = null;
      syncUrl(null);
      void loadThreads(true);
    });
    detailView.append(backBtn);
    return;
  }
  setStatus('');
  detailView.replaceChildren();

  const backBtn: HTMLButtonElement = el('button', 'forum-back-btn', '← All discussions');
  backBtn.type = 'button';
  backBtn.addEventListener('click', (): void => {
    activeThreadId = null;
    syncUrl(null);
    void loadThreads(true);
  });

  const headerBlock: HTMLDivElement = el('div', 'forum-detail-head');
  const badges: HTMLDivElement = el('div', 'forum-badges');
  badges.append(el('span', `forum-cat-pill cat-${res.thread.category}`, categoryLabel(res.thread.category)));
  if (res.thread.pinned) badges.append(el('span', 'forum-flag pinned', 'Pinned'));
  if (res.thread.locked) badges.append(el('span', 'forum-flag locked', 'Locked'));
  headerBlock.append(
    backBtn,
    badges,
    el('h2', '', res.thread.title),
    el('p', 'forum-thread-meta', `Started by ${res.thread.authorName} · ${res.thread.replyCount} ${res.thread.replyCount === 1 ? 'reply' : 'replies'}`),
  );
  detailView.append(headerBlock);

  const postsList: HTMLDivElement = el('div', 'forum-posts-list');
  const reloadDetail = (): void => {
    void loadThreadDetail(threadId);
  };
  for (const post of res.posts) {
    postsList.append(renderPostCard(post, res.thread.locked, reloadDetail));
  }
  detailView.append(postsList);

  const replyBox: HTMLDivElement = el('div', 'forum-reply-box');
  const state: SiteAuthState | null = authState();
  if (res.thread.locked) {
    replyBox.append(el('p', 'forum-muted', 'This thread is locked and no longer accepting new replies.'));
  } else if (state === null || !state.signedIn || state.token === null) {
    replyBox.append(el('p', 'forum-muted', 'Sign in with Google or email to join the discussion.'));
    const signInBtn: HTMLButtonElement = el('button', 'forum-btn', 'Sign in to reply');
    signInBtn.type = 'button';
    signInBtn.addEventListener('click', (): void => header?.openSignIn());
    replyBox.append(signInBtn);
  } else {
    const form: HTMLFormElement = el('form', 'forum-reply-form');
    const label: HTMLLabelElement = el('label', 'forum-field-label', `Reply as ${state.displayName}`);
    const textarea: HTMLTextAreaElement = el('textarea', 'forum-textarea');
    textarea.rows = 4;
    textarea.maxLength = 4000;
    textarea.placeholder = 'Write your reply... Paste a /heroes/?build=... link to embed a Skill Tree preview.';
    textarea.required = true;
    label.append(textarea);
    const err: HTMLParagraphElement = el('p', 'forum-inline-error');
    err.hidden = true;
    const submit: HTMLButtonElement = el('button', 'forum-btn', 'Post Reply');
    submit.type = 'submit';
    form.append(label, err, submit);
    form.addEventListener('submit', (event: SubmitEvent): void => {
      event.preventDefault();
      const token: string | null = authState()?.token ?? null;
      if (token === null) return;
      submit.disabled = true;
      err.hidden = true;
      void (async (): Promise<void> => {
        const outcome = await api.createReply({ threadId, body: textarea.value, token });
        submit.disabled = false;
        if (outcome.kind === 'ok') {
          void loadThreadDetail(threadId);
        } else {
          err.textContent = outcome.message;
          err.hidden = false;
        }
      })();
    });
    replyBox.append(form);
  }
  detailView.append(replyBox);
};

const closeComposer = (): void => {
  if (composerBackdrop !== null) composerBackdrop.hidden = true;
  if (composerError !== null) composerError.hidden = true;
};

const openComposer = (): void => {
  const state: SiteAuthState | null = authState();
  if (state === null || !state.signedIn) {
    header?.openSignIn();
    return;
  }
  if (composerBackdrop === null) return;
  if (composerCat !== null && activeCategory !== 'all') composerCat.value = activeCategory;
  if (composerTitle !== null) composerTitle.value = '';
  if (composerBody !== null) composerBody.value = '';
  if (composerError !== null) composerError.hidden = true;
  composerBackdrop.hidden = false;
  composerTitle?.focus();
};

if (newThreadBtn !== null) newThreadBtn.addEventListener('click', openComposer);
if (composerClose !== null) composerClose.addEventListener('click', closeComposer);
if (composerBackdrop !== null) {
  composerBackdrop.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === composerBackdrop) closeComposer();
  });
}

if (composerForm !== null) {
  composerForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (api === null || composerCat === null || composerTitle === null || composerBody === null) return;
    const token: string | null = authState()?.token ?? null;
    if (token === null) {
      closeComposer();
      header?.openSignIn();
      return;
    }
    const rawCat: string = composerCat.value;
    const category: ForumCategory = rawCat === 'builds' || rawCat === 'feedback' || rawCat === 'bugs' ? rawCat : 'general';
    const submitBtn: Element | null = composerForm.querySelector('button[type="submit"]');
    if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = true;
    void (async (): Promise<void> => {
      const res = await api.createThread({ category, title: composerTitle.value, body: composerBody.value, token });
      if (submitBtn instanceof HTMLButtonElement) submitBtn.disabled = false;
      if (res.kind === 'ok') {
        closeComposer();
        activeThreadId = res.thread.id;
        syncUrl(res.thread.id);
        void loadThreadDetail(res.thread.id);
      } else if (composerError !== null) {
        composerError.textContent = res.message;
        composerError.hidden = false;
      }
    })();
  });
}

if (searchForm !== null && searchInput !== null) {
  searchForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    activeQuery = searchInput.value.trim();
    activeThreadId = null;
    syncUrl(null);
    void loadThreads(true);
  });
}

if (loadMoreBtn !== null) {
  loadMoreBtn.addEventListener('click', (): void => {
    void loadThreads(false);
  });
}

const syncFromLocation = (): void => {
  const qs: URLSearchParams = new URLSearchParams(window.location.search);
  const cat: string | null = qs.get('category');
  activeCategory = cat === 'general' || cat === 'builds' || cat === 'feedback' || cat === 'bugs' ? cat : 'all';
  const thread: string | null = qs.get('thread');
  activeThreadId = thread !== null && thread.trim() !== '' ? thread.trim() : null;
  renderTabs();
  if (activeThreadId !== null) void loadThreadDetail(activeThreadId);
  else void loadThreads(true);
};

window.addEventListener('popstate', syncFromLocation);
let lastAuthKey: string = `${header?.auth.snapshot().signedIn ?? false}:${header?.auth.snapshot().token ?? ''}`;
header?.auth.subscribe((nextState: SiteAuthState): void => {
  const nextKey: string = `${nextState.signedIn}:${nextState.token ?? ''}`;
  if (nextKey === lastAuthKey) return;
  lastAuthKey = nextKey;
  if (activeThreadId !== null) void loadThreadDetail(activeThreadId);
});

syncFromLocation();
