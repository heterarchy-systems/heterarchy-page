import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../icons/MonolineIcons';
import { TW_CARD } from '../../styles/twTokens';
import type { CodeDiffFileView, DagRunView } from '../types/uiModels';

export interface CodeChangesTabProps {
  readonly files: readonly CodeDiffFileView[];
  readonly selectedFilePath: string | null;
  readonly dagRun: DagRunView | null;
  readonly branchLabel: string;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onSelectFile: (filePath: string) => void;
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

function changeBadgeClass(kind: CodeDiffFileView['changeKind']): string {
  switch (kind) {
    case 'added':
      return 'text-[var(--success)]';
    case 'deleted':
      return 'text-[var(--error)]';
    case 'modified':
      return 'text-[var(--link)]';
  }
}

function changeBadgeLetter(kind: CodeDiffFileView['changeKind']): string {
  switch (kind) {
    case 'added':
      return 'A';
    case 'deleted':
      return 'D';
    case 'modified':
      return 'M';
  }
}

function diffLineClass(kind: CodeDiffFileView['lines'][number]['kind']): string {
  switch (kind) {
    case 'added':
      return 'text-[var(--success)] bg-[var(--success-soft)]/60 px-1.5 rounded';
    case 'removed':
      return 'text-[var(--error)] bg-[var(--error-soft)]/60 px-1.5 rounded';
    case 'hunk':
      return 'text-[var(--link)] px-1.5';
    default:
      return 'text-[var(--muted-foreground)] px-1.5';
  }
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
  const settlementId = dagRun?.settlementId ?? null;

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
          {settlementId !== null ? (
            <span className="font-mono text-[var(--success)] shrink-0">
              {t('codeChanges.settledFiles', {
                id: settlementId.slice(0, 10),
                count: dagRun?.settledFileCount ?? 0,
              })}
            </span>
          ) : null}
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
  const outboxSequence = dagRun?.outboxSequence ?? null;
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
        {outboxSequence !== null ? (
          <span className="text-[var(--success)] tabular-nums">Outbox #{outboxSequence}</span>
        ) : null}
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

function DiffFileList({
  files,
  activeFilePath,
  onSelectFile,
}: {
  readonly files: readonly CodeDiffFileView[];
  readonly activeFilePath: string | undefined;
  readonly onSelectFile: (filePath: string) => void;
}): ReactElement {
  return (
    <div className="space-y-1">
      {files.map((file) => {
        const selected = activeFilePath === file.filePath;
        return (
          <button
            key={file.filePath}
            type="button"
            onClick={() => {
              onSelectFile(file.filePath);
            }}
            className={
              selected
                ? 'w-full text-left px-2.5 py-1.5 rounded-xl bg-[var(--secondary)] font-mono text-xs flex items-center justify-between gap-2'
                : 'w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[var(--secondary)] font-mono text-xs flex items-center justify-between gap-2'
            }
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span className={`font-semibold shrink-0 ${changeBadgeClass(file.changeKind)}`}>
                {changeBadgeLetter(file.changeKind)}
              </span>
              <span className="truncate text-[var(--foreground)]">{file.filePath}</span>
            </span>
            <span className="tabular-nums text-[11px] shrink-0">
              <span className="text-[var(--success)]">+{file.addedLines}</span>{' '}
              <span className="text-[var(--error)]">-{file.deletedLines}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DiffFileViewer({ file }: { readonly file: CodeDiffFileView }): ReactElement {
  return (
    <div className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden font-mono text-[11px]">
      <div className="px-3 py-1.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-[var(--foreground)]">
        <span className="truncate">{file.filePath}</span>
        <span className="text-[var(--muted-foreground)] shrink-0">
          +{file.addedLines} -{file.deletedLines}
        </span>
      </div>
      <div className="p-2.5 space-y-0.5 overflow-x-auto">
        {file.lines.map((line, index) => (
          <div
            key={`${file.filePath}:${String(index)}`}
            className={`whitespace-pre ${diffLineClass(line.kind)}`}
          >
            {line.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tab 2: File diff viewer + explicit 2-step Converge Candidate -> Forge Settle gate. */
export function CodeChangesTab({
  files,
  selectedFilePath,
  dagRun,
  branchLabel,
  mutationsLocked,
  isConverging,
  isSettling,
  gateError,
  onSelectFile,
  onConvergeCandidate,
  onForgeSettle,
}: CodeChangesTabProps): ReactElement {
  const { t } = useTranslation();
  const totalAdded = files.reduce((acc, f) => acc + f.addedLines, 0);
  const totalDeleted = files.reduce((acc, f) => acc + f.deletedLines, 0);
  const activeFile = files.find((f) => f.filePath === selectedFilePath) ?? files.at(0);

  return (
    <div className="p-4 space-y-3.5 overflow-y-auto codex-scroll">
      <div className="flex items-center justify-between gap-2 text-xs font-mono">
        <span className="text-[var(--muted-foreground)] truncate">{branchLabel}</span>
        <span className="tabular-nums shrink-0">
          <span className="text-[var(--success)]">+{totalAdded}</span>{' '}
          <span className="text-[var(--error)]">-{totalDeleted}</span>
        </span>
      </div>

      <SettlementGateCard
        dagRun={dagRun}
        mutationsLocked={mutationsLocked}
        isConverging={isConverging}
        isSettling={isSettling}
        gateError={gateError}
        onConvergeCandidate={onConvergeCandidate}
        onForgeSettle={onForgeSettle}
      />

      {files.length === 0 ? (
        <div className="p-4 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-xs text-[var(--muted-foreground)] text-center">
          {t('codeChanges.empty')}
        </div>
      ) : (
        <div className="space-y-2.5">
          <DiffFileList
            files={files}
            activeFilePath={activeFile?.filePath}
            onSelectFile={onSelectFile}
          />
          {activeFile !== undefined ? <DiffFileViewer file={activeFile} /> : null}
        </div>
      )}
    </div>
  );
}
