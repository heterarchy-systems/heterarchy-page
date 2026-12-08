import { useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { MissionObligation, VerdictKind } from '../../../api/organizationMissionTypes';
import { MISSION_TEXT_MAX_BYTES, isBoundedText } from '../../../api/organizationMissionWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT_COMPACT, TW_SUB_CARD } from '../../../styles/twTokens';
import { formatDateTime } from '../organizationLedgerUi';
import { MissionActionFeedback } from './MissionActionFeedback';
import { verifierOptions } from './missionPeople';
import { formatRemaining } from './missionPhase';
import type { StartedMissionView } from './missionView';
import { useMissionAction } from './useMissionAction';
import { MISSION_TEXTAREA } from './missionStyles';

function FormButtons(props: { readonly submitLabel: string; readonly disabled: boolean; readonly onCancel: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={props.onCancel} className={TW_BTN_SECONDARY}>{t('common.cancel')}</button>
      <button type="submit" disabled={props.disabled} className={TW_BTN_PRIMARY}>{props.submitLabel}</button>
    </div>
  );
}

/** Records what a member delivered for one obligation. After the deadline it is recorded as late. */
export function SubmissionForm(props: {
  readonly view: StartedMissionView;
  readonly obligation: MissionObligation;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { view, obligation } = props;
  const [summary, setSummary] = useState('');
  const action = useMissionAction();
  const valid = isBoundedText(summary, MISSION_TEXT_MAX_BYTES);
  const late = view.nowMs > view.plan.t1SubmissionCutoffMs;
  return (
    <form
      aria-label={t('organizationMission.work.recordSubmission')}
      className={`${TW_SUB_CARD} p-3 space-y-2`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        // No run list of this team is loaded on this screen, so no run is referenced.
        const input = { obligationId: obligation.obligationId, summary, dagRunId: null };
        action.run(() => view.actions.recordSubmission(input), props.onClose);
      }}
    >
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.work.submissionSummary')}</span>
        <textarea rows={2} value={summary} onChange={(event) => { setSummary(event.target.value); }} className={MISSION_TEXTAREA} />
      </label>
      {late ? <p className="text-[11px] text-[var(--warning)]">{t('organizationMission.work.submissionLateWarning')}</p> : null}
      {summary.length > 0 && !valid ? <p className="text-[11px] text-[var(--error)]">{t('organizationMission.work.summaryInvalid', { max: MISSION_TEXT_MAX_BYTES })}</p> : null}
      <MissionActionFeedback state={action} />
      <FormButtons submitLabel={t('organizationMission.work.recordSubmission')} disabled={!valid || action.busy} onCancel={props.onClose} />
    </form>
  );
}

function defaultSubmissionId(obligation: MissionObligation): string {
  const onTime = obligation.submissions.filter((submission) => !submission.late);
  return onTime[onTime.length - 1]?.submissionId ?? '';
}

function AcceptedSubmissionSelect(props: {
  readonly obligation: MissionObligation;
  readonly value: string;
  readonly onChange: (submissionId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const hasOnTime = props.obligation.submissions.some((submission) => !submission.late);
  return (
    <label className="block space-y-1">
      <span className={TW_FIELD_LABEL}>{t('organizationMission.work.acceptCite')}</span>
      <select value={props.value} onChange={(event) => { props.onChange(event.target.value); }} className={TW_INPUT_COMPACT}>
        <option value="">{t('organizationMission.work.chooseSubmission')}</option>
        {props.obligation.submissions.map((submission) => (
          <option key={submission.submissionId} value={submission.submissionId} disabled={submission.late}>
            {submission.late
              ? t('organizationMission.work.lateOption', { time: formatDateTime(submission.submittedAtMs) })
              : `${formatDateTime(submission.submittedAtMs)} · ${submission.summary}`}
          </option>
        ))}
      </select>
      {hasOnTime ? null : <span className="block text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.work.noOnTime')}</span>}
    </label>
  );
}

function VerdictKindChoice(props: {
  readonly view: StartedMissionView;
  readonly value: VerdictKind;
  readonly onChange: (kind: VerdictKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  const cutoff = props.view.plan.t1SubmissionCutoffMs;
  const unfulfilledLocked = props.view.nowMs <= cutoff;
  const groupName = useId();
  const choice = (kind: VerdictKind, label: string, disabled: boolean): ReactElement => (
    <label className="inline-flex items-center gap-2 text-xs text-[var(--foreground)]">
      <input type="radio" name={groupName} checked={props.value === kind} disabled={disabled} onChange={() => { props.onChange(kind); }} className="accent-[var(--foreground)]" />
      <span>{label}</span>
    </label>
  );
  return (
    <fieldset className="space-y-1">
      <legend className={TW_FIELD_LABEL}>{t('organizationMission.work.verdictKind')}</legend>
      <div className="flex flex-wrap gap-4">
        {choice('ACCEPTED', t('organizationMission.work.verdictAccept'), false)}
        {choice('CONFIRMED_UNFULFILLED', t('organizationMission.work.verdictUnfulfilled'), unfulfilledLocked)}
      </div>
      {unfulfilledLocked ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('organizationMission.work.verdictUnfulfilledLocked', { remaining: formatRemaining(t, cutoff + 1, props.view.nowMs) })}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * Records (or replaces) the verdict of one obligation. Acceptance must cite an on-time submission; late ones
 * are listed but cannot be chosen. The verifier is never the assignee nor, in a plan with candidates, a candidate.
 */
export function VerdictForm(props: {
  readonly view: StartedMissionView;
  readonly obligation: MissionObligation;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { view, obligation } = props;
  const verifiers = verifierOptions(view.ledger, view.plan, obligation);
  const [kind, setKind] = useState<VerdictKind>('ACCEPTED');
  const [submissionId, setSubmissionId] = useState(() => defaultSubmissionId(obligation));
  const [verifier, setVerifier] = useState(view.ledger.organization.orchestrator.participationId);
  const [rationale, setRationale] = useState('');
  const action = useMissionAction();
  const cites = kind === 'ACCEPTED';
  const valid = isBoundedText(rationale, MISSION_TEXT_MAX_BYTES) && (!cites || submissionId.length > 0);
  return (
    <form
      aria-label={t('organizationMission.work.recordVerdict')}
      className={`${TW_SUB_CARD} p-3 space-y-3`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const input = {
          obligationId: obligation.obligationId,
          expectedVerdictSequence: obligation.verdictSequence,
          verdict: kind,
          submissionId: cites ? submissionId : null,
          verifierParticipationId: verifier,
          rationale,
        };
        action.run(() => view.actions.recordVerdict(input), props.onClose);
      }}
    >
      <VerdictKindChoice view={view} value={kind} onChange={setKind} />
      {cites ? <AcceptedSubmissionSelect obligation={obligation} value={submissionId} onChange={setSubmissionId} /> : null}
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.work.verifier')}</span>
        <select data-testid="verdict-verifier" value={verifier} onChange={(event) => { setVerifier(event.target.value); }} className={TW_INPUT_COMPACT}>
          {verifiers.map((option) => (
            <option key={option.participationId} value={option.participationId}>
              {option.orchestrator
                ? t('organizationMission.work.verifierOrchestrator', { name: view.nameOf(option.participationId) })
                : view.nameOf(option.participationId)}
            </option>
          ))}
        </select>
        <span className="block text-[11px] text-[var(--muted-foreground)]">
          {view.plan.candidates.length > 0 ? t('organizationMission.work.verifierHintCandidates') : t('organizationMission.work.verifierHint')}
        </span>
      </label>
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.work.rationale')}</span>
        <textarea rows={2} value={rationale} placeholder={t('organizationMission.work.rationalePlaceholder')} onChange={(event) => { setRationale(event.target.value); }} className={MISSION_TEXTAREA} />
      </label>
      {rationale.length > 0 && !isBoundedText(rationale, MISSION_TEXT_MAX_BYTES) ? (
        <p className="text-[11px] text-[var(--error)]">{t('organizationMission.work.rationaleInvalid', { max: MISSION_TEXT_MAX_BYTES })}</p>
      ) : null}
      <MissionActionFeedback state={action} />
      <FormButtons submitLabel={t('organizationMission.work.recordVerdict')} disabled={!valid || action.busy} onCancel={props.onClose} />
    </form>
  );
}
