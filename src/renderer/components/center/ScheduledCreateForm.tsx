import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GatewayHttpError } from '../../api/gatewayErrors';
import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
} from '../../api/runComposerDag';
import type {
  ScheduledCadence,
  ScheduledEveryNHours,
  ScheduledModelSelection,
} from '../../api/scheduledActionBuilder';
import type {
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  ScheduledExecutionKind,
  ScheduledJobItem,
  SkillPackageItem,
  UpdateScheduleRequest,
} from '../../api/types';
import { CloseIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, ApprovalMode } from '../types/uiModels';
import { ScheduledActionDetails } from './ScheduledActionDetails';
import { ScheduledLivenessFields } from './ScheduledLivenessFields';
import { ScheduledTeamTargetFields } from './ScheduledTeamTargetFields';
import { ScheduledTriggerFields } from './ScheduledTriggerFields';
import {
  buildScheduleFrequencyLabel,
  buildSelectedScheduleTrigger,
  deriveInitialScheduleFormState,
  localTimezone,
  readActionKind,
  saveLabelKey,
  submitScheduleFormPayload,
  type ScheduleOrganizationSource,
  type ScheduleTeamTarget,
} from './scheduledFormHelpers';
import { useScheduleTeamTarget } from './useScheduleTeamTarget';

export interface ScheduledCreateFormProps {
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly skillPackages: readonly SkillPackageItem[];
  /** The project's organization ledger; absent means no organization team is offered. */
  readonly organizationSource?: ScheduleOrganizationSource | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  /** Organization team to preselect when creating, e.g. from a team card. */
  readonly initialTarget?: ScheduleTeamTarget | null | undefined;
  readonly editingJob?: ScheduledJobItem | null | undefined;
  readonly defaultSelection: ScheduledModelSelection;
  readonly defaultChatApprovalMode: ApprovalMode;
  readonly defaultDagApprovalMode: ComposerApprovalMode;
  readonly defaultDagCount: number;
  readonly defaultDagSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
  readonly onUpdateSchedule?:
    | ((scheduleId: string, request: UpdateScheduleRequest) => Promise<void>)
    | undefined;
  readonly onClose: () => void;
}

export function ScheduledCreateForm(props: ScheduledCreateFormProps): ReactElement {
  const { t } = useTranslation();
  const isEditing = props.editingJob !== null && props.editingJob !== undefined;
  const initial = useMemo(
    () => deriveInitialScheduleFormState(props.editingJob, props.initialTarget),
    [props.editingJob, props.initialTarget],
  );
  const [title, setTitle] = useState(initial.title);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [kind, setKind] = useState<ScheduledExecutionKind>(initial.kind);
  const [triggerKind, setTriggerKind] = useState<'once' | 'cron'>(initial.triggerKind);
  const [cadence, setCadence] = useState<ScheduledCadence>(initial.cadence);
  const [cronTime, setCronTime] = useState(initial.cronTime);
  const [weekday, setWeekday] = useState(initial.weekday);
  const [everyNHours, setEveryNHours] = useState<ScheduledEveryNHours>(initial.everyNHours);
  const [customCron, setCustomCron] = useState(initial.customCron);
  const [runAtLocal, setRunAtLocal] = useState(initial.runAtLocal);
  const [skillPackageId, setSkillPackageId] = useState(initial.skillPackageId);
  const [dagWriteAccess, setDagWriteAccess] = useState(initial.dagWriteAccess);
  const [discussionMaxRounds, setDiscussionMaxRounds] = useState(initial.discussionMaxRounds);
  const [discussionEnableWebSearch, setDiscussionEnableWebSearch] = useState(
    initial.discussionEnableWebSearch,
  );
  const target = useScheduleTeamTarget(
    props.organizationSource,
    props.editingJob,
    initial.selectedTeamId,
    initial.selectedOrganizerProfileId,
    props.profiles,
  );
  const [injectPriorSummary, setInjectPriorSummary] = useState(initial.injectPriorSummary);
  const [onParked, setOnParked] = useState(initial.onParked);
  const [maxTickDurationSeconds, setMaxTickDurationSeconds] = useState(
    initial.maxTickDurationSeconds,
  );
  const [maxConsecutiveFailures, setMaxConsecutiveFailures] = useState(
    initial.maxConsecutiveFailures,
  );
  const [dagSettlementMode, setDagSettlementMode] = useState(initial.dagSettlementMode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timezone = props.editingJob?.trigger?.timezone ?? localTimezone();
  const effectiveDagScope =
    props.activeWorkspaceScope ??
    (props.editingJob?.action?.kind === 'dag' ? props.editingJob.action.request.scope : null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const cleanedTitle = title.trim();
    const cleanedPrompt = prompt.trim();
    if (cleanedTitle.length === 0 || cleanedPrompt.length === 0) return;
    if (kind === 'dag' && effectiveDagScope === null) {
      setError(t('admin.scheduleErrors.workspaceRequired'));
      return;
    }

    const triggerResult = buildSelectedScheduleTrigger({
      triggerKind,
      runAtLocal,
      cadence,
      cronTime,
      weekday,
      everyNHours,
      customCron,
      timezone,
    });
    if (!triggerResult.ok) {
      setError(triggerResult.message);
      return;
    }

    const frequencyLabel = buildScheduleFrequencyLabel(
      triggerResult.trigger,
      cadence,
      cronTime,
      weekday,
      everyNHours,
    );

    setIsSubmitting(true);
    setError(null);
    try {
      await submitScheduleFormPayload({
        editingJob: props.editingJob,
        activeWorkspaceId: props.activeWorkspaceId,
        activeWorkspaceName: props.activeWorkspaceName,
        activeWorkspacePath: props.activeWorkspacePath,
        effectiveDagScope,
        defaultSelection: props.defaultSelection,
        defaultChatApprovalMode: props.defaultChatApprovalMode,
        defaultDagApprovalMode: props.defaultDagApprovalMode,
        defaultDagCount: props.defaultDagCount,
        defaultDagSlots: props.defaultDagSlots,
        excludedModelIds: props.excludedModelIds,
        teamChoices: target.teamChoices,
        organizerChoices: target.organizerChoices,
        ledger: props.organizationSource?.ledger ?? null,
        title: cleanedTitle,
        prompt: cleanedPrompt,
        kind,
        trigger: triggerResult.trigger,
        frequencyLabel,
        skillPackageId,
        dagWriteAccess,
        discussionMaxRounds,
        discussionEnableWebSearch,
        selectedTeamId: target.teamId,
        selectedOrganizerProfileId: target.organizerProfileId,
        injectPriorSummary,
        onParked,
        maxTickDurationSeconds,
        maxConsecutiveFailures,
        dagSettlementMode,
        onCreateSchedule: props.onCreateSchedule,
        onUpdateSchedule: props.onUpdateSchedule,
      });
      props.onClose();
    } catch (submitError: unknown) {
      if (submitError instanceof GatewayHttpError && submitError.code === 'SCHEDULE_ORGANIZATION_NOT_IN_PROJECT') {
        setError(t('admin.scheduleErrors.organizationNotInProject'));
      } else {
        setError(submitError instanceof Error ? submitError.message : t('admin.scheduledForm.saveFailed'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4"
      data-testid="scheduled-create-form"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">
          {t(isEditing ? 'admin.scheduledForm.editTitle' : 'admin.scheduledForm.title')}
        </h3>
        <button
          type="button"
          onClick={props.onClose}
          aria-label={t('admin.scheduledForm.closeAria')}
          className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--link)]"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledForm.nameLabel')}
          <input
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder={t('admin.scheduledForm.namePlaceholder')}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledForm.kindLabel')}
          <select
            value={kind}
            onChange={(event) => setKind(readActionKind(event.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="chat">{t('admin.scheduledForm.kindChat')}</option>
            <option value="discussion">{t('admin.scheduledForm.kindDiscussion')}</option>
            <option value="dag">{t('admin.scheduledForm.kindDag')}</option>
          </select>
        </label>
        <ScheduledTriggerFields
          triggerKind={triggerKind}
          onTriggerKindChange={setTriggerKind}
          cadence={cadence}
          onCadenceChange={setCadence}
          localDateTime={runAtLocal}
          onLocalDateTimeChange={setRunAtLocal}
          cronTime={cronTime}
          onCronTimeChange={setCronTime}
          weekday={weekday}
          onWeekdayChange={setWeekday}
          everyNHours={everyNHours}
          onEveryNHoursChange={setEveryNHours}
          customCron={customCron}
          onCustomCronChange={setCustomCron}
        />
      </div>
      <p className="text-xs text-[var(--muted-foreground)]">
        {t('admin.scheduledForm.timezone')} <span className="font-mono">{timezone}</span>
      </p>
      <ScheduledTeamTargetFields
        kind={kind}
        teamChoices={target.teamChoices}
        organizerChoices={target.organizerChoices}
        teamId={target.teamId}
        organizerProfileId={target.organizerProfileId}
        onTeamChange={target.onTeamChange}
        onOrganizerChange={target.onOrganizerChange}
      />
      <ScheduledActionDetails
        kind={kind}
        skillPackages={props.skillPackages}
        skillPackageId={skillPackageId}
        onSkillPackageChange={setSkillPackageId}
        workspaceScopeReady={effectiveDagScope !== null}
        dagWriteAccess={dagWriteAccess}
        onDagWriteAccessChange={setDagWriteAccess}
        discussionMaxRounds={discussionMaxRounds}
        onDiscussionMaxRoundsChange={setDiscussionMaxRounds}
        discussionEnableWebSearch={discussionEnableWebSearch}
        onDiscussionEnableWebSearchChange={setDiscussionEnableWebSearch}
        injectPriorSummary={injectPriorSummary}
        onInjectPriorSummaryChange={setInjectPriorSummary}
      />
      <ScheduledLivenessFields
        kind={kind}
        onParked={onParked}
        onOnParkedChange={setOnParked}
        maxTickDurationSeconds={maxTickDurationSeconds}
        onMaxTickDurationSecondsChange={setMaxTickDurationSeconds}
        maxConsecutiveFailures={maxConsecutiveFailures}
        onMaxConsecutiveFailuresChange={setMaxConsecutiveFailures}
        dagSettlementMode={dagSettlementMode}
        onDagSettlementModeChange={setDagSettlementMode}
      />
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)] block">
        {t(kind === 'discussion' ? 'admin.scheduledForm.promptDiscussion' : kind === 'dag' ? 'admin.scheduledForm.promptDag' : 'admin.scheduledForm.promptChat')}
        <textarea
          required
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={4000}
          rows={3}
          placeholder={t('admin.scheduledForm.promptPlaceholder')}
          className="w-full resize-y px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        />
      </label>
      {error !== null ? <p role="alert" className="text-xs text-[var(--error)]">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={props.onClose}
          className="px-3.5 py-1.5 rounded-full text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
        >{t('common.cancel')}</button>
        <button
          type="submit"
          disabled={
            isSubmitting ||
            title.trim().length === 0 ||
            prompt.trim().length === 0 ||
            (kind === 'dag' && effectiveDagScope === null)
          }
          className="px-4 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium disabled:opacity-45"
        >{isSubmitting ? t('admin.scheduledForm.saving') : t(saveLabelKey(kind, isEditing))}</button>
      </div>
    </form>
  );
}
