import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { formatCountdown } from './governanceRules';
import { VoteElectorTable } from './VoteElectorTable';
import {
  phaseSteps,
  voteCounts,
  type PhaseKey,
  type PhaseState,
  type PhaseStep,
  type VoteFollowUp,
  type VoteOutcome,
  type VoteRecordProps,
} from './voteRecordModel';

const PHASE_KEYS = {
  GROUNDS: 'organizationGovernance.vote.phase.GROUNDS',
  OPINIONS: 'organizationGovernance.vote.phase.OPINIONS',
  BALLOTS: 'organizationGovernance.vote.phase.BALLOTS',
  RESULT: 'organizationGovernance.vote.phase.RESULT',
} as const satisfies Record<PhaseKey, string>;

const PHASE_STATE_KEYS = {
  done: 'organizationGovernance.vote.phaseState.done',
  current: 'organizationGovernance.vote.phaseState.current',
  upcoming: 'organizationGovernance.vote.phaseState.upcoming',
  skipped: 'organizationGovernance.vote.phaseState.skipped',
} as const satisfies Record<PhaseState, string>;

const OUTCOME_KEYS = {
  OPEN: 'organizationGovernance.vote.outcome.OPEN',
  KEPT: 'organizationGovernance.vote.outcome.KEPT',
  REPLACED: 'organizationGovernance.vote.outcome.REPLACED',
  VOID: 'organizationGovernance.vote.outcome.VOID',
} as const satisfies Record<VoteOutcome['kind'], string>;

const MUTED = 'text-[var(--muted-foreground)]';

/** The deadline of the running step and the time left, or that it passed and the system moves on. */
function PhaseClock({ step, nowMs }: { readonly step: PhaseStep; readonly nowMs: number }): ReactElement | null {
  const { t } = useTranslation();
  if (step.deadlineMs === null) return null;
  const time = formatDateTime(step.deadlineMs);
  return (
    <div className="text-[11px] font-mono tabular-nums text-[var(--foreground)]">
      {nowMs < step.deadlineMs
        ? t('organizationGovernance.vote.phaseRemaining', { time, remaining: formatCountdown(step.deadlineMs - nowMs) })
        : t('organizationGovernance.vote.phaseOverdue', { time })}
    </div>
  );
}

/** Grounds → opinions → ballots → result, each with its time; the current step is marked in words and weight. */
function PhaseStrip({ steps, nowMs }: { readonly steps: readonly PhaseStep[]; readonly nowMs: number }): ReactElement {
  const { t } = useTranslation();
  return (
    <ol aria-label={t('organizationGovernance.vote.stripAria')} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {steps.map((step) => {
        const current = step.state === 'current';
        return (
          <li
            key={step.key}
            data-testid={`vote-phase-${step.key}`}
            aria-current={current ? 'step' : undefined}
            className={`space-y-0.5 px-3 py-2 rounded-xl border ${current ? 'border-[var(--foreground)]' : 'border-[var(--card-border)]'}`}
          >
            <div className={`text-xs ${current ? 'font-semibold text-[var(--foreground)]' : 'font-medium text-[var(--foreground)]'}`}>{t(PHASE_KEYS[step.key])}</div>
            <div className={`text-[11px] ${MUTED}`}>{t(PHASE_STATE_KEYS[step.state])}</div>
            {step.atMs !== null ? <div className={`text-[11px] font-mono tabular-nums ${MUTED}`}>{formatDateTime(step.atMs)}</div> : null}
            {current ? <PhaseClock step={step} nowMs={nowMs} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

function ResultPanel({ props }: { readonly props: VoteRecordProps }): ReactElement {
  const { t } = useTranslation();
  const { outcome, thresholds } = props;
  const counts = voteCounts(props.electors);
  return (
    <div data-testid="vote-result" className="space-y-1 px-3.5 py-3 rounded-xl bg-[var(--secondary)]">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-xs font-semibold text-[var(--foreground)]">{t(OUTCOME_KEYS[outcome.kind])}</span>
        {outcome.kind !== 'OPEN' ? <span className="text-xs text-[var(--foreground)] leading-relaxed">{outcome.detail}</span> : null}
      </div>
      <div className="text-xs font-mono tabular-nums text-[var(--foreground)]">
        {t('organizationGovernance.vote.counts', { yes: counts.yes, no: counts.no, abstain: counts.abstain, invalid: counts.invalid })}
      </div>
      <div className={`text-[11px] font-mono tabular-nums ${MUTED}`}>
        {[
          t('organizationGovernance.vote.participation', { actual: counts.participation, quorum: thresholds.quorum }),
          t('organizationGovernance.vote.yesNeeded', { actual: counts.yes, minYes: thresholds.minYes }),
          t('organizationGovernance.vote.electorate', { count: thresholds.electorate }),
        ].join(' · ')}
      </div>
    </div>
  );
}

function FollowUps({ items }: { readonly items: readonly VoteFollowUp[] }): ReactElement | null {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationGovernance.vote.followUpsTitle')}</h4>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <button key={item.key} type="button" onClick={item.onOpen} className={TW_BTN_SECONDARY}>{item.label}</button>
        ))}
      </div>
    </div>
  );
}

/**
 * The record of one vote (a team-leader recall, an Orchestrator replacement): its steps, what opened it, the
 * result against the thresholds, and every person on one list with their opinion and vote. It only shows what
 * it is given; it reads no wire field and decides nothing.
 */
export function VoteRecord(props: VoteRecordProps): ReactElement {
  const { t } = useTranslation();
  const { timeline, grounds } = props;
  return (
    <section aria-label={props.title} data-testid="vote-record" className={`${TW_CARD} p-5 space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{props.title}</h3>
        <span className={`px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] ${MUTED}`}>
          {t(timeline.stage === 'DECIDED' ? 'organizationGovernance.vote.stateDecided' : 'organizationGovernance.vote.stateOpen')}
        </span>
      </div>
      <PhaseStrip steps={phaseSteps(timeline)} nowMs={props.nowMs} />
      <div data-testid="vote-grounds" className="space-y-1">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{t('organizationGovernance.vote.groundsTitle')}</h4>
        <p className="text-xs text-[var(--foreground)] leading-relaxed">{grounds.summary}</p>
        {grounds.facts.length > 0 ? (
          <ul className="space-y-0.5">
            {grounds.facts.map((fact) => <li key={fact} className="text-xs text-[var(--foreground)] leading-relaxed whitespace-pre-wrap">{fact}</li>)}
          </ul>
        ) : null}
      </div>
      <ResultPanel props={props} />
      <VoteElectorTable electors={props.electors} />
      <FollowUps items={props.followUps} />
    </section>
  );
}
