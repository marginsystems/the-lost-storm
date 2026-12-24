import type { FenceContext, GpuQueue } from '../render/gpu-fence.ts';
import { createGpuQueue } from '../render/gpu-fence.ts';

export const LINK_READY = {
  extension: 'KHR_parallel_shader_compile',
  completionStatus: 0x91b1,
} as const;

export interface LinkContext extends FenceContext {
  getExtension(name: string): unknown;
  linkProgram(program: WebGLProgram): void;
  getProgramParameter(program: WebGLProgram, pname: number): unknown;
}

export type Linking = () => number;

interface Portion {
  readonly ticket: number;
  readonly links: number;
}

export function installLinkReady(context: LinkContext): Linking | null {
  if (context.isContextLost() || context.getExtension(LINK_READY.extension) !== null) return null;
  const links: GpuQueue = createGpuQueue(context);
  const standIn: { readonly COMPLETION_STATUS_KHR: number } = { COMPLETION_STATUS_KHR: LINK_READY.completionStatus };
  const extension: (name: string) => unknown = context.getExtension.bind(context);
  const link: (program: WebGLProgram) => void = context.linkProgram.bind(context);
  const parameter: (program: WebGLProgram, pname: number) => unknown = context.getProgramParameter.bind(context);
  context.getExtension = (name: string): unknown => (name === LINK_READY.extension ? standIn : extension(name));
  let unfenced: number = 0;
  const portions: Portion[] = [];
  const fence = (): void => {
    portions.push({ ticket: links.mark(), links: unfenced });
    unfenced = 0;
  };
  const waiting = (): number => {
    while (portions[0] !== undefined && links.finished(portions[0].ticket)) portions.shift();
    return portions.reduce((sum: number, portion: Portion): number => sum + portion.links, unfenced);
  };
  context.linkProgram = (program: WebGLProgram): void => {
    link(program);
    unfenced += 1;
    if (unfenced === 1) queueMicrotask(fence);
  };
  context.getProgramParameter = (program: WebGLProgram, pname: number): unknown => (pname === LINK_READY.completionStatus ? waiting() === 0 : parameter(program, pname));
  return waiting;
}
