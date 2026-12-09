import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { MissionObligation, MissionVerdict, ObligationStatus } from '../../../api/organizationMissionTypes';
import { TW_BTN_SECONDARY, TW_CARD, TW_SUB_CARD } from '../../../styles/twTokens';
import { CheckIcon, CloseIcon, ScheduledIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { hasLegacyObligationWeights } from '../../../api/organizationMissionWire';
import { DifficultyStars } from './DifficultyStars';
import { groupObligationsByMember, isTeamMember, type MemberObligations } from './missionPeople';
import type { StartedMissionView } from './missionView';
import { SubmissionForm, VerdictForm } from './ObligationForms';

const STATUS_KEYS = {
  PENDING: 'organizationMission.work.statusPending',
  ACCEPTED: 'organizationMission.work.statusAccepted',
  CONFIRMED_UNFULFILLED: 'organizationMission.work.statusUnfulfilled',
} as const satisfies Record<ObligationStatus, string>;

const STATUS_ICONS = { PENDING: ScheduledIcon, ACCEPTED: CheckIcon, CONFIRMED_UNFULFILLED: CloseIcon } as const;

/** Status as icon and words together, never colour alone. */
function StatusBadge({ status }: { readonly status: ObligationStatus }): ReactElement {
  const { t } = useTranslation();
  const Icon = STATUS_ICONS[status];
  const tone = status === 'PENDING' ? 'text-[var(--muted-foreground)]' : 'text-[var(--foreground)]';
  return (
    <span data-testid="obligation-status" className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[11px] font-medium ${tone}`}>
      <Icon className="w-3 h-3" />
      {t(STATUS_KEYS[status])}
    </span>
  );
}

function VerdictLine({ verdict, view }: { readonly verdict: MissionVerdict; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-[var(--foreground)]">
        {t('organizationMission.work.verdictLine', {
          verdict: t(STATUS_KEYS[verdict.verdict]),
          verifier: view.nameOf(verdict.verifierParticipationId, verdict.verifierProfileId),
          time: formatDateTime(verdict.recordedAtMs),
        })}
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{verdict.rationale}</p>
    </div>
  );
}

function ObligationRecord({ obligation, view }: { readonly obligation: MissionObligation; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const verdicts = [...obligation.verdicts].sort((a, b) => b.sequence - a.sequence);
  const [current, ...earlier] = verdicts;
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1 min-w-0">
        <h5 className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organizationMission.work.submissionsTitle')}</h5>
        {obligation.submissions.length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.work.noSubmissions')}</p>
        ) : (
          <ul className="space-y-1">
            {obligation.submissions.map((submission) => (
              <li key={submission.submissionId} className="text-xs text-[var(--foreground)]">
                <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
                  {t('organizationMission.work.submittedAt', { time: formatDateTime(submission.submittedAtMs) })}
                </span>
                {submission.late ? (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-lg border border-[var(--warning)] text-[11px] text-[var(--warning)]">{t('organizationMission.work.late')}</span>
                ) : null}
                <p className="leading-relaxed">{submission.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="space-y-1 min-w-0">
        <h5 className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organizationMission.work.verdictTitle')}</h5>
        {current === undefined ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.work.noVerdict')}</p>
        ) : (
          <VerdictLine verdict={current} view={view} />
        )}
        {earlier.length > 0 ? (
          <details className="text-[11px] text-[var(--muted-foreground)]">
            <summary className="cursor-pointer">{t('organizationMission.work.verdictHistory', { count: earlier.length })}</summary>
            <div className="mt-1 space-y-2">
              {earlier.map((verdict) => <VerdictLine key={verdict.verdictId} verdict={verdict} view={view} />)}
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}

type ObligationPanel = 'none' | 'submission' | 'verdict';

function ObligationItem(props: {
  readonly obligation: MissionObligation;
  readonly view: StartedMissionView;
  readonly canSubmit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { obligation, view } = props;
  const [panel, setPanel] = useState<ObligationPanel>('none');
  const open = view.editable && view.plan.state === 'STARTED';
  const close = (): void => {
    setPanel('none');
  };
  return (
    <li data-testid={`obligation-${obligation.obligationId}`} className={`${TW_SUB_CARD} p-3.5 space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="flex-1 min-w-0 text-xs text-[var(--foreground)] leading-relaxed">{obligation.acceptanceCriteria}</p>
        <div className="flex items-center gap-2 shrink-0">
          <DifficultyStars weight={obligation.weight} legacy={hasLegacyObligationWeights(view.plan.obligations)} />
          <StatusBadge status={obligation.status} />
        </div>
      </div>
      <ObligationRecord obligation={obligation} view={view} />
      {open && panel === 'none' ? (
        <div className="flex flex-wrap justify-end gap-2">
          {props.canSubmit ? (
            <button type="button" onClick={() => { setPanel('submission'); }} className={TW_BTN_SECONDARY}>{t('organizationMission.work.recordSubmission')}</button>
          ) : null}
          <button type="button" onClick={() => { setPanel('verdict'); }} className={TW_BTN_SECONDARY}>
            {obligation.verdictSequence > 0 ? t('organizationMission.work.replaceVerdict') : t('organizationMission.work.recordVerdict')}
          </button>
        </div>
      ) : null}
      {open && panel === 'submission' ? <SubmissionForm view={view} obligation={obligation} onClose={close} /> : null}
      {open && panel === 'verdict' ? <VerdictForm view={view} obligation={obligation} onClose={close} /> : null}
    </li>
  );
}

function MemberGroup({ group, view }: { readonly group: MemberObligations; readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const joined = isTeamMember(view.entry, group.participationId);
  const performance = view.plan.ledger.find((row) => row.participationId === group.participationId)?.performance;
  return (
    <section aria-label={view.nameOf(group.participationId, group.profileId)} className="space-y-2">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">
          {view.nameOf(group.participationId, group.profileId)}
          {joined ? null : <span className="ml-2 text-[11px] font-normal text-[var(--muted-foreground)]">{t('organizationMission.work.memberLeft')}</span>}
        </h4>
        {performance !== undefined ? (
          <span className="text-[11px] font-mono tabular-nums text-[var(--muted-foreground)]">
            {t(hasLegacyObligationWeights(view.plan.obligations) ? 'organizationMission.work.memberTotalsLegacy' : 'organizationMission.work.memberTotals', {
              accepted: performance.acceptedWeight,
              total: performance.obligationWeight,
              pending: performance.pendingWeight,
            })}
          </span>
        ) : null}
      </header>
      {!joined && view.phase === 'work' ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.work.submissionNotJoined')}</p>
      ) : null}
      <ul className="space-y-2">
        {group.obligations.map((obligation) => (
          <ObligationItem key={obligation.obligationId} obligation={obligation} view={view} canSubmit={joined} />
        ))}
      </ul>
    </section>
  );
}

/** The started plan's obligations, grouped by member, with weight and status side by side. */
export function MissionObligations({ view }: { readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('organizationMission.work.title')} className={`${TW_CARD} p-5 space-y-4`}>
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.work.title')}</h3>
      {groupObligationsByMember(view.plan).map((group) => (
        <MemberGroup key={group.participationId} group={group} view={view} />
      ))}
    </section>
  );
}
