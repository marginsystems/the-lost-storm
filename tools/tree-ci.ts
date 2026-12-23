import { createServer, type ViteDevServer } from 'vite';
import { connect, evaluate, pageSocket, startChrome, until, type Cdp, type Chrome } from './chrome-page.ts';

const SWEEP: string = `(async () => {
  if (new URLSearchParams(location.search).get('mute') !== '1') throw Error('Muted launch required');
  const [{ HUD_STYLES }, { createTreePanel }, { loadContent }, { createWorld }, { benchTree }] = await Promise.all([
    import('/src/hud/hud-styles.ts'), import('/src/hud/tree-panel.ts'), import('/sim/content/content.ts'),
    import('/sim/world/create.ts'), import('/tools/tree-bench.ts'), import('/src/tokens.css')
  ]);
  document.head.appendChild(document.createElement('style')).textContent = HUD_STYLES;
  const setup = performance.now();
  const world = createWorld(loadContent(), { seed: 7, save: null });
  const api = { world, touch: false, settings: { keys: () => ({ labelOf: () => '1' }) } };
  const panel = createTreePanel(document.querySelector('.hud'), { api }, () => panel.element.classList.remove('open'));
  document.querySelector('.hud-menu-btn').onclick = () => {
    panel.refresh();
    panel.element.classList.add('open');
  };
  let last = performance.now();
  function update(now) {
    if (panel.element.classList.contains('open')) panel.update(Math.min(0.1, (now - last) / 1000));
    last = now;
    requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
  const initialFrame = await new Promise(requestAnimationFrame);
  const initialFrameAgeMs = performance.now() - initialFrame;
  await new Promise(requestAnimationFrame);
  await document.fonts.ready;
  await new Promise(requestIdleCallback);
  panel.warm();
  if (!panel.element.classList.contains('warming')) throw Error('The tree was not prepared as the game prepares it');
  while (panel.element.classList.contains('warming')) await new Promise(requestAnimationFrame);
  await new Promise(requestIdleCallback);
  const setupMs = performance.now() - setup;
  const frames = [];
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) frames.push({
      duration: entry.duration,
      rendering: entry.renderStart ? entry.startTime + entry.duration - entry.renderStart : 0,
      scripts: entry.scripts.map(script => [script.sourceFunctionName, script.duration])
    });
  });
  observer.observe({ type: 'long-animation-frame' });
  try {
    return { setupMs, initialFrameAgeMs, timings: await benchTree() };
  } catch (error) {
    throw Error(JSON.stringify({ setupMs, initialFrameAgeMs, frames: frames.slice(0, 5) }) + ' ' + error);
  } finally {
    observer.disconnect();
  }
})()`;

async function run(url: string): Promise<void> {
  const chrome: Chrome = startChrome(process.env['CHROME_PATH'] ?? 'google-chrome', `tree-ci-${process.pid}`, { width: 1280, height: 800 }, false);
  let cdp: Cdp | null = null;
  try {
    if (!chrome.process.spawnargs.includes('--mute-audio')) throw new Error('Unmuted browser');
    const page: Cdp = await connect(await pageSocket(chrome.profile));
    cdp = page;
    await page.call('Page.bringToFront', {});
    const sweep = async (pass: number): Promise<void> => {
      const target: string = `${url}tools/tree-bench.html?mute=1&pass=${pass}`;
      await page.call('Page.navigate', { url: target });
      await until('the skill tree fixture', 30000, async (): Promise<boolean | null> =>
        await evaluate(page, `location.href === ${JSON.stringify(target)} && document.readyState === 'complete'`) === true ? true : null);
      console.log('Tree sweep', pass, await evaluate(page, SWEEP, 90000));
    };
    await sweep(0).catch((error: unknown): void => console.log('Tree rehearsal, not judged:', error instanceof Error ? error.message : String(error)));
    await sweep(1);
    await sweep(2);
    await sweep(3);
  } finally {
    cdp?.close();
    chrome.process.kill();
  }
}

const server: ViteDevServer = await createServer({
  server: { host: '127.0.0.1', port: 5288, strictPort: true },
  optimizeDeps: { noDiscovery: true },
});
try {
  await server.listen();
  const url: string | undefined = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error('Missing local dev URL');
  await run(url);
} finally {
  await server.close();
}
