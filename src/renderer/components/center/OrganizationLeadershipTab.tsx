import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  OrganizationElectionWire,
  OrganizationLeadershipWire,
  OrganizationLedgerSnapshot,
  OrganizationReviewHistoryPage,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../styles/twTokens';
import {
  canOperatorFailover,
  canOperatorVacate,
  computeQuorumFormula,
  formatClock,
  formatCountdown,
  leadershipStateTone,
  type BadgeTone,
} from './organizationLedgerUi';

type RunAction = (key: string, action: () => void | Promise<void>) => Promise<void>;

export interface OrganizationLeadershipTabProps {
  readonly ledger: OrganizationLedgerSnapshot;
  readonly selectedScopeKey: string;
  readonly onSelectScopeKey: (scopeKey: string) => void;
  readonly busyKey: string | null;
  readonly mutationsLocked: boolean;
  readonly run: RunAction;
  readonly onFailoverLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => void | Promise<void>;
  readonly onVacateLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => void | Promise<void>;
}

interface LeadershipScopeEntry {
  readonly key: string;
  readonly label: string;
  readonly isWorkspaceScope: boolean;
  readonly teamId: string | null;
  readonly leadership: OrganizationLeadershipWire | null;
  readonly reviewHistory: OrganizationReviewHistoryPage;
}

function StatusBadge({
  children,
  tone = 'neutral',
}: {
  readonly children: string;
  readonly tone?: BadgeTone;
}): ReactElement {
  const toneClass = {
    neutral: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
    error: 'bg-[var(--error-soft)] text-[var(--error)]',
    link: 'bg-[var(--link-soft)] text-[var(--link)]',
  }[tone];
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${toneClass}`}>
      {children}
    </span>
  );
}

function useNowTick(active: boolean): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

function ElectionReadonlyCard({
  election,
  isWorkspaceScope,
  nowMs,
}: {
  readonly election: OrganizationElectionWire;
  readonly isWorkspaceScope: boolean;
  readonly nowMs: number;
}): ReactElement {
  const { t } = useTranslation();
  const isOpen = election.state.toLowerCase() === 'electing';
  const remainingMs = election.ballotDeadlineMs - nowMs;
  const expired = election.deadlinePassed || (isOpen && remainingMs <= 0);
  const totalVotes = election.castYes + election.castNo + election.castAbstain;
  const quorum = computeQuorumFormula(isWorkspaceScope, election.electorateSize);
  const quorumPct =
    quorum.quorum > 0 ? Math.min(100, Math.round((totalVotes / quorum.quorum) * 100)) : 100;
  const quorumMissed = expired && totalVotes < quorum.quorum;

  return (
    <section aria-label={t('organization.election.slaAria')} className={`${TW_CARD} p-5 space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-[var(--foreground)]">
              {t('organization.election.currentTitle')}
            </h4>
            <StatusBadge tone={isOpen && !expired ? 'link' : expired ? 'warning' : 'success'}>
              {election.state}
            </StatusBadge>
          </div>
          <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
            {t('organization.election.electorateSummary', {
              id: election.electionId.slice(0, 12),
              n: election.electorateSize,
            })}
          </div>
        </div>

        <div className="text-right">
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {t('organization.election.remaining')}
          </div>
          <div
            role="timer"
            aria-label={t('organization.election.timerAria')}
            className="font-mono text-2xl font-semibold tabular-nums text-[var(--foreground)]"
          >
            {formatCountdown(isOpen && !expired ? remainingMs : 0)}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
          <span>{t('organization.election.quorum')}</span>
          <span className="font-mono tabular-nums">
            {`${String(totalVotes)} / ${String(quorum.quorum)} (YES ${String(election.castYes)} · NO ${String(election.castNo)} · ABSTAIN ${String(election.castAbstain)})`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('organization.election.quorumAria')}
          aria-valuemin={0}
          aria-valuemax={quorum.quorum}
          aria-valuenow={Math.min(totalVotes, quorum.quorum)}
          className="h-2 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[var(--foreground)] transition-all duration-300"
            style={{ width: `${String(quorumPct)}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
          <span>
            {t('organization.election.quorumFormula', {
              formula: quorum.formulaLabel,
              n: quorum.quorum,
            })}
          </span>
          <span>{t('organization.election.approvalFloor', { n: quorum.approvalMin })}</span>
          {election.electorateSize === 4 ? (
            <span className="text-[var(--link)]">{t('organization.election.incumbentException')}</span>
          ) : null}
          {quorumMissed ? (
            <span className="text-[var(--warning)]">{t('organization.election.quorumMissed')}</span>
          ) : null}
        </div>
      </div>

      <p className="text-[11px] text-[var(--muted-foreground)]">
        {t('organization.election.agentAuthorityHint')}
      </p>
    </section>
  );
}

function ReviewHistorySection({
  reviewHistory,
}: {
  readonly reviewHistory: OrganizationReviewHistoryPage;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('organization.election.auditAria')} className={`${TW_CARD} p-4 space-y-2`}>
      <h4 className="text-xs font-semibold text-[var(--foreground)]">
        {t('organization.election.auditTitle')}
      </h4>
      {reviewHistory.entries.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.election.noBallots')}</p>
      ) : (
        <ul className="space-y-1.5">
          {reviewHistory.entries.map((entry) => (
            <li
              key={entry.requestId}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted-foreground)]"
            >
              <span className="font-mono text-[11px] tabular-nums">{formatClock(entry.createdAtMs)}</span>
              <StatusBadge tone="neutral">{entry.phase}</StatusBadge>
              <span className="font-mono text-[11px]">{entry.electionId.slice(0, 8)}</span>
              {entry.reasonPreview.length > 0 ? (
                <span className="text-[var(--foreground)]">{entry.reasonPreview}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function hasActiveLeadershipTimer(leadership: OrganizationLeadershipWire | null): boolean {
  if (leadership === null) {
    return false;
  }
  const election = leadership.currentElection;
  const electionRunning =
    election !== null && election.state.toLowerCase() === 'electing' && !election.deadlinePassed;
  const stabilizing = leadership.state === 'stabilizing' && leadership.stabilizationUntilMs !== null;
  return electionRunning || stabilizing;
}

function LeadershipScopeCard({
  scope,
  nowMs,
  actionDisabled,
  run,
  onFailoverLeadership,
  onVacateLeadership,
}: {
  readonly scope: LeadershipScopeEntry;
  readonly nowMs: number;
  readonly actionDisabled: boolean;
  readonly run: RunAction;
  readonly onFailoverLeadership: OrganizationLeadershipTabProps['onFailoverLeadership'];
  readonly onVacateLeadership: OrganizationLeadershipTabProps['onVacateLeadership'];
}): ReactElement {
  const { t } = useTranslation();
  const { leadership } = scope;
  const failoverTarget =
    leadership !== null && canOperatorFailover(leadership.state) ? leadership : null;
  const vacateTarget =
    leadership !== null && canOperatorVacate(leadership.state) ? leadership : null;
  const stabilizationRemainingMs =
    leadership !== null &&
    leadership.state === 'stabilizing' &&
    leadership.stabilizationUntilMs !== null
      ? leadership.stabilizationUntilMs - nowMs
      : null;

  return (
    <section
      aria-label={t('organization.leadership.cardAria')}
      data-testid="org-leadership-scope-card"
      className={`${TW_CARD} p-5 space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{scope.label}</h3>
            {leadership !== null ? (
              <>
                <StatusBadge tone={leadershipStateTone(leadership.state)}>
                  {leadership.state}
                </StatusBadge>
                <StatusBadge tone="neutral">
                  {`rev ${String(leadership.leadershipRevision)}`}
                </StatusBadge>
              </>
            ) : (
              <StatusBadge tone="warning">leaderless</StatusBadge>
            )}
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {leadership !== null
              ? t('organization.leadership.leaderSummary', {
                  leader:
                    leadership.leaderDisplayName ?? t('organization.leadership.noLeaderAssigned'),
                  updated: formatClock(leadership.updatedAtMs),
                })
              : t('organization.leadership.emptyScopeHint')}
          </p>
          {stabilizationRemainingMs !== null ? (
            <p className="font-mono text-[11px] tabular-nums text-[var(--link)]">
              {t('organization.leadership.stabilizingUntil', {
                remaining: formatCountdown(stabilizationRemainingMs),
              })}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {failoverTarget !== null ? (
            <button
              type="button"
              data-testid="org-leadership-failover-btn"
              disabled={actionDisabled}
              onClick={() => {
                void run(`failover:${scope.key}`, () =>
                  onFailoverLeadership(scope.teamId, failoverTarget.leadershipRevision),
                );
              }}
              className={TW_BTN_SECONDARY}
            >
              <span>{t('organization.leadership.failoverAction')}</span>
            </button>
          ) : null}
          {vacateTarget !== null ? (
            <button
              type="button"
              data-testid="org-leadership-vacate-btn"
              disabled={actionDisabled}
              onClick={() => {
                void run(`vacate:${scope.key}`, () =>
                  onVacateLeadership(scope.teamId, vacateTarget.leadershipRevision),
                );
              }}
              className={TW_BTN_PRIMARY}
            >
              <span>{t('organization.leadership.vacateAction')}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className={`${TW_SUB_CARD} px-3.5 py-2.5 text-[11px] text-[var(--muted-foreground)]`}>
        {t('organization.leadership.operatorRecoveryNote')}
      </div>
    </section>
  );
}

export function OrganizationLeadershipTab({
  ledger,
  selectedScopeKey,
  onSelectScopeKey,
  busyKey,
  mutationsLocked,
  run,
  onFailoverLeadership,
  onVacateLeadership,
}: OrganizationLeadershipTabProps): ReactElement {
  const { t } = useTranslation();
  const scopes = useMemo<readonly LeadershipScopeEntry[]>(() => {
    const entries: LeadershipScopeEntry[] = [
      {
        key: 'workspace',
        label: t('organization.leadership.workspaceScope'),
        isWorkspaceScope: true,
        teamId: null,
        leadership: ledger.workspaceLeadership,
        reviewHistory: ledger.workspaceReviewHistory,
      },
    ];
    for (const item of ledger.teams) {
      entries.push({
        key: `team:${item.team.teamId}`,
        label: t('organization.leadership.teamScope', { name: item.team.name }),
        isWorkspaceScope: false,
        teamId: item.team.teamId,
        leadership: item.leadership,
        reviewHistory: item.reviewHistory,
      });
    }
    return entries;
  }, [ledger.teams, ledger.workspaceLeadership, ledger.workspaceReviewHistory, t]);

  const activeScope = scopes.find((entry) => entry.key === selectedScopeKey) ?? scopes[0];
  const leadership = activeScope?.leadership ?? null;
  const nowMs = useNowTick(hasActiveLeadershipTimer(leadership));

  if (activeScope === undefined) {
    return (
      <div className={`${TW_CARD} p-6 text-center text-xs text-[var(--muted-foreground)]`}>
        {t('organization.election.emptyTitle')}
      </div>
    );
  }

  const currentElection = leadership?.currentElection ?? null;

  return (
    <div className="space-y-4">
      {scopes.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="org-leadership-scope-select"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('organization.leadership.scopeLabel')}
          </label>
          <select
            id="org-leadership-scope-select"
            value={activeScope.key}
            onChange={(event) => {
              onSelectScopeKey(event.target.value);
            }}
            className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
          >
            {scopes.map((scope) => (
              <option key={scope.key} value={scope.key}>
                {scope.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <LeadershipScopeCard
        scope={activeScope}
        nowMs={nowMs}
        actionDisabled={busyKey !== null || mutationsLocked}
        run={run}
        onFailoverLeadership={onFailoverLeadership}
        onVacateLeadership={onVacateLeadership}
      />

      {currentElection !== null ? (
        <ElectionReadonlyCard
          election={currentElection}
          isWorkspaceScope={activeScope.isWorkspaceScope}
          nowMs={nowMs}
        />
      ) : (
        <div className={`${TW_CARD} p-5 text-center space-y-1`}>
          <div className="text-sm font-medium text-[var(--foreground)]">
            {t('organization.election.emptyTitle')}
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {t('organization.election.emptyHint')}
          </p>
        </div>
      )}

      <ReviewHistorySection reviewHistory={activeScope.reviewHistory} />
    </div>
  );
}
