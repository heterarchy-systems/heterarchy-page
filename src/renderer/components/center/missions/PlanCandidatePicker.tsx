import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParticipantNamer } from './missionPeople';
import { draftAssigneeIds, type PlanDraft, type PlanIssue } from './missionPlanDraft';
import { PlanIssueList, type DraftUpdate } from './PlanDraftFields';

function toggle(ids: readonly string[], id: string, on: boolean): readonly string[] {
  return on ? [...ids.filter((item) => item !== id), id] : ids.filter((item) => item !== id);
}

/**
 * Leader candidates, chosen among the plan's assignees. Offered only while the team has never had a leader;
 * otherwise the mission records performance only and says so.
 */
export function PlanCandidatePicker(props: {
  readonly draft: PlanDraft;
  readonly allowed: boolean;
  readonly nameOf: ParticipantNamer;
  readonly issues: readonly PlanIssue[];
  readonly onChange: DraftUpdate;
}): ReactElement {
  const { t } = useTranslation();
  const { draft, onChange } = props;
  const candidateIssues = props.issues.filter((issue) => issue.startsWith('candidate'));
  if (!props.allowed) {
    return (
      <div className="space-y-1">
        <p data-testid="plan-candidates-unavailable" className="text-xs text-[var(--muted-foreground)]">
          {t('organizationMission.plan.candidatesUnavailable')}
        </p>
        <PlanIssueList issues={candidateIssues} testId="plan-candidate-issues" />
      </div>
    );
  }
  const assignees = draftAssigneeIds(draft);
  // Checked ids that are no longer assignees stay listed (flagged) so they can be unchecked.
  const options = [...new Set([...assignees, ...draft.candidateParticipationIds])];
  return (
    <fieldset data-testid="plan-candidates" className="space-y-2">
      <legend className="text-xs font-semibold text-[var(--foreground)]">{t('organizationMission.plan.candidatesTitle')}</legend>
      <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">{t('organizationMission.plan.candidatesHint')}</p>
      {options.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organizationMission.plan.candidatesNeedAssignees')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {options.map((id) => (
            <li key={id}>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-xs text-[var(--foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.candidateParticipationIds.includes(id)}
                  onChange={(event) => {
                    const on = event.target.checked;
                    onChange((current) => ({
                      ...current,
                      candidateParticipationIds: toggle(current.candidateParticipationIds, id, on),
                    }));
                  }}
                  className="accent-[var(--foreground)]"
                />
                <span>{props.nameOf(id)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <PlanIssueList issues={candidateIssues} testId="plan-candidate-issues" />
    </fieldset>
  );
}
