export interface ContextGeneration {
  readonly value: number;
}

type Resource = 'Buffer' | 'Framebuffer' | 'Renderbuffer' | 'Texture' | 'VertexArray';
export type ResourceContext = Pick<WebGL2RenderingContext, `create${Resource}` | `delete${Resource}`> & { readonly canvas: EventTarget };

const generations: WeakMap<EventTarget, ContextGeneration> = new WeakMap<EventTarget, ContextGeneration>();
const protectedContexts: WeakSet<ResourceContext> = new WeakSet<ResourceContext>();

export function generationOf(canvas: EventTarget | undefined): ContextGeneration {
  if (canvas === undefined) return { value: 0 };
  const known: ContextGeneration | undefined = generations.get(canvas);
  if (known !== undefined) return known;
  let value: number = 0;
  const generation: ContextGeneration = { get value(): number { return value; } };
  generations.set(canvas, generation);
  canvas.addEventListener('webglcontextrestored', (): void => {
    value += 1;
  }, true);
  return generation;
}

export function protectRestoredContext(gl: ResourceContext): void {
  if (protectedContexts.has(gl)) return;
  protectedContexts.add(gl);
  const generation: ContextGeneration = generationOf(gl.canvas);
  const created: WeakMap<object, number> = new WeakMap<object, number>();
  const allocate = <T extends object | null>(make: () => T): (() => T) => (): T => {
    const handle: T = make.call(gl);
    if (handle !== null) created.set(handle, generation.value);
    return handle;
  };
  const release = <T extends object>(drop: (handle: T | null) => void): ((handle: T | null) => void) => (handle: T | null): void => {
    const owner: number | undefined = handle === null ? undefined : created.get(handle);
    if (owner === undefined || owner === generation.value) drop.call(gl, handle);
  };
  gl.createBuffer = allocate(gl.createBuffer);
  gl.deleteBuffer = release(gl.deleteBuffer);
  gl.createFramebuffer = allocate(gl.createFramebuffer);
  gl.deleteFramebuffer = release(gl.deleteFramebuffer);
  gl.createRenderbuffer = allocate(gl.createRenderbuffer);
  gl.deleteRenderbuffer = release(gl.deleteRenderbuffer);
  gl.createTexture = allocate(gl.createTexture);
  gl.deleteTexture = release(gl.deleteTexture);
  gl.createVertexArray = allocate(gl.createVertexArray);
  gl.deleteVertexArray = release(gl.deleteVertexArray);
}
