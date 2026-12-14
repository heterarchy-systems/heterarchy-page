import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConvergenceRoundRecord,
  EdgeDispatchedPromptReceipt,
  StructuredHandoffPacket,
} from '../../../api/types';
import { CheckIcon, CopyIcon } from '../../icons/MonolineIcons';
import { computeSimpleLineDiff, type LineDiffEntry } from './hybridStudioModel';

function renderDiffLine(entry: LineDiffEntry, index: number): ReactElement {
  const toneClass =
    entry.kind === 'added'
      ? 'bg-[var(--success-soft)] text-[var(--foreground)]'
      : entry.kind === 'removed'
        ? 'bg-[var(--error-soft)] text-[var(--foreground)]'
        : 'text-[var(--muted-foreground)]';
  const prefix = entry.kind === 'added' ? '+ ' : entry.kind === 'removed' ? '- ' : '  ';
  return (
    <div
      key={`diff-line-${String(index)}`}
      className={`rounded-lg px-2.5 py-1 font-mono text-[11px] break-words ${toneClass}`}
    >
      {prefix}
      {entry.text}
    </div>
  );
}

export function StructuredHandoffPacketSection({
  packet,
}: {
  readonly packet: StructuredHandoffPacket;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-testid="node-prompt-structured-packet"
      className="divide-y divide-[var(--card-border)] rounded-2xl border border-[var(--card-border)] bg-[var(--card)] text-xs"
    >
      <div className="space-y-1.5 px-4 py-3">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.prompt.writeFilesTitle')}
        </h3>
        {packet.writeFiles.length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.prompt.writeFilesEmpty')}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {packet.writeFiles.map((filePath) => (
              <code
                key={filePath}
                className="rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
              >
                {filePath}
              </code>
            ))}
          </div>
        )}
      </div>

      {packet.acceptanceCriteria.length > 0 ? (
        <div className="space-y-1.5 px-4 py-3">
          <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('dag.prompt.acceptanceCriteriaTitle')}
          </h3>
          <ul className="space-y-1 text-[11px] text-[var(--foreground)]">
            {packet.acceptanceCriteria.map((criterion) => (
              <li key={criterion.id} className="flex items-start gap-2">
                <code className="shrink-0 rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                  {criterion.id}
                </code>
                <span className="leading-relaxed">{criterion.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {packet.contextPackIds.length > 0 ? (
        <div className="space-y-1.5 px-4 py-3">
          <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
            {t('dag.prompt.contextPacksTitle')}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {packet.contextPackIds.map((packId) => (
              <span
                key={packId}
                className="rounded-full bg-[var(--link-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--link)]"
              >
                {packId}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {packet.rejectionFeedback.length > 0 ? (
        <div className="space-y-1.5 px-4 py-3">
          <h3 className="text-[11px] font-semibold text-[var(--warning)]">
            {t('dag.prompt.rejectionFeedbackTitle')}
          </h3>
          <ul className="space-y-1 text-[11px] text-[var(--foreground)]">
            {packet.rejectionFeedback.map((note, idx) => (
              <li
                key={`rej-${String(idx)}`}
                className="rounded-lg bg-[var(--warning-soft)] px-2.5 py-1.5 leading-relaxed"
              >
                {note}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function PromptSha256Bar({
  sha256Hex,
}: {
  readonly sha256Hex: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const [copiedHash, setCopiedHash] = useState(false);

  const handleCopySha = (): void => {
    if (sha256Hex === null) {
      return;
    }
    void globalThis.navigator.clipboard
      .writeText(sha256Hex)
      .then(() => {
        setCopiedHash(true);
        globalThis.setTimeout(() => {
          setCopiedHash(false);
        }, 1600);
      })
      .catch(() => undefined);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-[11px]">
      <div className="flex min-w-0 items-center gap-2">
        <span
          data-testid="node-prompt-sha256-badge"
          className={`shrink-0 rounded-full px-2 py-0.5 font-medium ${
            sha256Hex !== null
              ? 'bg-[var(--success-soft)] text-[var(--success)]'
              : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
          }`}
        >
          {t(
            sha256Hex !== null
              ? 'dag.prompt.shaVerifiedBadge'
              : 'dag.prompt.shaLocalFallbackBadge',
          )}
        </span>
        {sha256Hex !== null ? (
          <code className="truncate font-mono text-[var(--foreground)]" title={sha256Hex}>
            {sha256Hex.slice(0, 16)}…{sha256Hex.slice(-8)}
          </code>
        ) : null}
      </div>
      {sha256Hex !== null ? (
        <button
          type="button"
          data-testid="node-prompt-copy-sha256-btn"
          onClick={handleCopySha}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-0.5 font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
        >
          {copiedHash ? (
            <CheckIcon className="size-3 text-[var(--success)]" />
          ) : (
            <CopyIcon className="size-3 text-[var(--muted-foreground)]" />
          )}
          <span>{t(copiedHash ? 'dag.prompt.copiedSha256' : 'dag.prompt.copySha256')}</span>
        </button>
      ) : null}
    </div>
  );
}

export function SenderVsAssembledDiffPanel({
  senderSummary,
  assembledPromptText,
}: {
  readonly senderSummary: string;
  readonly assembledPromptText: string;
}): ReactElement {
  const { t } = useTranslation();
  const diffLines = computeSimpleLineDiff(senderSummary, assembledPromptText);
  return (
    <div data-testid="node-prompt-assembly-diff-panel" className="space-y-3 text-xs">
      <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3.5 space-y-2">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.prompt.senderRawTitle')}
        </h3>
        <p className="whitespace-pre-wrap break-words rounded-xl bg-[var(--sidebar)] px-3 py-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
          {senderSummary}
        </p>
      </section>
      <section className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold text-[var(--link)]">
            {t('dag.prompt.assembledAdditionsTitle')}
          </h3>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.prompt.assemblyDiffLegend')}
          </span>
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto codex-scroll">
          {diffLines.map((entry, idx) => renderDiffLine(entry, idx))}
        </div>
      </section>
    </div>
  );
}

export function AttemptComparisonDiffPanel({
  currentReceipt,
  previousReceipt,
  activeRound,
}: {
  readonly currentReceipt: EdgeDispatchedPromptReceipt | null | undefined;
  readonly previousReceipt: EdgeDispatchedPromptReceipt | null | undefined;
  readonly activeRound: ConvergenceRoundRecord | null | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (
    currentReceipt === null ||
    currentReceipt === undefined ||
    previousReceipt === null ||
    previousReceipt === undefined
  ) {
    return (
      <div
        data-testid="node-prompt-attempt-diff-empty"
        className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 text-xs text-[var(--muted-foreground)]"
      >
        {t('dag.prompt.attemptSingleFallback')}
      </div>
    );
  }

  const diffLines = computeSimpleLineDiff(
    previousReceipt.assembledCliPrompt,
    currentReceipt.assembledCliPrompt,
  );

  return (
    <section
      data-testid="node-prompt-attempt-diff-panel"
      className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-[var(--foreground)]">{t('dag.prompt.attemptDiffTitle')}</h3>
        <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--foreground)] tabular-nums">
          {t('dag.prompt.attemptDiffMeta', {
            prev: previousReceipt.attemptOrdinal,
            curr: currentReceipt.attemptOrdinal,
            round: currentReceipt.roundOrdinal,
          })}
        </span>
      </div>

      {activeRound?.rejectionSummary !== null && activeRound?.rejectionSummary !== undefined ? (
        <div className="rounded-xl bg-[var(--warning-soft)] px-3 py-2 text-[11px] text-[var(--foreground)]">
          <span className="font-semibold text-[var(--warning)]">
            {t('dag.prompt.attemptTriggerRejection')}:{' '}
          </span>
          <span>{activeRound.rejectionSummary}</span>
        </div>
      ) : null}

      {activeRound?.candidateTreeBlake3Hex !== null &&
      activeRound?.candidateTreeBlake3Hex !== undefined ? (
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
          <span>{t('dag.prompt.attemptDigestChanged')}:</span>
          <code className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--foreground)]">
            {activeRound.candidateTreeBlake3Hex.slice(0, 14)}
          </code>
          {activeRound.diffDigestHex !== null ? (
            <code className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--foreground)]">
              diff {activeRound.diffDigestHex.slice(0, 12)}
            </code>
          ) : null}
        </div>
      ) : null}

      <div className="max-h-72 space-y-1 overflow-y-auto codex-scroll">
        {diffLines.map((entry, idx) => renderDiffLine(entry, idx))}
      </div>
    </section>
  );
}
