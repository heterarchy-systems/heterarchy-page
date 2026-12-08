import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { ArrowLeftIcon } from '../../icons/MonolineIcons';
import { MissionActionFeedback } from './MissionActionFeedback';
import { MissionCandidates } from './MissionCandidates';
import { MissionConfirmDialog } from './MissionConfirmDialog';
import { MissionDecision } from './MissionDecision';
import { MissionLedger } from './MissionLedger';
import { MissionObligations } from './MissionObligations';
import { MissionPlanEditor } from './MissionPlanEditor';
import { MissionTimeline } from './MissionTimeline';
import type { MissionView, StartedMissionView } from './missionView';
import { useMissionAction } from './useMissionAction';

function startedView(view: MissionView): StartedMissionView | null {
  const plan = view.mission.plan;
  return plan === null || plan.state === 'DRAFT' ? null : { ...view, plan };
}

/** A retired team's open mission can only be closed. */
function RetiredTeamClose({ view }: { readonly view: MissionView }): ReactElement {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const action = useMissionAction();
  return (
    <div className="space-y-2">
      <MissionActionFeedback state={action} />
      <button type="button" onClick={() => { setConfirming(true); }} className={TW_BTN_SECONDARY}>
        {t('organizationMission.plan.closeRetired')}
      </button>
      {confirming ? (
        <MissionConfirmDialog
          title={t('organizationMission.plan.closeRetiredTitle')}
          body={t('organizationMission.plan.closeRetiredBody')}
          confirmLabel={t('organizationMission.plan.closeRetired')}
          busy={action.busy}
          onCancel={() => { setConfirming(false); }}
          onConfirm={() => {
            setConfirming(false);
            action.run(() => view.actions.closeMission());
          }}
        />
      ) : null}
    </div>
  );
}

function StartedSections({ view }: { readonly view: StartedMissionView }): ReactElement {
  const decisionFirst = view.phase === 'decision' || view.phase === 'closed';
  return (
    <>
      {decisionFirst ? <MissionDecision view={view} /> : null}
      <MissionObligations view={view} />
      <MissionCandidates view={view} />
      {decisionFirst ? null : <MissionDecision view={view} />}
      <MissionLedger view={view} />
    </>
  );
}

/** One mission: where it stands in time, then only what that step needs. */
export function MissionWorkspace(props: {
  readonly view: MissionView;
  readonly teamRetired: boolean;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { view } = props;
  const started = startedView(view);
  const open = view.mission.state === 'OPEN';
  const planKey = view.mission.plan?.revision ?? 0;
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="flex-1 min-w-0 text-sm font-semibold text-[var(--foreground)] leading-relaxed">{view.mission.purpose}</h3>
        {open ? null : (
          <button type="button" onClick={props.onBack} className={TW_BTN_SECONDARY}>
            <ArrowLeftIcon className="w-3.5 h-3.5" />
            <span>{t('organizationMission.view.back')}</span>
          </button>
        )}
      </header>
      <MissionTimeline mission={view.mission} phase={view.phase} nowMs={view.nowMs} />
      {open && props.teamRetired ? <RetiredTeamClose view={view} /> : null}
      {view.phase === 'plan' && view.editable ? <MissionPlanEditor key={planKey} view={view} /> : null}
      {started !== null ? <StartedSections view={started} /> : null}
    </div>
  );
}
