import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagRunLaunchAcceptance } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { GitBranchIcon } from '../icons/MonolineIcons';
import { AcceptanceCriteriaEditor } from './AcceptanceCriteriaEditor';
import {
  EMPTY_ACCEPTANCE_CRITERIA_DRAFT,
  draftLaunchAcceptance,
  evaluateAcceptanceDraft,
} from './acceptanceCriteriaDraft';

export interface TeamDagLaunchSubmission {
  readonly prompt: string;
  readonly launchAcceptance: DagRunLaunchAcceptance | undefined;
}

export interface TeamDagLaunchFormProps {
  readonly teamId: string;
  readonly teamName: string;
  readonly defaultPrompt: string;
  readonly busy: boolean;
  readonly onSubmit: (submission: TeamDagLaunchSubmission) => void;
  readonly onCancel: () => void;
}

/** Team-staffed DAG launch in the selected project: task and acceptance criteria. */
export function TeamDagLaunchForm({
  teamId,
  teamName,
  defaultPrompt,
  busy,
  onSubmit,
  onCancel,
}: TeamDagLaunchFormProps): ReactElement {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [acceptanceDraft, setAcceptanceDraft] = useState(EMPTY_ACCEPTANCE_CRITERIA_DRAFT);
  const acceptanceResolution = evaluateAcceptanceDraft(acceptanceDraft).resolution;
  const trimmed = prompt.trim();
  const submitBlocked = busy || trimmed.length === 0 || acceptanceResolution.kind === 'invalid';

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitBlocked) return;
    onSubmit({
      prompt: trimmed,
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
