import type { DagRunTerminalDisposition } from '../../api/types';
import { finalizeAutonomousNativeCard } from '../../api/dagRunLiveSyncHelpers';
import type { ChatOrchestrationCardView } from '../types/uiModels';
import { notifyExecutionOutcome } from './executionNotifications';

/**
 * Settles the live native card at the end of a composer DAG run and raises the matching
 * notification. Without an explicit driver disposition, only an observed server settlement (or
 * a fan-out card already completed by member outcomes) counts as delivered; otherwise
 * the run is reported on hold. Aborted runs keep their card untouched and stay silent.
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
