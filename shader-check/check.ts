import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [portText, saveFile, outDir, ...planFiles] = process.argv.slice(2);
if (portText === undefined || saveFile === undefined || outDir === undefined || planFiles.length === 0) throw new Error('usage: node monster-beats.ts <vite port> <save.json> <out dir> <plan.json>...   Start monster-serve.ts first. Boots one browser, runs the plans in order, closes the browser. LIMIT seconds in all (default 175).');
const address = new URL(portText);
const port = Number(address.port);
const limit = Number(process.env['LIMIT'] ?? 175);
const profile = process.env['PROFILE'] ?? '/tmp/shader-check-profile';
mkdirSync(profile, { recursive: true });
mkdirSync(outDir, { recursive: true });
writeFileSync(`${profile}/DevToolsActivePort`, '');
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const say = (text: string): void => void process.stderr.write(`[${((Date.now() - t0) / 1000).toFixed(1)}] ${text}\n`);
interface Beat { name: string; js?: string; frames: number; every?: number; until?: string; tail?: number; fly?: number }
interface Scene { name: string; setup: string; settle?: number; follow: string; size?: number; cell?: number; lift?: number; wide?: boolean; real?: boolean; beats: Beat[] }
interface Plan { width?: number; height?: number; dpr?: number; distance?: number; mobile?: boolean; level?: number; weapon?: string; bar?: (string | null)[]; scenes: Scene[] }
const width = Number(process.env['WIDTH'] ?? 1280), height = Number(process.env['HEIGHT'] ?? 800), dpr = Number(process.env['DPR'] ?? 2), mobile = process.env['MOBILE'] === '1';
const chrome = spawn(process.env['CHROME'] ?? 'chromium', ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', ...(process.env['GPU_FLAGS'] ?? '').split(' ').filter(Boolean), '--mute-audio', '--autoplay-policy=user-gesture-required', '--no-first-run', '--no-default-browser-check', `--window-size=${width},${height}`, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const stop = async (): Promise<void> => { chrome.kill('SIGKILL'); await pause(200); };
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { void stop().then(() => process.exit(1)); });
setTimeout(() => { say(`stopped at the ${limit} s limit`); void stop().then(() => process.exit(3)); }, limit * 1000);
const CLOCK = `(() => { window.__links = []; window.__made = []; const G = WebGL2RenderingContext.prototype; const texts = new WeakMap(); const held = new WeakMap(); const src = G.shaderSource; G.shaderSource = function (o, t) { texts.set(o, t); return src.call(this, o, t); }; const att = G.attachShader; G.attachShader = function (p, o) { held.set(p, [...(held.get(p) || []), o]); return att.call(this, p, o); }; const link = G.linkProgram; G.linkProgram = function (p) { window.__links.push(p); const out = link.call(this, p); const parts = held.get(p) || []; const text = parts.map((o) => texts.get(o) || '').join('\\n'); const kinds = [['enemy', 'vDread'], ['coat', 'coatRelief'], ['crown', 'crownSplit'], ['gloss', 'uGloss'], ['wounds', 'uWoundCore'], ['crystal', 'uInnerPaint']].filter((k) => text.includes(k[1])).map((k) => k[0]); const name = (/#define SHADER_NAME (\\S+)/.exec(text) || [])[1] || '?'; window.__made.push({ gl: this, p, parts, kinds, name, text, seen: false }); return out; }; window.__verdict = () => { const bad = []; let ok = 0; const enemies = {}; for (const one of window.__made) { const { gl, p, parts, kinds, name, text } = one; if (one.done) { if (one.done === 'ok') ok += 1; } else { if (!gl.isProgram(p)) { one.done = 'gone'; continue; } const good = gl.getProgramParameter(p, gl.LINK_STATUS) === true; one.done = good ? 'ok' : 'bad'; if (good) ok += 1; else bad.push({ name, kinds, program: gl.getProgramInfoLog(p), shaders: parts.map((o) => gl.isShader(o) ? gl.getShaderInfoLog(o) : 'deleted'), lost: gl.isContextLost(), head: text.slice(0, 300) }); } if (kinds.includes('enemy')) { const key = kinds.join('+') + ' ' + one.done; enemies[key] = (enemies[key] || 0) + 1; } } return { linked: window.__made.length, ok, gone: window.__made.filter((o) => o.done === 'gone').length, bad, enemies }; }; let seed = 1; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__seed = (name) => { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); seed = h; }; const realRaf = window.requestAnimationFrame.bind(window); const realNow = performance.now.bind(performance); let manual = false; let vt = 0; let queue = []; window.requestAnimationFrame = (cb) => { if (manual) { queue.push(cb); return queue.length; } return realRaf((t) => cb(manual ? vt : t)); }; performance.now = () => (manual ? vt : realNow()); const realSet = window.setTimeout.bind(window); const realClear = window.clearTimeout.bind(window); let timers = []; let nextId = 1e9; window.setTimeout = (cb, ms, ...args) => { if (!manual || typeof cb !== 'function') return realSet(cb, ms, ...args); nextId += 1; timers.push({ id: nextId, due: vt + (Number(ms) || 0), cb, args }); return nextId; }; window.clearTimeout = (id) => { if (typeof id === 'number' && id > 1e9) { timers = timers.filter((t) => t.id !== id); return; } realClear(id); }; window.__realSet = realSet; window.__manualOn = () => { vt = realNow(); manual = true; return true; }; window.__step = (ms) => { vt += ms; const due = timers.filter((t) => t.due <= vt).sort((x, y) => x.due - y.due); timers = timers.filter((t) => t.due > vt); for (const t of due) { try { t.cb(...t.args); } catch (e) { console.error(e); } } const run = queue; queue = []; for (const cb of run) { try { cb(vt); } catch (e) { console.error(e); } } return run.length; }; })();`;
const HELP = `(() => { const s = window.storm; const v = (() => { const c = {}; c.set = (x, y) => { c.x = x; c.y = y; return c; }; return c; })();
window.K = { s,
 gone: [], watched: null, listen() { const w = s.world; if (K.watched === w) return; K.watched = w; let list = w.events; Object.defineProperty(w, 'events', { configurable: true, enumerable: true, get() { return list; }, set(v) { list = v; for (const id of K.gone.splice(0)) list.push({ type: 'monster_remove', monsterId: id }); } }); },
 fresh() { const w = s.world; w.monsters.splice(0, w.monsters.length, ...w.monsters.map((m) => ({ ...m }))); },
 clear() { const w = s.world; K.listen(); w.strikeTimer = 1e9; for (const m of w.monsters) K.gone.push(m.id); w.monsters.length = 0; w.moments.length = 0; w.projectiles.length = 0; w.ground.length = 0; },
 only(x, z, r) { const w = s.world; w.strikeTimer = 1e9; for (let i = w.monsters.length - 1; i >= 0; i -= 1) { const m = w.monsters[i]; if (Math.hypot(m.pos.x - x, m.pos.z - z) <= r) continue; w.events.push({ type: 'monster_remove', monsterId: m.id }); w.monsters.splice(i, 1); } w.moments.length = 0; return w.monsters.map((m) => m.def.id + '@' + m.pos.x.toFixed(1) + ',' + m.pos.z.toFixed(1)); },
 put(x, z, facing) { const p = s.world.player; p.pos.x = x; p.pos.z = z; p.facing = facing ?? p.facing; p.path = []; p.intent = { type: 'idle' }; },
 safe() { if (K.bare) s.world.ground.length = 0; const p = s.world.player; p.life = p.maxLife; p.mana = p.stats.maxMana; },
 all(id) { return s.world.monsters.filter((m) => m.def.id === id || m.def.id.startsWith(id)); },
 near(id) { const p = s.world.player.pos; let best = null; for (const m of s.world.monsters) { if (id && m.def.id !== id) continue; const d = Math.hypot(m.pos.x - p.x, m.pos.z - p.z); if (best === null || d < best.d) best = { m, d }; } return best === null ? null : best.m; },
 dist(m) { const p = s.world.player.pos; return Math.hypot(m.pos.x - p.x, m.pos.z - p.z); },
 swing(m, slot) { s.send({ type: 'skill', slot: slot ?? 0, aim: { x: m.pos.x, z: m.pos.z }, targetId: m.id }); },
 screen(x, y, z) { v.set(0, 0); s.camera.project(x, y, z, v); return { x: v.x, y: v.y }; },
 hold: null, look: null, keep: [], singlesOut: [],
 sheetOpen(count, cols, cell, size) { const src = K.canvas(); const k = src.width / innerWidth; const h = size === null ? Math.round(cell * innerHeight / innerWidth) : cell; const c = document.createElement('canvas'); c.width = cols * (cell + 3); c.height = Math.ceil(count / cols) * (h + 3); K.sheet = { c, g: c.getContext('2d'), n: 0, cols, cell, h, size, k }; K.singlesOut = []; },
 canvas() { return document.querySelector('canvas'); },
 async idle() { const gl = K.canvas().getContext('webgl2'); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 4000; i += 1) { await new Promise((r) => window.__realSet(r, 1)); if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) break; } gl.deleteSync(f); },
 sheetAdd(p, lift) { const t = K.sheet; const src = K.canvas(); let sx = 0, sy = 0, sw = src.width, sh = src.height; if (t.size !== null) { const at = p ? K.screen(p.x, lift, p.z) : { x: 0, y: 0 }; const ndc = Math.abs(at.x) <= 1.5 && Math.abs(at.y) <= 1.5; const px = ndc ? (at.x + 1) / 2 * innerWidth : at.x; const py = ndc ? (1 - at.y) / 2 * innerHeight : at.y; sw = sh = t.size * t.k; sx = Math.max(0, Math.min(src.width - sw, px * t.k - sw / 2)); sy = Math.max(0, Math.min(src.height - sh, py * t.k - sh / 2)); } const dx = (t.n % t.cols) * (t.cell + 3); const dy = Math.floor(t.n / t.cols) * (t.h + 3); t.g.imageSmoothingQuality = 'high'; t.g.drawImage(src, sx, sy, sw, sh, dx, dy, t.cell, t.h); { const d = t.g.getImageData(dx, dy, t.cell, t.h).data; let sum = 0; for (let i = 0; i < d.length; i += 4004) sum += d[i] + d[i + 1] + d[i + 2]; if (sum === 0) { t.late = (t.late ?? 0) + 1; if (t.late > 8) throw new Error('empty cell ' + t.n); return; } t.late = 0; } if (K.keep.includes(t.n)) { const o = document.createElement('canvas'); o.width = sw; o.height = sh; o.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh); K.singlesOut.push(o.toDataURL('image/jpeg', 0.92)); } t.n += 1; },
 sheetClose() { const d = K.sheet.g.getImageData(0, 0, K.sheet.c.width, Math.min(K.sheet.h, K.sheet.c.height)).data; let sum = 0; for (let i = 0; i < d.length; i += 404) sum += d[i] + d[i + 1] + d[i + 2]; if (sum / (d.length / 404) < 12) throw new Error('black sheet'); const u = K.sheet.c.toDataURL('image/jpeg', 0.9); return u; },
 singles() { return K.singlesOut; } }; const cam = s.camera; const upd = cam.update; cam.update = (dt, x, z, y, sample, vista) => { const at = K.look ? K.look() : null; if (at) { cam.snap(at.x, at.z, y); upd(dt, at.x, at.z, y, 'framing', false); } else upd(dt, x, z, y, sample, vista); }; return true; })()`;
try {
  const save = readFileSync(saveFile, 'utf8');
  let wsPath = '';
  for (let i = 0; i < 80 && wsPath === ''; i += 1) { const t = readFileSync(`${profile}/DevToolsActivePort`, 'utf8').split('\n'); if (t.length > 1 && t[1]) wsPath = `ws://127.0.0.1:${t[0]}${t[1]}`; else await pause(250); }
  const targets = await (await fetch(wsPath.replace('ws://', 'http://').replace(/\/devtools.*/, '/json'))).json() as { type: string; webSocketDebuggerUrl: string }[];
  const page = targets.find((t) => t.type === 'page');
  if (page === undefined) throw new Error('no page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const waits = new Map<number, (v: any) => void>();
  ws.addEventListener('message', (e) => { const m = JSON.parse(String(e.data)); if (m.method === 'Runtime.exceptionThrown') say(`page error ${JSON.stringify(m.params.exceptionDetails).slice(0, 400)}`); if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) say(`console ${m.params.type} ${m.params.args.map((a: any) => a.value ?? a.description ?? '').join(' ').slice(0, 400)}`); if (m.id && waits.has(m.id)) { waits.get(m.id)?.(m); waits.delete(m.id); } });
  const call = (method: string, params: object = {}): Promise<any> => { id += 1; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => waits.set(id, r)); };
  const js = async (expression: string): Promise<any> => { const m = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) say(`eval error ${JSON.stringify(m.result.exceptionDetails).slice(0, 500)} in ${expression.slice(0, 120)}`); return m.result?.result?.value; };
  await call('Page.enable'); await call('Runtime.enable');
  const metrics = (scale: number): Promise<any> => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  await metrics(1);
  if (mobile) await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { try { if (location.port !== '${port}') return; localStorage.clear(); localStorage.setItem('the-lost-storm.audio.v1', JSON.stringify({ muted: true, master: 0, volumes: { master: 0, effects: 0, voice: 0, ambience: 0 } })); localStorage.setItem('the-lost-storm.save.v1', ${JSON.stringify(save)}); } catch { } })()` });
  const boot = async (): Promise<void> => {
  await metrics(1);
  await call('Page.navigate', { url: `${address.origin}/play/` });
  say('page open');
  const gpu = await js(`(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return null; const x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); })()`);
  say(`graphics: ${gpu}`);
  if (!gpu) { await stop(); process.exit(7); }
  let ready = false;
  const entered = Date.now();
  let pressed = 0;
  while (!ready && Date.now() - entered < 600000) {
    const spot = await js(`(() => { const b = [...document.querySelectorAll('button')].find((x) => { if (!/^(continue|enter|enter the storm)$/i.test((x.textContent || '').trim()) || x.disabled) return false; const r = x.getBoundingClientRect(); if (r.width === 0) return false; const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top !== null && (top === x || x.contains(top)); }); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, t: (b.textContent || '').trim() }; })()`);
    if (spot) {
      await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x, y: spot.y });
      await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: spot.x, y: spot.y, button: 'left', clickCount: 1, buttons: 1 });
      await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: spot.x, y: spot.y, button: 'left', clickCount: 1, buttons: 0 });
      pressed += 1;
      say(`pressed ${spot.t}`);
      await pause(1500);
    }
    ready = (await js(`!!(window.storm && window.storm.world && window.storm.world.time > 1)`)) === true;
    await pause(400);
  }
  if (!ready) {
    const pic = await call('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    writeFileSync(`${outDir}/stuck.jpg`, Buffer.from(pic.result.data, 'base64'));
    say(`never entered play after ${pressed} presses: ${await js(`JSON.stringify({ storm: !!window.storm, time: window.storm?.world?.time, buttons: [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => (b.disabled ? '(off) ' : '') + (b.textContent || '').trim()).slice(0, 12), text: document.body.innerText.slice(0, 300) })`)}`);
    throw new Error('not in play');
  }
  say(`in play ${await js(`JSON.stringify({ zone: window.storm.world.zone.id, t: window.storm.world.time })`)}`);
  await js(HELP);
  await js(`window.storm.send({ type: 'bench', hero: { seed: 1, level: 3, weapon: 'rusted_blade', bar: ['cleave', null, null, null, null, null] } })`);
  await pause(2500);
  await js(`(() => { const st = document.createElement('style'); st.textContent = '${process.env['HUD'] === '1' ? '' : '#hud, #vignette, .toast, #glitch, [class*=notice], [class*=quest] { visibility: hidden !important; }'}'; document.head.append(st); return true; })()`);
  await metrics(dpr);
  await js(`window.dispatchEvent(new Event('resize')), true`);
  await pause(1200);
  await js(`window.__manualOn()`);
  await js(`(() => { const c = window.storm.camera; const at = c.update; for (let i = 0; i < 60; i += 1) c.zoomBy(-120); return true; })()`);
  };
  let links = 0;
  const run = async (plan: Plan, out: string): Promise<void> => {
  mkdirSync(out, { recursive: true });
  if (plan.level !== undefined || plan.weapon !== undefined || plan.bar !== undefined) await js(`window.storm.send({ type: 'bench', hero: { seed: 1, level: ${plan.level ?? 3}, weapon: ${JSON.stringify(plan.weapon ?? 'rusted_blade')}, bar: ${JSON.stringify(plan.bar ?? ['cleave', null, null, null, null, null])} } })`);
  for (const scene of plan.scenes) {
    await js(`(() => { window.__seed(${JSON.stringify(scene.name)}); ${scene.real === true ? '' : 'K.clear();'} return true; })()`);
    for (let i = 0; i < 4; i += 1) await js(`window.__step(1000/60)`);
    await js(`(async () => { ${scene.setup}; return true; })()`);
    { const whole = scene.settle ?? 30; const big = Math.max(0, Math.floor((whole - 6) / 3)); const small = whole - big * 3; await js(`(async () => { for (let i = 0; i < ${big + small}; i += 1) { K.safe(); if (K.hold) K.hold(); window.__step(i < ${big} ? 50 : 1000/60); if (i % 8 === 7) await K.idle(); } return true; })()`); }
    say(`${scene.name} settled ${JSON.stringify(await js(`window.__verdict()`))}`);
    const size = scene.size ?? 340;
    for (const beat of scene.beats) {
      const dir = `${out}/${scene.name}-${beat.name}`;
      mkdirSync(dir, { recursive: true });
      if (beat.js !== undefined) await js(`(() => { ${beat.js}; return true; })()`);
      const every = beat.every ?? 1;
      const count = Math.ceil(beat.frames / every);
      const wide = scene.wide === true;
      const cols = Math.min(wide ? 3 : 8, count);
      const cell = wide ? 860 : (scene.cell ?? 300);
      await js(`K.sheetOpen(${count}, ${cols}, ${cell}, ${wide ? 'null' : size}); true`);
      const CHUNK = 24;
      for (let f = 0; f < beat.frames; f += CHUNK) {
        await js(`(async () => { for (let f = ${f}; f < ${Math.min(beat.frames, f + CHUNK)}; f += 1) { await K.idle(); K.safe(); if (K.hold) K.hold(); window.__step(1000/60); if (f % ${every} !== 0 && !K.sheet.late) continue; const m = (${scene.follow}); K.sheetAdd(m ? (m.pos ?? m) : null, ${scene.lift ?? 1}); } return true; })()`);
      }
      const data = await js(`K.sheetClose()`) as string;
      writeFileSync(`${out}/${scene.name}-${beat.name}.jpg`, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
      const shots = { length: count };
      const singles = await js(`K.singles()`) as string[];
      singles.forEach((one, i) => writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(one.slice(one.indexOf(',') + 1), 'base64')));
      const linked = Number(await js(`window.__links.length`));
      say(`${scene.name} ${beat.name}: ${shots.length} pictures, ${linked - links} new shader programs`);
      if (linked > links) say(`  late programs: ${await js(`JSON.stringify(window.__links.slice(${links}).map((p) => { const gl = K.canvas().getContext('webgl2'); return (gl.getAttachedShaders(p) || []).map((one) => { const text = gl.getShaderSource(one) || ''; return [(text.match(/#define (SHADER_NAME|SHADER_TYPE|NUM_[A-Z_]+ [1-9]\\d*|USE_[A-Z_]+)[^\\n]*/g) || []).map((d) => d.slice(8)).join(' ').slice(0, 420), [...new Set(text.match(/uniform \\w+ (u[A-Z]\\w*)/g) || [])].map((u) => u.split(' ')[2]).join(' ').slice(0, 300)]; }); }))`)}`);
      links = linked;
    }
    await js(`K.hold = null, K.look = null, K.keep = [], K.bare = false, true`);
  }
  };
  for (let i = 1; i < Number(process.env['BOOTS'] ?? 1); i += 1) await boot();
  await boot();
  links = Number(await js(`window.__links.length`));
  say(`programs linked by the time play starts: ${links}`);
  say(`ready ${await js(`JSON.stringify({ canvas: [K.canvas().width, K.canvas().height], view: [innerWidth, innerHeight] })`)}`);
  for (const file of planFiles) {
    if ((Date.now() - t0) / 1000 > limit - 12) { say(`left for the next turn: ${file}`); continue; }
    await run(JSON.parse(readFileSync(file, 'utf8')) as Plan, outDir);
  }
  say(`VERDICT ${JSON.stringify(await js(`window.__verdict()`))}`);
  ws.close();
} finally { await stop(); }
process.exit(0);
