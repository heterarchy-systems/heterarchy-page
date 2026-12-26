import type { DagRunTerminalDisposition } from '../../api/types';
import { finalizeAutonomousNativeCard } from '../../api/dagRunLiveSyncHelpers';
import type { ChatOrchestrationCardView } from '../types/uiModels';
import { notifyExecutionOutcome } from './executionNotifications';

/**
 * Settles the card when a composer DAG run ends and raises the matching notification. Without a driver
 * disposition only an observed server settlement counts as delivered; anything else is on hold. Aborted runs
 * stay untouched and silent.
 */
export function finalizeNativeCardAndNotify(params: {
  readonly nativeCard: ChatOrchestrationCardView | undefined;
  readonly aborted: boolean;
  readonly observedDisposition: DagRunTerminalDisposition | null;
  readonly settledStateSeen: boolean;
  readonly title: string;
  readonly threadId: string;
}): ChatOrchestrationCardView | undefined {
  if (params.aborted) {
    return undefined;
  }
  const disposition: DagRunTerminalDisposition =
    params.observedDisposition ??
    (params.settledStateSeen || params.nativeCard?.state === 'COMPLETED'
      ? 'DELIVERED'
      : 'HOLD_UNRESOLVED');
  const finalizedCard = finalizeAutonomousNativeCard(params.nativeCard, disposition);
  notifyExecutionOutcome({
    disposition,
    title: params.title,
    targetThreadId: params.threadId,
    runId: finalizedCard?.runId ?? params.nativeCard?.runId ?? null,
  });
  return finalizedCard;
}
