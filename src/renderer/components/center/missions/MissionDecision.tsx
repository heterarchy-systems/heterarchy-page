import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MISSION_TEXT_MAX_BYTES, isBoundedText } from '../../../api/organizationMissionWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD, TW_FIELD_LABEL } from '../../../styles/twTokens';
import { DispositionOutcome } from './DispositionOutcome';
import { MissionActionFeedback } from './MissionActionFeedback';
import { MissionConfirmDialog } from './MissionConfirmDialog';
import { remainingCandidateIds } from './missionPeople';
import { formatRemaining } from './missionPhase';
import type { StartedMissionView } from './missionView';
import { useMissionAction, type MissionActionState } from './useMissionAction';
import { MISSION_TEXTAREA } from './missionStyles';

type DecisionDialog = 'confirm-remaining' | 'replan' | null;

function RemainingCandidatesDialog(props: {
  readonly view: StartedMissionView;
  readonly remaining: readonly string[];
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <MissionConfirmDialog
      title={t('organizationMission.decision.confirmTitle')}
      body={t('organizationMission.decision.confirmBody')}
      confirmLabel={t('organizationMission.decision.confirmAction')}
      busy={props.busy}
      onCancel={props.onCancel}
      onConfirm={props.onConfirm}
    >
      {props.remaining.length === 0 ? (
        <p className="text-xs text-[var(--foreground)]">{t('organizationMission.decision.confirmNone')}</p>
      ) : (
        <ul data-testid="remaining-candidates" className="list-disc pl-5 space-y-0.5">
          {props.remaining.map((id) => (
            <li key={id} className="text-xs text-[var(--foreground)]">{props.view.nameOf(id)}</li>
          ))}
        </ul>
      )}
    </MissionConfirmDialog>
  );
}

function ReplanDialog(props: {
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: (reason: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const valid = isBoundedText(reason, MISSION_TEXT_MAX_BYTES);
  return (
    <MissionConfirmDialog
      title={t('organizationMission.decision.replanTitle')}
      body={t('organizationMission.decision.replanBody')}
      confirmLabel={t('organizationMission.decision.replan')}
      danger
      busy={props.busy}
      confirmDisabled={!valid}
      onCancel={props.onCancel}
      onConfirm={() => {
        props.onConfirm(reason);
      }}
    >
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.decision.replanReason')}</span>
        <textarea rows={3} value={reason} onChange={(event) => { setReason(event.target.value); }} className={MISSION_TEXTAREA} />
      </label>
      {reason.length > 0 && !valid ? <p className="text-[11px] text-[var(--error)]">{t('organizationMission.decision.replanInvalid', { max: MISSION_TEXT_MAX_BYTES })}</p> : null}
    </MissionConfirmDialog>
  );
}

function DecisionControls({ view, action }: { readonly view: StartedMissionView; readonly action: MissionActionState }): ReactElement {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<DecisionDialog>(null);
  const { plan } = view;
  const locked = view.nowMs < plan.t2CheckpointMs;
  const remaining = remainingCandidateIds(plan);
  const close = (): void => {
    setDialog(null);
  };
  const evaluate = (revalidated: readonly string[] | null): void => {
    const input = {
      expectedFactRevision: plan.factRevision,
      expectedLeadershipRevision: view.leadership.revision,
      revalidatedEligibleCandidateIds: revalidated,
    };
    action.run(() => view.actions.evaluate(input));
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={locked || action.busy} onClick={() => { setDialog('replan'); }} className={TW_BTN_SECONDARY}>
          {t('organizationMission.decision.replan')}
        </button>
        <button
          type="button"
          disabled={locked || action.busy}
          onClick={() => {
            if (remaining === null) evaluate(null);
            else setDialog('confirm-remaining');
          }}
          className={TW_BTN_PRIMARY}
        >
          {t('organizationMission.decision.record')}
        </button>
      </div>
      {locked ? (
        <p data-testid="decision-locked" className="text-[11px] text-right text-[var(--muted-foreground)]">
          {t('organizationMission.decision.locked', { remaining: formatRemaining(t, plan.t2CheckpointMs, view.nowMs) })}
        </p>
      ) : null}
      {dialog === 'confirm-remaining' && remaining !== null ? (
        <RemainingCandidatesDialog view={view} remaining={remaining} busy={action.busy} onCancel={close} onConfirm={() => {
          close();
          evaluate(remaining);
        }} />
      ) : null}
      {dialog === 'replan' ? (
        <ReplanDialog
          busy={action.busy}
          onCancel={close}
          onConfirm={(reason) => {
            close();
            action.run(() => view.actions.replan({ expectedFactRevision: plan.factRevision, reason }));
          }}
        />
      ) : null}
    </div>
  );
}

/** The latest recorded result and, while the plan runs, "Record decision" (from the checkpoint) and "Replan". */
export function MissionDecision({ view }: { readonly view: StartedMissionView }): ReactElement {
  const { t } = useTranslation();
  const action = useMissionAction();
  const latest = view.plan.dispositions[view.plan.dispositions.length - 1];
  const open = view.editable && view.plan.state === 'STARTED' && view.mission.state === 'OPEN';
  return (
    <section aria-label={t('organizationMission.decision.title')} className={`${TW_CARD} p-5 space-y-3`}>
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{t('organizationMission.decision.title')}</h3>
      {latest !== undefined ? <DispositionOutcome disposition={latest} view={view} /> : null}
      <MissionActionFeedback state={action} />
      {open ? <DecisionControls view={view} action={action} /> : null}
    </section>
  );
}
