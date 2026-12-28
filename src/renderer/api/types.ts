/**
 * Strict domain & Gateway wire TypeScript contracts barrel mirroring `heterarchy-gateway`.
 *
 * Concrete domain contracts live in `./types/*` so sibling type modules remain cycle-free.
 */

export * from './types/primitives';
export * from './types/dagRunEntities';
export * from './types/forge';
export * from './types/orchestration';
export * from './types/consoleChat';
export * from './types/mcpReceipt';
export * from './types/mcpCliSync';
export * from './types/cliAndSettings';
export * from './types/discussion';
export * from './types/notifications';
export type * from './dagConvergenceTypes';
export type * from './dagRunDriverTypes';
export type * from './scheduledTypes';
export type * from './wave2ConsoleTypes';
