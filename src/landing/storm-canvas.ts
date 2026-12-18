export interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  phase: number;
  hue: 'ember' | 'gold' | 'spark' | 'storm';
}

export interface EmberField {
  width: number;
  height: number;
  particles: EmberParticle[];
  pointerX: number;
  pointerY: number;
  targetPointerX: number;
  targetPointerY: number;
  pointerActive: boolean;
  time: number;
}

export const STORM_CANVAS = {
  desktopCount: 54,
  mobileCount: 24,
  maxParticles: 96,
  mobileBreakpoint: 760,
  maxDpr: 2,
  pointerTrailCooldownMs: 40,
  gridStep: 32,
} as const;

const HUE_RGB: Readonly<Record<EmberParticle['hue'], readonly [number, number, number]>> = {
  storm: [245, 226, 200],
  gold: [255, 214, 170],
  ember: [232, 171, 127],
  spark: [255, 193, 146],
};

function pickHue(rng: () => number): EmberParticle['hue'] {
  const roll: number = rng();
  if (roll < 0.52) return 'storm';
  if (roll < 0.82) return 'gold';
  if (roll < 0.94) return 'ember';
  return 'spark';
}

export function spawnParticle(width: number, height: number, rng: () => number, scattered: boolean): EmberParticle {
  const x: number = width * rng();
  const y: number = scattered ? height * rng() : height + 8 + rng() * 64;
  const maxLife: number = 4.6 + rng() * 6.2;
  return {
    x,
    y,
    vx: (rng() - 0.5) * 10,
    vy: -(10 + rng() * 20),
    size: 1.4 + rng() * 1.6,
    alpha: 0.16 + rng() * 0.42,
    life: scattered ? rng() * maxLife : 0,
    maxLife,
    phase: rng() * Math.PI * 2,
    hue: pickHue(rng),
  };
}

export function createEmberField(width: number, height: number, count: number, rng: () => number = Math.random): EmberField {
  const safeW: number = Math.max(1, width);
  const safeH: number = Math.max(1, height);
  const particles: EmberParticle[] = [];
  for (let i: number = 0; i < count; i += 1) {
    particles.push(spawnParticle(safeW, safeH, rng, true));
  }
  return {
    width: safeW,
    height: safeH,
    particles,
    pointerX: 0.58,
    pointerY: 0.44,
    targetPointerX: 0.58,
    targetPointerY: 0.44,
    pointerActive: false,
    time: 0,
  };
}

export function seedPointerEmbers(field: EmberField, clientNormX: number, clientNormY: number, rng: () => number = Math.random): void {
  const x: number = clientNormX * field.width;
  const y: number = clientNormY * field.height;
  for (let i: number = 0; i < 2; i += 1) {
    if (field.particles.length >= STORM_CANVAS.maxParticles) break;
    field.particles.push({
      x: x + (rng() - 0.5) * 16,
      y: y + (rng() - 0.5) * 12,
      vx: (rng() - 0.5) * 20,
      vy: -(16 + rng() * 26),
      size: 1.5 + rng() * 1.4,
      alpha: 0.36 + rng() * 0.32,
      life: 0,
      maxLife: 1.2 + rng() * 1.2,
      phase: rng() * Math.PI * 2,
      hue: rng() < 0.65 ? 'storm' : 'spark',
    });
  }
}

export function stepEmberField(field: EmberField, dtSec: number, baseCount: number, rng: () => number = Math.random): void {
  const dt: number = Math.min(0.05, Math.max(0, dtSec));
  field.time += dt;
  const smooth: number = Math.min(1, dt * 4.2);
  field.pointerX += (field.targetPointerX - field.pointerX) * smooth;
  field.pointerY += (field.targetPointerY - field.pointerY) * smooth;

  let write: number = 0;
  for (let i: number = 0; i < field.particles.length; i += 1) {
    const p: EmberParticle | undefined = field.particles[i];
    if (p === undefined) continue;
    p.life += dt;
    const sway: number = Math.sin(field.time * 0.95 + p.phase) * 8;
    p.x += (p.vx + sway) * dt;
    p.y += p.vy * dt;
    const expired: boolean = p.life >= p.maxLife || p.y < -20 || p.x < -30 || p.x > field.width + 30;
    if (expired) {
      if (write < baseCount) {
        field.particles[write] = spawnParticle(field.width, field.height, rng, false);
        write += 1;
      }
      continue;
    }
    field.particles[write] = p;
    write += 1;
  }
  field.particles.length = write;
  while (field.particles.length < baseCount) {
    field.particles.push(spawnParticle(field.width, field.height, rng, false));
  }
}

function buildDotGridLayer(width: number, height: number, dpr: number): HTMLCanvasElement | null {
  const layer: HTMLCanvasElement = document.createElement('canvas');
  layer.width = Math.round(width * dpr);
  layer.height = Math.round(height * dpr);
  const gctx: CanvasRenderingContext2D | null = layer.getContext('2d');
  if (gctx === null) return null;
  gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const step: number = STORM_CANVAS.gridStep;
  const cx: number = width * 0.56;
  const cy: number = height * 0.48;
  const maxDist: number = Math.hypot(width * 0.62, height * 0.62);
  for (let y: number = step * 0.5; y < height; y += step) {
    for (let x: number = step * 0.5; x < width; x += step) {
      const dist: number = Math.hypot(x - cx, y - cy);
      const falloff: number = Math.max(0, 1 - dist / maxDist);
      if (falloff <= 0.08) continue;
      const dotAlpha: number = 0.042 * falloff * falloff;
      gctx.fillStyle = `rgba(232, 214, 190, ${dotAlpha.toFixed(3)})`;
      gctx.fillRect(Math.round(x), Math.round(y), 1.5, 1.5);
    }
  }
  return layer;
}

interface Orbit {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

function measureOrbit(host: HTMLElement): Orbit | null {
  const copy: HTMLElement | null = host.querySelector('.hero-body');
  if (copy === null) return null;
  const box: DOMRect = copy.getBoundingClientRect();
  const bounds: DOMRect = host.getBoundingClientRect();
  const mobile: boolean = bounds.width <= 860;
  return {
    x: box.left - bounds.left + box.width * (mobile ? 0.5 : 0.32),
    y: box.top - bounds.top + box.height * 0.5,
    rx: box.width * (mobile ? 0.63 : 0.7),
    ry: box.height * 0.68,
  };
}

function drawDial(ctx: CanvasRenderingContext2D, orbit: Orbit, time: number): void {
  ctx.save();
  ctx.translate(orbit.x, orbit.y);
  const turn: number = Math.PI * 2;
  for (let i: number = 0; i < 120; i += 1) {
    const angle: number = turn * (i / 120 + time / 180);
    const shimmer: number = 0.5 + Math.sin(angle * 3 - time * 0.4) * 0.5;
    const length: number = i % 10 === 0 ? 11 : 3;
    const x: number = Math.cos(angle);
    const y: number = Math.sin(angle);
    ctx.strokeStyle = 'rgba(255, 207, 143, 0.48)';
    ctx.globalAlpha = shimmer * shimmer;
    ctx.beginPath();
    ctx.moveTo(orbit.rx * x, orbit.ry * y);
    ctx.lineTo((orbit.rx + length) * x, (orbit.ry + length) * y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFrame(ctx: CanvasRenderingContext2D, field: EmberField, dotLayer: HTMLCanvasElement | null, orbit: Orbit | null): void {
  const { width: w, height: h, time } = field;
  ctx.clearRect(0, 0, w, h);
  if (orbit !== null) drawDial(ctx, orbit, time);

  const px: number = (field.pointerX - 0.5) * 18;
  const py: number = (field.pointerY - 0.5) * 12;

  if (dotLayer !== null) {
    ctx.drawImage(dotLayer, px * 0.14, py * 0.14, w, h);
  }

  if (field.pointerActive) {
    const step: number = STORM_CANVAS.gridStep;
    const mx: number = field.pointerX * w;
    const my: number = field.pointerY * h;
    const radius: number = 148;
    const startX: number = Math.max(step * 0.5, Math.floor((mx - radius) / step) * step + step * 0.5);
    const endX: number = Math.min(w, mx + radius);
    const startY: number = Math.max(step * 0.5, Math.floor((my - radius) / step) * step + step * 0.5);
    const endY: number = Math.min(h, my + radius);
    for (let y: number = startY; y <= endY; y += step) {
      for (let x: number = startX; x <= endX; x += step) {
        const gx: number = x + px * 0.14;
        const gy: number = y + py * 0.14;
        const pd: number = Math.hypot(gx - mx, gy - my);
        if (pd >= radius) continue;
        const glow: number = (1 - pd / radius) * 0.13;
        ctx.fillStyle = `rgba(232, 214, 190, ${glow.toFixed(3)})`;
        ctx.fillRect(Math.round(gx), Math.round(gy), 1.5, 1.5);
      }
    }
  }

  for (let i: number = 0; i < field.particles.length; i += 1) {
    const p: EmberParticle | undefined = field.particles[i];
    if (p === undefined) continue;
    const progress: number = p.life / p.maxLife;
    const fadeIn: number = Math.min(1, progress * 5);
    const fadeOut: number = Math.max(0, 1 - Math.pow(progress, 2.2));
    const twinkle: number = 0.72 + Math.sin(time * 2.2 + p.phase) * 0.28;
    const alpha: number = p.alpha * fadeIn * fadeOut * twinkle;
    if (alpha <= 0.015) continue;

    const [r, g, b] = HUE_RGB[p.hue];
    const drawX: number = p.x + px * (0.2 + p.size * 0.08);
    const drawY: number = p.y + py * (0.16 + p.size * 0.06);
    const side: number = Math.max(1.5, Math.round(p.size * 1.15));

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    const ray: number = side * (1.6 + Math.sin(time + p.phase));
    ctx.beginPath();
    ctx.moveTo(drawX - ray, drawY + side);
    ctx.lineTo(drawX, drawY - side * 0.6);
    ctx.lineTo(drawX + ray, drawY - side);
    ctx.lineTo(drawX, drawY + side * 0.6);
    ctx.fill();
  }
}

export function mountStormCanvas(canvas: HTMLCanvasElement, host: HTMLElement): () => void {
  const ctx: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (ctx === null) return (): void => undefined;

  const reducedMotion: boolean = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer: boolean = window.matchMedia('(pointer: fine)').matches;

  let width: number = Math.max(1, host.clientWidth);
  let height: number = Math.max(1, host.clientHeight);
  let baseCount: number = width <= STORM_CANVAS.mobileBreakpoint ? STORM_CANVAS.mobileCount : STORM_CANVAS.desktopCount;
  let orbit: Orbit | null = null;
  let dotLayer: HTMLCanvasElement | null = null;
  const field: EmberField = createEmberField(width, height, baseCount);

  const resize = (): void => {
    const nextW: number = Math.max(1, host.clientWidth);
    const nextH: number = Math.max(1, host.clientHeight);
    const rawDpr: number = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const dpr: number = Math.min(rawDpr, STORM_CANVAS.maxDpr);
    width = nextW;
    height = nextH;
    field.width = width;
    field.height = height;
    baseCount = width <= STORM_CANVAS.mobileBreakpoint ? STORM_CANVAS.mobileCount : STORM_CANVAS.desktopCount;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    orbit = measureOrbit(host);
    dotLayer = buildDotGridLayer(width, height, dpr);
    if (reducedMotion) drawFrame(ctx, field, dotLayer, orbit);
  };

  resize();
  drawFrame(ctx, field, dotLayer, orbit);
  const ro: ResizeObserver = new ResizeObserver(resize);
  ro.observe(host);
  const copy: HTMLElement | null = host.querySelector('.hero-body');
  if (copy !== null) ro.observe(copy);
  if (reducedMotion) return (): void => ro.disconnect();

  let onScreen: boolean = true;
  let rafId: number = 0;
  let lastTime: number = 0;
  let lastSeedAt: number = 0;

  const tick = (now: number): void => {
    rafId = 0;
    if (!onScreen || document.hidden) return;
    const dt: number = lastTime > 0 ? (now - lastTime) / 1000 : 1 / 60;
    lastTime = now;
    stepEmberField(field, dt, baseCount);
    drawFrame(ctx, field, dotLayer, orbit);
    rafId = window.requestAnimationFrame(tick);
  };

  const sync = (): void => {
    if (onScreen && !document.hidden) {
      if (rafId === 0) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    } else if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!finePointer) return;
    const rect: DOMRect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx: number = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const ny: number = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    field.targetPointerX = nx;
    field.targetPointerY = ny;
    field.pointerActive = true;
    const now: number = performance.now();
    if (now - lastSeedAt >= STORM_CANVAS.pointerTrailCooldownMs) {
      lastSeedAt = now;
      seedPointerEmbers(field, nx, ny);
    }
  };

  const onPointerLeave = (): void => {
    field.pointerActive = false;
    field.targetPointerX = 0.58;
    field.targetPointerY = 0.44;
  };

  const io: IntersectionObserver = new IntersectionObserver((entries: IntersectionObserverEntry[]): void => {
    onScreen = entries.some((entry: IntersectionObserverEntry): boolean => entry.isIntersecting);
    sync();
  });
  io.observe(host);

  document.addEventListener('visibilitychange', sync);
  host.addEventListener('pointermove', onPointerMove, { passive: true });
  host.addEventListener('pointerleave', onPointerLeave, { passive: true });
  sync();

  return (): void => {
    if (rafId !== 0) window.cancelAnimationFrame(rafId);
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', sync);
    host.removeEventListener('pointermove', onPointerMove);
    host.removeEventListener('pointerleave', onPointerLeave);
  };
}
