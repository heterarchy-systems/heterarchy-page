import { useEffect, useRef } from 'react';
import { ownerDecisionElementId } from './governanceView';

/** Focuses `#owner-decision-{id}` once after a deep-linked governance panel finishes loading. */
export function useGovernanceFocusTarget(params: {
  readonly focusDecisionId: string | null | undefined;
  readonly focusNonce: number | undefined;
  readonly ready: boolean;
  readonly onConsumed?: (() => void) | undefined;
}): void {
  const { focusDecisionId, focusNonce, ready, onConsumed } = params;
  const consumedNonceRef = useRef(0);
  useEffect(() => {
    const decisionId = focusDecisionId ?? null;
    const nonce = focusNonce ?? 0;
    if (decisionId === null || nonce === 0 || !ready || consumedNonceRef.current === nonce) {
      return;
    }
    const element = document.getElementById(ownerDecisionElementId(decisionId));
    if (element === null) return;
    consumedNonceRef.current = nonce;
    const scrollIntoView: unknown = Reflect.get(element, 'scrollIntoView');
    if (typeof scrollIntoView === 'function') {
      Reflect.apply(scrollIntoView, element, [{ block: 'nearest' }]);
    }
    element.focus({ preventScroll: true });
    onConsumed?.();
  }, [focusDecisionId, focusNonce, ready, onConsumed]);
}
