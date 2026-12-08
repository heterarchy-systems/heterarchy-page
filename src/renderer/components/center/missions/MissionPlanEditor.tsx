import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { MissionPlan } from '../../../api/organizationMissionTypes';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../../styles/twTokens';
import { PlayIcon } from '../../icons/MonolineIcons';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from './MissionActionFeedback';
import { MissionConfirmDialog } from './MissionConfirmDialog';
import { candidatesAllowed } from './missionPeople';
import {
  draftDiffersFromPlan,
  draftFromPlan,
  emptyPlanDraft,
  publishInputFromDraft,
  validatePlanDraft,
  type PlanContext,
  type PlanDraft,
} from './missionPlanDraft';
import type { MissionView } from './missionView';
import { PlanCandidatePicker } from './PlanCandidatePicker';
import { PlanDeadlineFields, PlanObligationRows } from './PlanDraftFields';
import { useMissionAction, type MissionActionState } from './useMissionAction';

/** Why "Start work" is unavailable now, or null when it is available. */
function startBlockReason(t: TFunction, plan: MissionPlan | null, dirty: boolean, nowMs: number): string | null {
  if (plan === null) return t('organizationMission.plan.startBlockedUnpublished');
  if (dirty) return t('organizationMission.plan.startBlockedChanges');
  if (nowMs >= plan.t1SubmissionCutoffMs) {
    return t('organizationMission.plan.startBlockedDeadline', { version: plan.revision });
  }
  return null;
}

type PlanDialog = 'start' | 'abandon' | null;

function PlanControls(props: {
  readonly view: MissionView;
  readonly plan: MissionPlan | null;
  readonly dirty: boolean;
  readonly action: MissionActionState;
  readonly onPublish: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { view, plan, action } = props;
  const [dialog, setDialog] = useState<PlanDialog>(null);
  const startBlock = startBlockReason(t, plan, props.dirty, view.nowMs);
  const nextVersion = (plan?.revision ?? 0) + 1;
  const close = (): void => {
    setDialog(null);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => { setDialog('abandon'); }} className={TW_BTN_SECONDARY}>
          {t('organizationMission.plan.abandon')}
        </button>
        <button type="button" disabled={action.busy} onClick={props.onPublish} className={TW_BTN_SECONDARY}>
          {plan === null ? t('organizationMission.plan.publish') : t('organizationMission.plan.publishVersion', { version: nextVersion })}
        </button>
        <button type="button" disabled={startBlock !== null || action.busy} onClick={() => { setDialog('start'); }} className={TW_BTN_PRIMARY}>
          <PlayIcon className="w-3.5 h-3.5" />
          <span>{t('organizationMission.plan.startWork')}</span>
        </button>
      </div>
      {startBlock !== null ? (
        <p data-testid="plan-start-block" className="text-[11px] text-right text-[var(--muted-foreground)]">{startBlock}</p>
      ) : null}
      {dialog === 'start' && plan !== null ? (
        <MissionConfirmDialog
          title={t('organizationMission.plan.startTitle', { version: plan.revision })}
          body={t('organizationMission.plan.startBody', { version: plan.revision })}
          confirmLabel={t('organizationMission.plan.startWork')}
          busy={action.busy}
          onCancel={close}
          onConfirm={() => {
            close();
            action.run(() => view.actions.startPlan(plan.revision));
          }}
        />
      ) : null}
      {dialog === 'abandon' ? (
        <MissionConfirmDialog
          title={t('organizationMission.plan.abandonTitle')}
          body={t('organizationMission.plan.abandonBody')}
          confirmLabel={t('organizationMission.plan.abandon')}
          danger
          busy={action.busy}
          onCancel={close}
          onConfirm={() => {
            close();
            action.run(() => view.actions.closeMission());
          }}
        />
      ) : null}
    </div>
  );
}

function initialDraft(plan: MissionPlan | null, allowCandidates: boolean): PlanDraft {
  const draft = plan === null ? emptyPlanDraft() : draftFromPlan(plan);
  // A team that gained a leader since the last publish can no longer name candidates.
  return allowCandidates ? draft : { ...draft, candidateParticipationIds: [] };
}

/**
 * Plan editor while the plan is a draft: deadlines, obligations and (on a team that never had a leader)
 * leader candidates. Each publish is a new version; work starts on the latest published version.
 * The parent remounts it per published version, so the draft starts from what was published.
 */
export function MissionPlanEditor({ view }: { readonly view: MissionView }): ReactElement {
  const { t } = useTranslation();
  const plan = view.mission.plan;
  const allowCandidates = candidatesAllowed(view.leadership);
  const [draft, setDraft] = useState<PlanDraft>(() => initialDraft(plan, allowCandidates));
  const [attempted, setAttempted] = useState(false);
  const action = useMissionAction();
  const memberIds = view.entry.members.map((member) => member.participationId);
  const context: PlanContext = {
    nowMs: view.nowMs,
    memberIds: new Set(memberIds),
    candidatesAllowed: allowCandidates,
  };
  const validation = validatePlanDraft(draft, context);
  const dirty = draftDiffersFromPlan(draft, plan);

  const publish = (): void => {
    setAttempted(true);
    const input = publishInputFromDraft(draft, plan, context);
    if (input !== null) action.run(() => view.actions.publishPlan(input));
  };

  return (
    <section aria-label={t('organizationMission.plan.title')} className={`${TW_CARD} p-5 space-y-5`}>
      <header className="space-y-0.5">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.plan.title')}</h3>
        <p data-testid="plan-version" className="text-[11px] text-[var(--muted-foreground)]">
          {plan === null
            ? t('organizationMission.plan.unpublished')
            : t('organizationMission.plan.versionLine', { version: plan.revision, time: formatDateTime(plan.t0CommitAtMs) })}
        </p>
      </header>
      <PlanDeadlineFields draft={draft} onChange={setDraft} issues={attempted ? validation.issues : []} />
      <PlanObligationRows
        draft={draft}
        memberIds={memberIds}
        nameOf={view.nameOf}
        issues={attempted ? validation.obligationIssues : null}
        planIssues={attempted ? validation.issues : []}
        onChange={setDraft}
      />
      <PlanCandidatePicker
        draft={draft}
        allowed={context.candidatesAllowed}
        nameOf={view.nameOf}
        issues={attempted ? validation.issues : []}
        onChange={setDraft}
      />
      {dirty && plan !== null ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.plan.unpublishedChanges')}</p>
      ) : null}
      <MissionActionFeedback state={action} />
      <PlanControls view={view} plan={plan} dirty={dirty} action={action} onPublish={publish} />
    </section>
  );
}
