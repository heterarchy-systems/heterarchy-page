import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT_COMPACT, TW_SUB_CARD } from '../../../styles/twTokens';
import {
  ACCEPTANCE_CRITERIA_MAX_BYTES,
  PLAN_CHECKPOINT_HORIZON_DAYS,
  PLAN_OBLIGATIONS_MAX,
} from '../../../api/organizationMissionWire';
import { PlusIcon, TrashIcon } from '../../icons/MonolineIcons';
import type { ParticipantNamer } from './missionPeople';
import { localTimeZoneName } from './missionPhase';
import {
  newObligationDraft,
  type ObligationDraft,
  type ObligationIssue,
  type PlanDraft,
  type PlanIssue,
} from './missionPlanDraft';
import { MISSION_TEXTAREA } from './missionStyles';

export type DraftUpdate = (update: (draft: PlanDraft) => PlanDraft) => void;

const PLAN_ISSUE_KEYS = {
  submissionDeadlineRequired: 'organizationMission.plan.errorSubmissionDeadlineRequired',
  submissionDeadlinePast: 'organizationMission.plan.errorSubmissionDeadlinePast',
  checkpointRequired: 'organizationMission.plan.errorCheckpointRequired',
  checkpointBeforeDeadline: 'organizationMission.plan.errorCheckpointBeforeDeadline',
  checkpointTooFar: 'organizationMission.plan.errorCheckpointTooFar',
  obligationsRequired: 'organizationMission.plan.errorObligationsRequired',
  obligationsTooMany: 'organizationMission.plan.errorObligationsTooMany',
  candidateNotAssignee: 'organizationMission.plan.errorCandidateNotAssignee',
  candidatesTooMany: 'organizationMission.plan.errorCandidatesTooMany',
  candidatesNotAllowed: 'organizationMission.plan.errorCandidatesNotAllowed',
} as const satisfies Record<PlanIssue, string>;

const OBLIGATION_ISSUE_KEYS = {
  assigneeRequired: 'organizationMission.plan.errorAssigneeRequired',
  weightInvalid: 'organizationMission.plan.errorWeightInvalid',
  criteriaInvalid: 'organizationMission.plan.errorCriteriaInvalid',
} as const satisfies Record<ObligationIssue, string>;

/** Server bounds quoted by the issue messages. */
const ISSUE_BOUNDS = {
  maxObligations: PLAN_OBLIGATIONS_MAX,
  maxCriteriaBytes: ACCEPTANCE_CRITERIA_MAX_BYTES,
  horizonDays: PLAN_CHECKPOINT_HORIZON_DAYS,
} as const;

/** Field-level problems of the plan, shown once the operator has tried to publish. */
export function PlanIssueList(props: { readonly issues: readonly PlanIssue[]; readonly testId: string }): ReactElement | null {
  const { t } = useTranslation();
  if (props.issues.length === 0) return null;
  return (
    <ul data-testid={props.testId} className="space-y-0.5">
      {props.issues.map((issue) => (
        <li key={issue} className="text-[11px] text-[var(--error)]">{t(PLAN_ISSUE_KEYS[issue], ISSUE_BOUNDS)}</li>
      ))}
    </ul>
  );
}

function DeadlineInput(props: {
  readonly label: string;
  readonly hint: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const hintId = useId();
  return (
    <div className="space-y-1">
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{props.label}</span>
        <input
          type="datetime-local"
          value={props.value}
          aria-describedby={hintId}
          onChange={(event) => {
            props.onChange(event.target.value);
          }}
          className={TW_INPUT_COMPACT}
        />
      </label>
      <p id={hintId} className="text-[11px] text-[var(--muted-foreground)]">{props.hint}</p>
    </div>
  );
}

export function PlanDeadlineFields(props: {
  readonly draft: PlanDraft;
  readonly onChange: DraftUpdate;
  readonly issues: readonly PlanIssue[];
}): ReactElement {
  const { t } = useTranslation();
  const { draft, onChange } = props;
  const timelineIssues = props.issues.filter((issue) => issue.startsWith('submission') || issue.startsWith('checkpoint'));
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-[var(--foreground)]">{t('organizationMission.plan.deadlinesTitle')}</legend>
      <div className="grid grid-cols-2 gap-3">
        <DeadlineInput
          label={t('organizationMission.timeline.submissionDeadline')}
          hint={t('organizationMission.plan.submissionDeadlineHint')}
          value={draft.submissionDeadline}
          onChange={(value) => {
            onChange((current) => ({ ...current, submissionDeadline: value }));
          }}
        />
        <DeadlineInput
          label={t('organizationMission.timeline.decisionCheckpoint')}
          hint={t('organizationMission.plan.checkpointHint')}
          value={draft.decisionCheckpoint}
          onChange={(value) => {
            onChange((current) => ({ ...current, decisionCheckpoint: value }));
          }}
        />
      </div>
      <p className="text-[11px] text-[var(--muted-foreground)]">
        {t('organizationMission.plan.localTime', { zone: localTimeZoneName() })}
      </p>
      <PlanIssueList issues={timelineIssues} testId="plan-timeline-issues" />
    </fieldset>
  );
}

function replaceRow(draft: PlanDraft, key: string, patch: Partial<Omit<ObligationDraft, 'key'>>): PlanDraft {
  return { ...draft, obligations: draft.obligations.map((row) => (row.key === key ? { ...row, ...patch } : row)) };
}

function ObligationRow(props: {
  readonly row: ObligationDraft;
  readonly index: number;
  readonly memberIds: readonly string[];
  readonly nameOf: ParticipantNamer;
  readonly issues: readonly ObligationIssue[];
  readonly onChange: DraftUpdate;
}): ReactElement {
  const { t } = useTranslation();
  const { row, onChange } = props;
  const label = t('organizationMission.plan.obligationAria', { index: props.index + 1 });
  return (
    <li aria-label={label} className={`${TW_SUB_CARD} p-3 space-y-2`}>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2">
        <label className="block space-y-1 min-w-0">
          <span className={TW_FIELD_LABEL}>{t('organizationMission.plan.assignee')}</span>
          <select
            value={row.assigneeParticipationId}
            onChange={(event) => {
              const value = event.target.value;
              onChange((draft) => replaceRow(draft, row.key, { assigneeParticipationId: value }));
            }}
            className={TW_INPUT_COMPACT}
          >
            <option value="">{t('organizationMission.plan.chooseAssignee')}</option>
            {props.memberIds.map((id) => (
              <option key={id} value={id}>{props.nameOf(id)}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className={TW_FIELD_LABEL}>{t('organizationMission.plan.weight')}</span>
          <input
            inputMode="numeric"
            value={row.weight}
            title={t('organizationMission.plan.weightHint')}
            onChange={(event) => {
              const value = event.target.value;
              onChange((draft) => replaceRow(draft, row.key, { weight: value }));
            }}
            className={`${TW_INPUT_COMPACT} font-mono tabular-nums`}
          />
        </label>
        <button
          type="button"
          aria-label={t('organizationMission.plan.removeObligation', { index: props.index + 1 })}
          onClick={() => {
            onChange((draft) => ({ ...draft, obligations: draft.obligations.filter((item) => item.key !== row.key) }));
          }}
          className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      </div>
      <label className="block space-y-1">
        <span className={TW_FIELD_LABEL}>{t('organizationMission.plan.criteria')}</span>
        <textarea
          rows={2}
          value={row.acceptanceCriteria}
          placeholder={t('organizationMission.plan.criteriaPlaceholder')}
          onChange={(event) => {
            const value = event.target.value;
            onChange((draft) => replaceRow(draft, row.key, { acceptanceCriteria: value }));
          }}
          className={MISSION_TEXTAREA}
        />
      </label>
      {props.issues.map((issue) => (
        <p key={issue} className="text-[11px] text-[var(--error)]">{t(OBLIGATION_ISSUE_KEYS[issue], ISSUE_BOUNDS)}</p>
      ))}
    </li>
  );
}

export function PlanObligationRows(props: {
  readonly draft: PlanDraft;
  readonly memberIds: readonly string[];
  readonly nameOf: ParticipantNamer;
  readonly issues: ReadonlyMap<string, readonly ObligationIssue[]> | null;
  readonly planIssues: readonly PlanIssue[];
  readonly onChange: DraftUpdate;
}): ReactElement {
  const { t } = useTranslation();
  const countIssues = props.planIssues.filter((issue) => issue.startsWith('obligations'));
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-[var(--foreground)]">{t('organizationMission.plan.obligationsTitle')}</legend>
      <p className="text-[11px] text-[var(--muted-foreground)]">{t('organizationMission.plan.obligationsHint')}</p>
      <ol className="space-y-2">
        {props.draft.obligations.map((row, index) => (
          <ObligationRow
            key={row.key}
            row={row}
            index={index}
            memberIds={props.memberIds}
            nameOf={props.nameOf}
            issues={props.issues?.get(row.key) ?? []}
            onChange={props.onChange}
          />
        ))}
      </ol>
      <PlanIssueList issues={countIssues} testId="plan-obligation-issues" />
      <button
        type="button"
        onClick={() => {
          props.onChange((draft) => ({ ...draft, obligations: [...draft.obligations, newObligationDraft()] }));
        }}
        className={TW_BTN_SECONDARY}
      >
        <PlusIcon className="w-3.5 h-3.5" />
        <span>{t('organizationMission.plan.addObligation')}</span>
      </button>
    </fieldset>
  );
}
