import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../../styles/twTokens';
import { ArrowLeftIcon } from '../../icons/MonolineIcons';
import { MissionCandidates } from './MissionCandidates';
import { MissionDecision } from './MissionDecision';
import { MissionLedger } from './MissionLedger';
import { MissionObligations } from './MissionObligations';
import { MissionPlanEditor } from './MissionPlanEditor';
import { MissionTimeline } from './MissionTimeline';
import type { MissionView, StartedMissionView } from './missionView';

function startedView(view: MissionView): StartedMissionView | null {
  const plan = view.mission.plan;
  return plan === null || plan.state === 'DRAFT' ? null : { ...view, plan };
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
      {view.phase === 'plan' && view.editable ? <MissionPlanEditor key={planKey} view={view} /> : null}
      {started !== null ? <StartedSections view={started} /> : null}
    </div>
  );
}
