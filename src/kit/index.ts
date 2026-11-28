/** The shared drawing & animation kit. Import from here in microgames. */
export * from './palette';
export * from './paper';
export * from './text';
export * from './tab';
export * from './otto';
export * from './props';
export * from './backdrop';
export * from './hud';
export * from './ui';
export { ease, lerp, clamp, invLerp, remap, smoothstep, damp, approach, pulse, phase, Spring, Spring2, Interp, dist } from '../engine/tween';
export type { Vec, Ease } from '../engine/tween';
export { Timeline } from '../engine/timeline';
export { W, H } from '../engine/stage';
export * from './sprite';
export * from './halo';
