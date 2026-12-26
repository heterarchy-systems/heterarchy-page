import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { MarkdownContent } from '../../common/MarkdownContent';
import { McpConnectionProofStrip } from '../../common/McpConnectionProofStrip';
import type { SnapshotConsoleStreamView } from '../../common/useSnapshotConsoleStream';
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
} from '../../icons/MonolineIcons';
import { StreamCatchupRenderer } from '../StreamCatchupRenderer';
import type {
  TeamMemberLiveActivity,
  TeamMemberOutgoingEntry,
  TeamMemberPromptEntry,
} from './organizationViewContracts';

export type InspectorTabId = 'output' | 'activity' | 'prompt' | 'exchanges';

const VERDICT_META = {
  ACCEPTED: {
    labelKey: 'organization.folder.verdictAccepted',
    badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
    surfaceClass: 'bg-[var(--success-soft)]/55',
  },
  REJECTED: {
    labelKey: 'organization.folder.verdictRejected',
    badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
    surfaceClass: 'bg-[var(--error-soft)]/55',
  },
  NEEDS_CHANGES: {
    labelKey: 'organization.folder.verdictNeedsChanges',
    badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    surfaceClass: 'bg-[var(--warning-soft)]/55',
  },
} as const;

function VerdictSummaryBand({
  outcome,
  rationale,
}: {
  readonly outcome: NonNullable<TeamMemberLiveActivity['verdictOutcome']>;
  readonly rationale: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const meta = VERDICT_META[outcome];
  const hasRationale = (rationale?.trim().length ?? 0) > 0;
  return (
    <div className={`px-3.5 py-2.5 rounded-xl space-y-1.5 ${meta.surfaceClass}`}>
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.badgeClass}`}>
        {t(meta.labelKey)}
      </span>
      {hasRationale && rationale !== null ? <MarkdownContent text={rationale} size="compact" /> : null}
    </div>
  );
}

function DeliverableFlatPane({ deliverableText }: { readonly deliverableText: string }): ReactElement {
  const { t } = useTranslation();
  const [rawView, setRawView] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setRawView((prev) => !prev)}
          className={`px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t(rawView ? 'organization.folder.viewRendered' : 'organization.folder.viewRaw')}
        </button>
      </div>
      <div className="w-full max-h-[34rem] overflow-y-auto codex-scroll">
        {rawView ? (
          <pre className="w-full p-3 rounded-lg bg-[var(--sidebar)] whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">
            {deliverableText}
          </pre>
        ) : (
          <MarkdownContent text={deliverableText} size="compact" className="w-full" />
        )}
      </div>
    </div>
  );
}

export function InspectorOutputPane({
  member,
  consoleStream,
}: {
  readonly member: TeamMemberLiveActivity;
  readonly consoleStream: SnapshotConsoleStreamView;
}): ReactElement {
  const { t } = useTranslation();
  const rawDeliverable = member.deliverableMarkdown?.trim() ?? '';
  const deliverableText = rawDeliverable.length > 0 ? rawDeliverable : null;
  const showLiveStream = member.status === 'working' && consoleStream.text.trim().length > 0;
  const hasOutput =
    showLiveStream || member.verdictOutcome !== null || deliverableText !== null;

  if (!hasOutput) {
    return (
      <p className="w-full py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noOutputYet')}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {showLiveStream ? (
        <div className="p-3.5 rounded-2xl bg-[var(--secondary)]/25 space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
            <span className="relative flex w-2 h-2" aria-hidden="true">
              <span className="animate-ping absolute inline-flex w-full h-full rounded-full bg-[var(--success)] opacity-75" />
              <span className="relative inline-flex w-2 h-2 rounded-full bg-[var(--success)]" />
            </span>
            <span>{t('organization.folder.liveStreamingLabel')}</span>
          </div>
          <div className="w-full max-h-96 overflow-y-auto codex-scroll">
            <StreamCatchupRenderer
              streamKey={consoleStream.streamKey}
              text={consoleStream.text}
              offset={consoleStream.offset}
              isCompleted={consoleStream.isCompleted}
              isStreaming={consoleStream.isStreaming}
              statusLabel={consoleStream.statusLabel}
              errorMessage={consoleStream.errorMessage}
              hideMcpProofStrip
            />
          </div>
        </div>
      ) : null}
      {member.verdictOutcome !== null ? (
        <VerdictSummaryBand outcome={member.verdictOutcome} rationale={member.verdictRationale} />
      ) : null}
      {deliverableText !== null ? <DeliverableFlatPane deliverableText={deliverableText} /> : null}
    </div>
  );
}

export function InspectorActivityPane({
  member,
  consoleStream,
}: {
  readonly member: TeamMemberLiveActivity;
  readonly consoleStream: SnapshotConsoleStreamView;
}): ReactElement {
  const snapshotId = member.activeSnapshotId ?? member.latestSnapshotId ?? null;
  if (snapshotId === null && !consoleStream.hasBuffer) {
    return (
      <p
        data-testid="org-member-activity-empty"
        className="w-full py-4 text-xs text-[var(--muted-foreground)] leading-relaxed"
      >
        아직 이 에이전트의 실행 콘솔 스냅샷이 기록되지 않았습니다.
      </p>
    );
  }

  return (
    <div data-testid="org-member-activity-console" className="space-y-3">
      <McpConnectionProofStrip streamText={consoleStream.text} />
      <div className="w-full max-h-[34rem] overflow-y-auto codex-scroll rounded-2xl border border-[var(--card-border)] bg-[var(--background)] p-3.5">
        <StreamCatchupRenderer
          streamKey={consoleStream.streamKey}
          text={consoleStream.text}
          offset={consoleStream.offset}
          isCompleted={consoleStream.isCompleted}
          isStreaming={consoleStream.isStreaming}
          statusLabel={consoleStream.statusLabel}
          errorMessage={consoleStream.errorMessage}
          hideMcpProofStrip
        />
      </div>
    </div>
  );
}

function PromptEntryRow({
  prompt,
  defaultExpanded,
}: {
  readonly prompt: TeamMemberPromptEntry;
  readonly defaultExpanded: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultExpanded);
  const shortSha = prompt.sha256 !== null ? prompt.sha256.slice(0, 12) : null;
  return (
    <li className="py-3 first:pt-0 last:pb-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--foreground)]">
            {t('organization.folder.fromSender', { sender: prompt.fromUnitLabel })}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]">
            {t(prompt.kind === 'feedback' ? 'organization.collab.kindRequest' : 'organization.collab.kindDelivery')}
          </span>
          {prompt.verifiedReceipt && shortSha !== null ? (
            <span
              title={prompt.sha256 ?? undefined}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--success-soft)] font-mono text-[11px] font-medium text-[var(--success)] tabular-nums"
            >
              <CheckIcon className="w-3 h-3" />
              <span>{t('organization.folder.verifiedPromptSha', { sha: shortSha })}</span>
            </span>
          ) : null}
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className={`inline-flex items-center p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          {open ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
        </button>
      </div>
      {prompt.summary.trim().length > 0 ? (
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{prompt.summary}</p>
      ) : null}
      {open ? (
        <pre className="codex-scroll max-h-64 overflow-y-auto p-3 rounded-lg bg-[var(--sidebar)] whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
          {prompt.fullPromptText}
        </pre>
      ) : null}
    </li>
  );
}

export function InspectorPromptsPane({
  prompts,
}: {
  readonly prompts: readonly TeamMemberPromptEntry[];
}): ReactElement {
  const { t } = useTranslation();
  if (prompts.length === 0) {
    return (
      <p className="py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noPromptsYet')}
      </p>
    );
  }
  return (
    <ul className="max-h-96 overflow-y-auto codex-scroll space-y-3">
      {prompts.map((prompt, index) => (
        <PromptEntryRow key={prompt.id} prompt={prompt} defaultExpanded={index === 0} />
      ))}
    </ul>
  );
}

function OutgoingExchangeRow({
  exchange,
  onJumpToRecipient,
}: {
  readonly exchange: TeamMemberOutgoingEntry;
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null, initialTab?: InspectorTabId) => void)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isDelivery = exchange.kind === 'delivery';
  const kindBadge = isDelivery
    ? 'bg-[var(--link-soft)] text-[var(--link)]'
    : 'bg-[var(--warning-soft)] text-[var(--warning)]';
  const fullText = exchange.fullPromptText.trim();
  const hasFullPrompt = fullText.length > 0;
  const shortSha = exchange.sha256 !== null ? exchange.sha256.slice(0, 12) : null;

  const handleCopy = (): void => {
    if (!hasFullPrompt) return;
    if (typeof navigator !== 'undefined' && 'clipboard' in navigator) {
      void navigator.clipboard.writeText(exchange.fullPromptText).then(() => {
        setCopied(true);
        globalThis.setTimeout(() => setCopied(false), 1_500);
      });
    }
  };

  return (
    <li className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold ${kindBadge}`}>
            {t(isDelivery ? 'organization.collab.kindDelivery' : 'organization.collab.kindRequest')}
          </span>
          <span className="text-xs font-semibold text-[var(--foreground)]">
            {t('organization.folder.toRecipient', { recipient: exchange.toUnitLabel })}
          </span>
          {shortSha !== null ? (
            <span
              title={exchange.sha256 ?? undefined}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--success-soft)] font-mono text-[11px] font-medium text-[var(--success)] tabular-nums"
            >
              <CheckIcon className="w-3 h-3" />
              <span>{shortSha}</span>
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasFullPrompt ? (
            <button
              type="button"
              data-testid={`org-outgoing-prompt-toggle-${exchange.id}`}
              aria-expanded={open}
              onClick={() => setOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              {open ? <ChevronDownIcon className="w-3 h-3" /> : <ChevronRightIcon className="w-3 h-3" />}
              <span>{open ? '프롬프트 접기' : '전달 프롬프트 보기'}</span>
            </button>
          ) : null}
          {onJumpToRecipient !== undefined && exchange.toTeamId !== null ? (
            <button
              type="button"
              onClick={() => onJumpToRecipient(exchange.toTeamId, exchange.toProfileId, 'prompt')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <span>{t('organization.collab.jumpToMember')}</span>
              <ArrowRightIcon className="w-3 h-3" />
            </button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{exchange.summary}</p>
      {open && hasFullPrompt ? (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-end">
            <button
              type="button"
              data-testid={`org-outgoing-prompt-copy-${exchange.id}`}
              onClick={handleCopy}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              {copied ? <CheckIcon className="w-3 h-3 text-[var(--success)]" /> : <CopyIcon className="w-3 h-3" />}
              <span>{copied ? '복사됨' : '복사'}</span>
            </button>
          </div>
          <pre
            data-testid={`org-outgoing-prompt-body-${exchange.id}`}
            className="codex-scroll max-h-64 overflow-y-auto p-3 rounded-lg bg-[var(--sidebar)] whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[var(--foreground)]"
          >
            {exchange.fullPromptText}
          </pre>
        </div>
      ) : null}
    </li>
  );
}

export function InspectorExchangesPane({
  exchanges,
  onJumpToRecipient,
}: {
  readonly exchanges: readonly TeamMemberOutgoingEntry[];
  readonly onJumpToRecipient?:
    | ((toTeamId: string | null, toProfileId: string | null, initialTab?: InspectorTabId) => void)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (exchanges.length === 0) {
    return (
      <p className="py-4 text-xs text-[var(--muted-foreground)] leading-relaxed">
        {t('organization.folder.noExchangesYet')}
      </p>
    );
  }
  return (
    <ul className="max-h-96 overflow-y-auto codex-scroll space-y-2.5">
      {exchanges.map((exchange) => (
        <OutgoingExchangeRow
          key={exchange.id}
          exchange={exchange}
          onJumpToRecipient={onJumpToRecipient}
        />
      ))}
    </ul>
  );
}
