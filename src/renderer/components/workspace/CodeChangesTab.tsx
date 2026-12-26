import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../icons/MonolineIcons';
import { TW_CARD } from '../../styles/twTokens';
import type { DagRunView } from '../types/uiModels';

export interface CodeChangesTabProps {
  readonly dagRun: DagRunView | null;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onConvergeCandidate: () => Promise<void>;
  readonly onForgeSettle: () => Promise<void>;
}

interface SettlementGateState {
  readonly acceptedCount: number;
  readonly requiredQuorum: number;
  readonly quorumMet: boolean;
  readonly isCandidateReady: boolean;
  readonly isSettled: boolean;
  readonly canConverge: boolean;
  readonly canSettle: boolean;
}

function computeSettlementGateState(
  dagRun: DagRunView | null,
  mutationsLocked: boolean,
  isConverging: boolean,
  isSettling: boolean,
): SettlementGateState {
  const acceptedCount = dagRun?.verdicts.filter((v) => v.outcome === 'ACCEPTED').length ?? 0;
  const requiredQuorum = dagRun?.requiredVerifierQuorum ?? 1;
  const quorumMet = dagRun !== null && acceptedCount >= requiredQuorum;
  const isCandidateReady = dagRun?.state === 'CANDIDATE_READY';
  const isSettled = dagRun?.state === 'SETTLED';
  const isActiveRun = dagRun !== null && (dagRun.state === 'ACTIVE' || dagRun.state === 'CONVERGING');

  return {
    acceptedCount,
    requiredQuorum,
    quorumMet,
    isCandidateReady,
    isSettled,
    canConverge: isActiveRun && !mutationsLocked && !isConverging,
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
  isConverging,
  isSettling,
  gateError,
  onConvergeCandidate,
  onForgeSettle,
}: {
  readonly dagRun: DagRunView | null;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onConvergeCandidate: () => Promise<void>;
  readonly onForgeSettle: () => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const gate = computeSettlementGateState(dagRun, mutationsLocked, isConverging, isSettling);
  const convergeLabel = isConverging
    ? t('codeChanges.converging')
    : gate.isCandidateReady || gate.isSettled
      ? '1. CANDIDATE_READY'
      : t('codeChanges.converge');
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

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!gate.canConverge}
          title={t('codeChanges.stage1Title')}
          onClick={() => void onConvergeCandidate()}
          className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150"
        >
          {convergeLabel}
        </button>
        <button
          type="button"
          disabled={!gate.canSettle}
          title={t('codeChanges.stage2Title')}
          onClick={() => void onForgeSettle()}
          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-40 hover:opacity-90 transition-opacity duration-150"
        >
          {gate.isSettled ? <CheckIcon className="w-3.5 h-3.5" /> : null}
          <span>{settleLabel}</span>
        </button>
      </div>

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

/** Tab 2: explicit 2-step Converge Candidate -> Settle gate. */
export function CodeChangesTab({
  dagRun,
  mutationsLocked,
  isConverging,
  isSettling,
  gateError,
  onConvergeCandidate,
  onForgeSettle,
}: CodeChangesTabProps): ReactElement {
  return (
    <div className="p-4 space-y-3.5 overflow-y-auto codex-scroll">
      <SettlementGateCard
        dagRun={dagRun}
        mutationsLocked={mutationsLocked}
        isConverging={isConverging}
        isSettling={isSettling}
        gateError={gateError}
        onConvergeCandidate={onConvergeCandidate}
        onForgeSettle={onForgeSettle}
      />
    </div>
  );
}
