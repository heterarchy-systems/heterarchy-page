import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagRunLaunchAcceptance } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { GitBranchIcon, PlusIcon } from '../icons/MonolineIcons';
import { AcceptanceCriteriaEditor } from './AcceptanceCriteriaEditor';
import {
  EMPTY_ACCEPTANCE_CRITERIA_DRAFT,
  draftLaunchAcceptance,
  evaluateAcceptanceDraft,
} from './acceptanceCriteriaDraft';

/** A registered project a team-staffed run can target. */
export interface OrganizationProjectOption {
  readonly workspaceId: string;
  readonly displayName: string;
}

export interface TeamDagLaunchSubmission {
  readonly prompt: string;
  readonly workspaceId: string;
  readonly launchAcceptance: DagRunLaunchAcceptance | undefined;
}

export interface TeamDagLaunchFormProps {
  readonly teamId: string;
  readonly teamName: string;
  readonly defaultPrompt: string;
  readonly projects: readonly OrganizationProjectOption[];
  readonly defaultProjectId: string | null;
  readonly busy: boolean;
  readonly onOpenCreateProject: () => void;
  readonly onSubmit: (submission: TeamDagLaunchSubmission) => void;
  readonly onCancel: () => void;
}

function initialProjectId(
  projects: readonly OrganizationProjectOption[],
  defaultProjectId: string | null,
): string {
  if (defaultProjectId !== null && projects.some((p) => p.workspaceId === defaultProjectId)) {
    return defaultProjectId;
  }
  return projects[0]?.workspaceId ?? '';
}

/** Team-staffed DAG launch: task, acceptance criteria and the project the run works on. */
export function TeamDagLaunchForm({
  teamId,
  teamName,
  defaultPrompt,
  projects,
  defaultProjectId,
  busy,
  onOpenCreateProject,
  onSubmit,
  onCancel,
}: TeamDagLaunchFormProps): ReactElement {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [projectId, setProjectId] = useState(() => initialProjectId(projects, defaultProjectId));
  const [acceptanceDraft, setAcceptanceDraft] = useState(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
  const acceptanceResolution = evaluateAcceptanceDraft(acceptanceDraft).resolution;
  const trimmed = prompt.trim();
  const projectValid = projects.some((p) => p.workspaceId === projectId);
  const submitBlocked =
    busy || trimmed.length === 0 || !projectValid || acceptanceResolution.kind === 'invalid';

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitBlocked) return;
    onSubmit({
      prompt: trimmed,
      workspaceId: projectId,
      launchAcceptance: draftLaunchAcceptance(acceptanceResolution),
    });
  };

  return (
    <form
      data-testid={`org-team-dag-launcher-${teamId}`}
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-3"
    >
      <div className="space-y-1">
        <label htmlFor={`org-team-dag-project-${teamId}`} className={TW_FIELD_LABEL}>
          {t('organization.launch.projectLabel')}
        </label>
        {projects.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border)] px-3 py-2.5">
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.launch.noProjects')}</p>
            <button type="button" onClick={onOpenCreateProject} className={TW_BTN_SECONDARY}>
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('organization.launch.createProject')}</span>
            </button>
          </div>
        ) : (
          <select
            id={`org-team-dag-project-${teamId}`}
            data-testid={`org-team-dag-project-${teamId}`}
            value={projectId}
            disabled={busy}
            onChange={(event) => {
              setProjectId(event.target.value);
            }}
            className={TW_INPUT}
          >
            {projects.map((project) => (
              <option key={project.workspaceId} value={project.workspaceId}>
                {project.displayName}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`org-team-dag-prompt-${teamId}`} className={TW_FIELD_LABEL}>
          {t('organization.launch.promptLabel', { name: teamName })}
        </label>
        <textarea
          id={`org-team-dag-prompt-${teamId}`}
          data-testid={`org-team-dag-prompt-${teamId}`}
          rows={3}
          value={prompt}
          disabled={busy}
          onChange={(event) => {
            setPrompt(event.target.value);
          }}
          placeholder={t('organization.launch.promptPlaceholder')}
          className={`${TW_INPUT} resize-none`}
        />
      </div>
      <AcceptanceCriteriaEditor
        draft={acceptanceDraft}
        onChange={setAcceptanceDraft}
        disabled={busy}
        testIdPrefix={`org-team-acceptance-${teamId}`}
      />
      <div className="flex items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className={TW_BTN_SECONDARY}>
          <span>{t('common.cancel')}</span>
        </button>
        <button
          type="submit"
          data-testid={`org-team-dag-submit-${teamId}`}
          disabled={submitBlocked}
          className={TW_BTN_PRIMARY}
        >
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('organization.launch.submit')}</span>
        </button>
      </div>
    </form>
  );
}
