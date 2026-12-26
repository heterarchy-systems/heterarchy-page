import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionIssue,
  DiscussionMultipartySessionFields,
} from '../../api/types';
import { CheckIcon, ChevronDownIcon, ExternalLinkIcon } from '../icons/MonolineIcons';
import {
  findLatestResolutionDraft,
  formatIssueSubtitle,
  type DiscussionTurnEditorialMeta,
} from './discussionArenaPresentation';
import type { DiscussionPendingQuestionCard } from './discussionPendingQuestions';
import type { DiscussionActiveStep, DiscussionStepSpec } from './runDiscussion';

type TriadStepStatus = 'completed' | 'running' | 'pending';

const TRIAD_STEP_STATUS_META = {
  completed: {
    labelKey: 'discussionArena.sidebar.stepStatusCompleted',
    rowClass: 'text-[var(--muted-foreground)]',
    titleClass: 'font-medium text-[var(--foreground)]',
  },
  running: {
    labelKey: 'discussionArena.sidebar.stepStatusRunning',
    rowClass: 'bg-[var(--link-soft)] text-[var(--foreground)]',
    titleClass: 'font-semibold text-[var(--link)]',
  },
  pending: {
    labelKey: 'discussionArena.sidebar.stepStatusPending',
    rowClass: 'text-[var(--muted-foreground)]',
    titleClass: 'text-[var(--muted-foreground)]',
  },
} as const satisfies Record<
  TriadStepStatus,
  { readonly labelKey: string; readonly rowClass: string; readonly titleClass: string }
>;

function resolveTriadStepStatus(
  step: DiscussionStepSpec,
  activeStep: DiscussionActiveStep | null,
  isRunning: boolean,
): TriadStepStatus {
  if (step.status === 'completed') {
    return 'completed';
  }
  if (
    step.status === 'running' ||
    (isRunning && activeStep !== null && activeStep.stepIndex === step.stepIndex)
  ) {
    return 'running';
  }
  return 'pending';
}

function RoundTurnRow({
  meta,
  isReading,
  onOpenFullTurn,
}: {
  readonly meta: DiscussionTurnEditorialMeta;
  readonly isReading: boolean;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const timeOrSeq = meta.clockLabel.length > 0 ? meta.clockLabel : `#${String(meta.turnSeq)}`;
  const summaryText =
    meta.summaryLine === meta.cleanFullText
      ? `${meta.roleTag} · ${meta.summaryLine}`
      : meta.summaryLine;
  return (
    <li>
      <button
        type="button"
        data-testid={`discussion-sidebar-turn-${String(meta.turnSeq)}`}
        data-reading={isReading ? 'true' : 'false'}
        onClick={() => {
          onOpenFullTurn(meta.turnSeq);
        }}
        className={`flex w-full cursor-pointer items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
          isReading ? 'bg-[var(--link-soft)]' : 'hover:bg-[var(--secondary)]'
        }`}
      >
        <span className="mt-0.5 w-10 shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
          {timeOrSeq}
        </span>
        <div className="min-w-0 flex-1">
          <div
            className={`truncate text-sm font-medium ${
              isReading ? 'text-[var(--link)]' : 'text-[var(--foreground)]'
            }`}
          >
            {meta.speakerName}
          </div>
          <div className="truncate text-xs text-[var(--muted-foreground)]">{summaryText}</div>
        </div>
      </button>
    </li>
  );
}

export function SummaryRoundTurnsSection({
  currentRoundTurns,
  readingTurnSeq,
  activeSpeakerName,
  onOpenFullTurn,
}: {
  readonly currentRoundTurns: readonly DiscussionTurnEditorialMeta[];
  readonly readingTurnSeq: number | null;
  readonly activeSpeakerName: string | null;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-testid="discussion-live-round-turns" className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">
        {t('discussionArena.sidebar.roundTurnsHeading')}
      </h3>

      {currentRoundTurns.length === 0 && activeSpeakerName === null ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('discussionArena.sidebar.roundTurnsEmpty')}
        </p>
      ) : (
        <ul className="-mx-2.5 space-y-0.5">
          {currentRoundTurns.map((meta) => (
            <RoundTurnRow
              key={meta.turnSeq}
              meta={meta}
              isReading={readingTurnSeq === meta.turnSeq}
              onOpenFullTurn={onOpenFullTurn}
            />
          ))}
        </ul>
      )}

      {activeSpeakerName !== null ? (
        <div
          data-testid="discussion-sidebar-active-speaker"
          className="flex items-center gap-2 pt-1 text-xs text-[var(--muted-foreground)]"
        >
          <span className="debate-spark-dot size-1.5 shrink-0 rounded-full bg-[var(--link)]" />
          <span className="truncate">
            {t('discussionArena.sidebar.speakerWriting', { name: activeSpeakerName })}
          </span>
        </div>
      ) : null}
    </section>
  );
}

export function SummaryIssueRow({
  issue,
  indexLabel,
  multiparty,
  expanded,
  onToggle,
  onOpenFullTurn,
}: {
  readonly issue: DiscussionIssue;
  readonly indexLabel: string;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const draft = findLatestResolutionDraft(multiparty?.resolutionDrafts, issue.issueId);
  const subtitle = formatIssueSubtitle(issue, t, multiparty);

  return (
    <div
      data-testid={`discussion-live-issue-${issue.issueId}`}
      className="border-b border-[var(--card-border)] py-3 last:border-b-0"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-start gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]"
      >
        <span className="mt-0.5 shrink-0 text-xs text-[var(--muted-foreground)] tabular-nums">
          {indexLabel}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-[var(--foreground)]">{issue.title}</span>
            <ChevronDownIcon
              className={`mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </div>
          <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">{subtitle}</div>
        </div>
      </button>

      {expanded ? (
        <div className="mt-2 ml-7 space-y-2 text-xs leading-relaxed text-[var(--muted-foreground)]">
          {issue.description.trim().length > 0 ? <p>{issue.description}</p> : null}

          {draft !== null ? (
            <div
              data-testid={`discussion-resolution-draft-${issue.issueId}-rev-${String(draft.revision)}`}
              className="space-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2.5"
            >
              <div className="flex items-center justify-between font-medium text-[var(--foreground)]">
                <span>{t('discussionArena.sidebar.draftHeading')}</span>
                <span className="font-mono text-[var(--link)]">
                  {t('discussionArena.sidebar.draftRevision', { revision: draft.revision })}
                </span>
              </div>
              <p className="text-[var(--foreground)]">{draft.statement}</p>
              {draft.conditions.length > 0 ? (
                <p>
                  {t('discussionArena.sidebar.draftConditions', {
                    conditions: draft.conditions.join(' · '),
                  })}
                </p>
              ) : null}
            </div>
          ) : null}

          {issue.sourceTurnSeqs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{t('discussionArena.sidebar.linkedTurns')}</span>
              {issue.sourceTurnSeqs.map((seq) => (
                <button
                  key={seq}
                  type="button"
                  onClick={() => {
                    onOpenFullTurn(seq);
                  }}
                  className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--link)] tabular-nums hover:bg-[var(--secondary)]"
                >
                  #{String(seq)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SummaryPendingQuestionsSection({
  questions,
  onOpenFullTurn,
}: {
  readonly questions: readonly DiscussionPendingQuestionCard[];
  readonly onOpenFullTurn: (turnSeq: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-testid="discussion-live-questions-section" className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">
        {t('discussionArena.sidebar.questionsHeading')}
      </h3>

      {questions.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('discussionArena.sidebar.questionsEmpty')}
        </p>
      ) : (
        <div className="space-y-2.5">
          {questions.map((item) => (
            <div
              key={item.id}
              data-testid={`discussion-pending-question-${item.id}`}
              className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-4"
            >
              <span className="inline-flex items-center rounded-lg bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                {item.badgeLabel}
              </span>
              <p className="text-sm font-medium leading-snug text-[var(--foreground)]">
                {item.question}
              </p>
              <div className="space-y-0.5 text-xs text-[var(--muted-foreground)]">
                <div>{`${item.askerLabel} → ${item.responderLabel}`}</div>
                {item.reaskCount > 0 ? (
                  <div>{t('discussionArena.sidebar.reaskCount', { count: item.reaskCount })}</div>
                ) : null}
              </div>
              {item.sourceTurnSeq !== null ? (
                <button
                  type="button"
                  data-testid={`discussion-question-open-source-${item.id}`}
                  onClick={() => {
                    if (item.sourceTurnSeq !== null) {
                      onOpenFullTurn(item.sourceTurnSeq);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[var(--link)] hover:underline"
                >
                  <span>{t('discussionArena.sidebar.viewSource')}</span>
                  <ExternalLinkIcon className="size-3 shrink-0" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <p className="pt-1 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
        {t('discussionArena.sidebar.questionsFootnote')}
      </p>
    </section>
  );
}

function TriadStepIcon({ status }: { readonly status: TriadStepStatus }): ReactElement | null {
  if (status === 'completed') {
    return <CheckIcon className="size-3 text-[var(--success)]" />;
  }
  if (status === 'running') {
    return <span className="debate-spark-dot size-1.5 rounded-full bg-[var(--link)]" />;
  }
  return null;
}

export function SummaryTriadStepsSection({
  steps,
  activeStep,
  isRunning,
}: {
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly isRunning: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-testid="discussion-live-steps-section"
      className="space-y-3 border-t border-[var(--card-border)] pt-6"
    >
      <h3 className="text-sm font-semibold text-[var(--foreground)]">
        {t('discussionArena.sidebar.stepsHeading')}
      </h3>

      {steps.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t('discussionArena.sidebar.stepsEmpty')}
        </p>
      ) : (
        <ol className="space-y-1.5">
          {steps.map((step) => {
            const status = resolveTriadStepStatus(step, activeStep, isRunning);
            const meta = TRIAD_STEP_STATUS_META[status];
            return (
              <li
                key={`triad-step-${String(step.stepIndex)}-${step.role}`}
                data-testid={`discussion-sidebar-step-${String(step.stepIndex)}`}
                data-step-status={status}
                title={step.title}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs ${meta.rowClass}`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-7 shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {t('discussionArena.sidebar.stepRound', { round: step.round })}
                  </span>
                  <span className={`truncate ${meta.titleClass}`}>{step.shortLabel}</span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums">
                  <TriadStepIcon status={status} />
                  <span>{t(meta.labelKey)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
