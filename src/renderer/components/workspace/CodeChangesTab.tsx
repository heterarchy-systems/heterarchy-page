import type { ReactElement } from 'react';
import { CheckIcon } from '../icons/MonolineIcons';
import { TW_CARD } from '../../styles/twTokens';
import type { CodeDiffFileView, SwarmRunView } from '../types/uiModels';

export interface CodeChangesTabProps {
  readonly files: readonly CodeDiffFileView[];
  readonly selectedFilePath: string | null;
  readonly swarm: SwarmRunView | null;
  readonly branchLabel: string;
  readonly mutationsLocked: boolean;
  readonly isConverging: boolean;
  readonly isSettling: boolean;
  readonly gateError: string | null;
  readonly onSelectFile: (filePath: string) => void;
  readonly onConvergeCandidate: () => Promise<void>;
  readonly onForgeSettle: () => Promise<void>;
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

/** Tab 3: File diff viewer + explicit 2-step Converge Candidate -> Forge Settle gate. */
export function CodeChangesTab({
  files,
  selectedFilePath,
  swarm,
  branchLabel,
  mutationsLocked,
  isConverging,
  isSettling,
  gateError,
  onSelectFile,
  onConvergeCandidate,
  onForgeSettle,
}: CodeChangesTabProps): ReactElement {
  const totalAdded = files.reduce((acc, f) => acc + f.addedLines, 0);
  const totalDeleted = files.reduce((acc, f) => acc + f.deletedLines, 0);
  const activeFile = files.find((f) => f.filePath === selectedFilePath) ?? files.at(0);

  const acceptedCount = swarm?.verdicts.filter((v) => v.outcome === 'ACCEPTED').length ?? 0;
  const requiredQuorum = swarm?.requiredVerifierQuorum ?? 1;
  const quorumMet = swarm !== null && acceptedCount >= requiredQuorum;
  const isCandidateReady = swarm?.state === 'CANDIDATE_READY';
  const isSettled = swarm?.state === 'SETTLED';

  const canConverge =
    swarm !== null &&
    !mutationsLocked &&
    !isConverging &&
    !isSettled &&
    !isCandidateReady &&
    swarm.state !== 'ABORTED';

  const canSettle =
    swarm !== null &&
    !mutationsLocked &&
    !isSettling &&
    isCandidateReady &&
    quorumMet;

  return (
    <div className="p-4 space-y-3.5 overflow-y-auto codex-scroll">
      <div className="flex items-center justify-between gap-2 text-xs font-mono">
        <span className="text-[var(--muted-foreground)] truncate">{branchLabel}</span>
        <span className="tabular-nums shrink-0">
          <span className="text-[var(--success)]">+{totalAdded}</span>{' '}
          <span className="text-[var(--error)]">-{totalDeleted}</span>
        </span>
      </div>

      {/* Explicit 2-Stage East-West Convergence / Settlement Gate */}
      <div
        data-testid="settlement-gate-card"
        className={`${TW_CARD} p-3 space-y-2.5`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[var(--foreground)]">2-Stage East-West Settlement Gate</span>
          <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--foreground)]">
            {swarm !== null ? swarm.state : 'NO_SWARM'}
          </span>
        </div>

        <div className="text-[11px] font-mono text-[var(--muted-foreground)] flex items-center justify-between gap-2">
          <span className={quorumMet ? 'text-[var(--success)] tabular-nums' : 'tabular-nums'}>
            Quorum: {acceptedCount}/{requiredQuorum} ACCEPTED
          </span>
          {swarm?.outboxSequence !== null && swarm?.outboxSequence !== undefined ? (
            <span className="text-[var(--success)] tabular-nums">Outbox #{swarm.outboxSequence}</span>
          ) : null}
        </div>

        <div data-testid="settlement-gate-stages" className="space-y-1.5">
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2 space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--foreground)]">
                1. Candidate Converge (3-Way Worktree Merge)
              </span>
              {swarm?.convergedCommitOid !== null && swarm?.convergedCommitOid !== undefined ? (
                <span className="font-mono text-[var(--link)] shrink-0">
                  {swarm.convergedCommitOid.slice(0, 10)}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
              격리 워크트리 변경분을 병합해 CANDIDATE_READY 커밋 및 diff 다이제스트를 생성합니다.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2 space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--foreground)]">
                2. Forge Settle (Atomic Preimage CAS &amp; Outbox Commit)
              </span>
              {swarm?.settlementId !== null && swarm?.settlementId !== undefined ? (
                <span className="font-mono text-[var(--success)] shrink-0">
                  {`${swarm.settlementId.slice(0, 10)} · ${String(swarm.settledFileCount ?? 0)} files`}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] leading-snug">
              Verifier Quorum 충족 후 Preimage BLAKE3 CAS 검증 및 Forge Outbox 원자적 정산을 확정합니다.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!canConverge}
            title="1. Candidate Converge (3-Way Worktree Merge)"
            onClick={() => void onConvergeCandidate()}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150"
          >
            {isConverging
              ? 'Converging...'
              : isCandidateReady || isSettled
                ? '1. CANDIDATE_READY'
                : '1. Converge Candidate'}
          </button>

          <button
            type="button"
            disabled={!canSettle}
            title="2. Forge Settle (Atomic Preimage CAS & Outbox Commit)"
            onClick={() => void onForgeSettle()}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-40 hover:opacity-90 transition-opacity duration-150"
          >
            {isSettled ? <CheckIcon className="w-3.5 h-3.5" /> : null}
            <span>
              {isSettling ? 'Settling...' : isSettled ? '2. SETTLED' : '2. Forge Settle'}
            </span>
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

      {files.length === 0 ? (
        <div className="p-4 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-xs text-[var(--muted-foreground)] text-center">
          No candidate file changes recorded yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="space-y-1">
            {files.map((file) => {
              const selected = activeFile?.filePath === file.filePath;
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

          {activeFile !== undefined ? (
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] overflow-hidden font-mono text-[11px]">
              <div className="px-3 py-1.5 border-b border-[var(--card-border)] bg-[var(--sidebar)] flex items-center justify-between text-[var(--foreground)]">
                <span className="truncate">{activeFile.filePath}</span>
                <span className="text-[var(--muted-foreground)] shrink-0">
                  +{activeFile.addedLines} -{activeFile.deletedLines}
                </span>
              </div>
              <div className="p-2.5 space-y-0.5 overflow-x-auto">
                {activeFile.lines.map((line, index) => {
                  const lineClass =
                    line.kind === 'added'
                      ? 'text-[var(--success)] bg-[var(--success-soft)]/60 px-1.5 rounded'
                      : line.kind === 'removed'
                        ? 'text-[var(--error)] bg-[var(--error-soft)]/60 px-1.5 rounded'
                        : line.kind === 'hunk'
                          ? 'text-[var(--link)] px-1.5'
                          : 'text-[var(--muted-foreground)] px-1.5';
                  return (
                    <div
                      key={`${activeFile.filePath}:${String(index)}`}
                      className={`whitespace-pre ${lineClass}`}
                    >
                      {line.text}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
