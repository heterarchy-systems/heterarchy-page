import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../icons/MonolineIcons';
import { TW_CARD } from '../../styles/twTokens';
import type { DagRunView } from '../types/uiModels';

export interface CodeChangesTabProps {
  readonly dagRun: DagRunView | null;
  readonly mutationsLocked: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onForgeSettle: () => Promise<void>;
}

interface SettlementGateState {
  readonly acceptedCount: number;
  readonly requiredQuorum: number;
  readonly quorumMet: boolean;
  readonly isSettled: boolean;
  readonly canSettle: boolean;
}

function computeSettlementGateState(
  dagRun: DagRunView | null,
  mutationsLocked: boolean,
  isSettling: boolean,
): SettlementGateState {
  const acceptedCount = dagRun?.verdicts.filter((v) => v.outcome === 'ACCEPTED').length ?? 0;
  const requiredQuorum = dagRun?.requiredVerifierQuorum ?? 1;
  const quorumMet = dagRun !== null && acceptedCount >= requiredQuorum;
  const isCandidateReady = dagRun?.state === 'CANDIDATE_READY';
  const isSettled = dagRun?.state === 'SETTLED';

  return {
    acceptedCount,
    requiredQuorum,
    quorumMet,
    isSettled,
    canSettle: dagRun !== null && !mutationsLocked && !isSettling && isCandidateReady && quorumMet,
  };
}

function SettlementGateStages({ dagRun }: { readonly dagRun: DagRunView | null }): ReactElement {
  const { t } = useTranslation();
  const convergedOid = dagRun?.convergedCommitOid ?? null;

  return (
    <div data-testid="settlement-gate-stages" className="space-y-1.5">
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2 space-y-0.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--foreground)]">{t('codeChanges.stage1Title')}</span>
          {convergedOid !== null ? (
            <span className="font-mono text-[var(--link)] shrink-0">{convergedOid.slice(0, 10)}</span>
          ) : null}
        </div>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
          {t('codeChanges.stage1Body')}
        </p>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2 space-y-0.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--foreground)]">{t('codeChanges.stage2Title')}</span>
        </div>
        <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
          {t('codeChanges.stage2Body')}
        </p>
      </div>
    </div>
  );
}

function SettlementGateCard({
  dagRun,
  mutationsLocked,
  isSettling,
  gateError,
  onForgeSettle,
}: {
  readonly dagRun: DagRunView | null;
  readonly mutationsLocked: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onForgeSettle: () => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const gate = computeSettlementGateState(dagRun, mutationsLocked, isSettling);
  const settleLabel = isSettling
    ? t('codeChanges.settling')
    : gate.isSettled
      ? '2. SETTLED'
      : t('codeChanges.settle');

  return (
    <div data-testid="settlement-gate-card" className={`${TW_CARD} p-3 space-y-2.5`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--foreground)]">{t('codeChanges.gateTitle')}</span>
        <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--foreground)]">
          {dagRun !== null ? dagRun.state : 'NO_DAG_RUN'}
        </span>
      </div>

      <div className="text-[11px] font-mono text-[var(--muted-foreground)] flex items-center justify-between gap-2">
        <span className={gate.quorumMet ? 'text-[var(--success)] tabular-nums' : 'tabular-nums'}>
          Quorum: {gate.acceptedCount}/{gate.requiredQuorum} ACCEPTED
        </span>
      </div>

      <SettlementGateStages dagRun={dagRun} />

      <button
        type="button"
        disabled={!gate.canSettle}
        title={t('codeChanges.stage2Title')}
        onClick={() => void onForgeSettle()}
        className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-40 hover:opacity-90 transition-opacity duration-150"
      >
        {gate.isSettled ? <CheckIcon className="w-3.5 h-3.5" /> : null}
        <span>{settleLabel}</span>
      </button>

      {gateError !== null ? (
        <div
          role="alert"
          className="px-2.5 py-1.5 rounded-lg bg-[var(--error-soft)] text-[11px] text-[var(--error)]"
        >
          {gateError}
        </div>
      ) : null}
    </div>
  );
}

/** Tab 2: the settle gate. The backend driver stages the candidate itself. */
export function CodeChangesTab({
  dagRun,
  mutationsLocked,
  isSettling,
  gateError,
  onForgeSettle,
}: CodeChangesTabProps): ReactElement {
  return (
    <div className="p-4 space-y-3.5 overflow-y-auto codex-scroll">
      <SettlementGateCard
        dagRun={dagRun}
        mutationsLocked={mutationsLocked}
        isSettling={isSettling}
        gateError={gateError}
        onForgeSettle={onForgeSettle}
      />
    </div>
  );
}
