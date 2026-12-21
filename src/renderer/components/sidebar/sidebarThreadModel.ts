import type { ThreadSummary } from '../types/uiModels';

export interface GroupedThreadRow {
  readonly thread: ThreadSummary;
  readonly isBranchChild: boolean;
  readonly depth: number;
  readonly isLastSibling: boolean;
}

export function isExecutionThread(thread: ThreadSummary): boolean {
  return thread.kind === 'execution' || thread.executionMode !== undefined;
}
