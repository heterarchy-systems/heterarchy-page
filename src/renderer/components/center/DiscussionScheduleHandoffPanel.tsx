import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isValidFiveFieldCronExpression } from '../../api/scheduledActionBuilder';
import type {
  DiscussionScheduleHandoffResponse,
  ScheduledExecutionKind,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  AutoSparkIcon,
  CheckIcon,
  CloseIcon,
  ExternalLinkIcon,
  OrganizationHierarchyIcon,
  RefreshIcon,
  ScheduledIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import {
  CRON_QUICK_PRESETS,
  deriveInitialHandoffFormValues,
  type HandoffScheduleFormValues,
  type ScheduleHandoffReceipt,
} from './discussionScheduleHandoffHelpers';
import type { OrganizationTeamOption } from './organizationTeamExecution';

const ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface DiscussionScheduleHandoffPanelProps {
  readonly draft: DiscussionScheduleHandoffResponse | null;
  readonly draftBusy: boolean;
  readonly draftError: string | null;
  readonly registerBusy: boolean;
  readonly registerError: string | null;
  readonly receipt: ScheduleHandoffReceipt | null;
  readonly moderatorModelName: string;
  readonly workspaceScopeReady: boolean;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly defaultTeamPreset: { readonly teamId: string; readonly teamName: string } | null;
  readonly onRequestSynthesize: (additionalInstructions?: string) => void;
  readonly onCancelSynthesize: () => void;
  readonly onRegisterSchedule: (values: HandoffScheduleFormValues) => Promise<void>;
  readonly onOpenScheduledView?: (() => void) | undefined;
}

export interface SessionScheduleHandoffRecord {
  readonly sessionId: string;
  readonly draft: DiscussionScheduleHandoffResponse | null;
  readonly draftBusy: boolean;
  readonly draftError: string | null;
  readonly registerBusy: boolean;
  readonly registerError: string | null;
  readonly receipt: ScheduleHandoffReceipt | null;
}

export function DiscussionScheduleHandoffSlot(args: {
  readonly current: SessionScheduleHandoffRecord | null;
  readonly moderatorModelName: string;
  readonly workspaceScopeReady: boolean;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly defaultTeamPreset: { readonly teamId: string; readonly teamName: string } | null;
  readonly onRequestSynthesize: (additionalInstructions?: string) => void;
  readonly onCancelSynthesize: () => void;
  readonly onRegisterSchedule: (values: HandoffScheduleFormValues) => Promise<void>;
  readonly onOpenScheduledView: (() => void) | undefined;
}): ReactElement {
  const { current } = args;
  return (
    <DiscussionScheduleHandoffPanel
      draft={current !== null ? current.draft : null}
      draftBusy={current !== null ? current.draftBusy : false}
      draftError={current !== null ? current.draftError : null}
      registerBusy={current !== null ? current.registerBusy : false}
      registerError={current !== null ? current.registerError : null}
      receipt={current !== null ? current.receipt : null}
      moderatorModelName={args.moderatorModelName}
      workspaceScopeReady={args.workspaceScopeReady}
      organizationTeams={args.organizationTeams}
      defaultTeamPreset={args.defaultTeamPreset}
      onRequestSynthesize={args.onRequestSynthesize}
      onCancelSynthesize={args.onCancelSynthesize}
      onRegisterSchedule={args.onRegisterSchedule}
      onOpenScheduledView={args.onOpenScheduledView}
    />
  );
}

function ScheduleHandoffReceiptBanner({
  receipt,
  onOpenScheduledView,
}: {
  readonly receipt: ScheduleHandoffReceipt;
  readonly onOpenScheduledView?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const isPendingCeo = receipt.approvalState === 'pending_ceo_approval';
  return (
    <div
      role="status"
      data-testid="discussion-schedule-handoff-receipt"
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
        isPendingCeo
          ? 'border-[var(--warning)]/35 bg-[var(--warning)]/12 text-[var(--warning)]'
          : 'border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        {isPendingCeo ? (
          <ShieldIcon className="size-3.5 shrink-0" />
        ) : (
          <CheckIcon className="size-3.5 shrink-0" />
        )}
        <span>
          {t(
            isPendingCeo
              ? 'discussionArena.scheduleHandoff.registeredPendingCeo'
              : 'discussionArena.scheduleHandoff.registeredApproved',
            { title: receipt.title },
          )}
        </span>
      </div>
      {onOpenScheduledView !== undefined ? (
        <button
          type="button"
          data-testid="discussion-schedule-open-view-button"
          onClick={onOpenScheduledView}
          className="inline-flex items-center gap-1 rounded-lg border border-current/25 bg-[var(--background)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)]"
        >
          <span>{t('discussionArena.scheduleHandoff.openScheduledView')}</span>
          <ExternalLinkIcon className="size-3 shrink-0" />
        </button>
      ) : null}
    </div>
  );
}

function readActionKind(raw: string): ScheduledExecutionKind {
  if (raw === 'chat' || raw === 'dag') return raw;
  return 'discussion';
}

function ScheduleHandoffTriggerInputs({
  values,
  onChange,
}: {
  readonly values: HandoffScheduleFormValues;
  readonly onChange: (patch: Partial<HandoffScheduleFormValues>) => void;
}): ReactElement {
  const { t } = useTranslation();
  const cronInvalid =
    values.triggerKind === 'cron' &&
    values.cronExpression.trim().length > 0 &&
    !isValidFiveFieldCronExpression(values.cronExpression);

  if (values.triggerKind === 'once') {
    return (
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
        {t('discussionArena.scheduleHandoff.offsetMinutesLabel')}
        <input
          type="number"
          min={5}
          max={43200}
          required
          data-testid="discussion-schedule-offset-input"
          value={values.offsetMinutesText}
          onChange={(event) => onChange({ offsetMinutesText: event.target.value })}
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs font-normal tabular-nums"
        />
      </label>
    );
  }

  return (
    <div className="space-y-1.5">
      <label className="space-y-1 text-xs font-medium text-[var(--foreground)] block">
        {t('discussionArena.scheduleHandoff.cronLabel')}
        <input
          required
          data-testid="discussion-schedule-cron-input"
          value={values.cronExpression}
          onChange={(event) => onChange({ cronExpression: event.target.value })}
          aria-invalid={cronInvalid}
          placeholder="0 9 * * 1"
          className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs font-normal"
        />
      </label>
      <div
        role="group"
        aria-label={t('discussionArena.scheduleHandoff.cronPresetsAria')}
        className="flex flex-wrap items-center gap-1.5"
      >
        {CRON_QUICK_PRESETS.map((preset) => (
          <button
            key={preset.cron}
            type="button"
            onClick={() => onChange({ cronExpression: preset.cron })}
            className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium transition-colors ${
              values.cronExpression.trim() === preset.cron
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--card-border)] hover:text-[var(--foreground)]'
            }`}
          >
            {t(preset.labelKey)}
          </button>
        ))}
      </div>
      {cronInvalid ? (
        <p className="text-[11px] text-[var(--error)]">{t('admin.scheduleErrors.invalidCron')}</p>
      ) : null}
    </div>
  );
}

function ScheduleHandoffReviewForm({
  draft,
  draftBusy,
  registerBusy,
  registerError,
  receipt,
  workspaceScopeReady,
  organizationTeams,
  defaultTeamPreset,
  onRequestSynthesize,
  onRegisterSchedule,
  onOpenScheduledView,
}: {
  readonly draft: DiscussionScheduleHandoffResponse;
  readonly draftBusy: boolean;
  readonly registerBusy: boolean;
  readonly registerError: string | null;
  readonly receipt: ScheduleHandoffReceipt | null;
  readonly workspaceScopeReady: boolean;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly defaultTeamPreset: { readonly teamId: string; readonly teamName: string } | null;
  readonly onRequestSynthesize: (additionalInstructions?: string) => void;
  readonly onRegisterSchedule: (values: HandoffScheduleFormValues) => Promise<void>;
  readonly onOpenScheduledView?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [values, setValues] = useState<HandoffScheduleFormValues>(() =>
    deriveInitialHandoffFormValues(draft, defaultTeamPreset?.teamId ?? null),
  );
  const [steeringNote, setSteeringNote] = useState('');

  const teamOptions = useMemo(() => {
    const base = organizationTeams.map((team) => ({ teamId: team.teamId, name: team.name }));
    if (
      defaultTeamPreset !== null &&
      !base.some((item) => item.teamId === defaultTeamPreset.teamId)
    ) {
      base.push({ teamId: defaultTeamPreset.teamId, name: defaultTeamPreset.teamName });
    }
    return base;
  }, [organizationTeams, defaultTeamPreset]);

  const updateValues = (patch: Partial<HandoffScheduleFormValues>): void => {
    setValues((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void onRegisterSchedule(values);
  };

  const dagBlocked = values.actionKind === 'dag' && !workspaceScopeReady;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
            <ScheduledIcon className="size-4 shrink-0" />
            <span>{t('discussionArena.scheduleHandoff.heading')}</span>
          </h3>
          <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            <AutoSparkIcon className="size-3 text-[var(--link)]" />
            <span>
              {t('discussionArena.scheduleHandoff.moderatorBadge', { model: draft.moderatorModel })}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            value={steeringNote}
            onChange={(event) => setSteeringNote(event.target.value)}
            placeholder={t('discussionArena.scheduleHandoff.additionalInstructionsPlaceholder')}
            className="w-56 px-2.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs"
          />
          <button
            type="button"
            disabled={draftBusy || registerBusy}
            onClick={() =>
              onRequestSynthesize(steeringNote.trim().length > 0 ? steeringNote.trim() : undefined)
            }
            className={TW_BTN_SECONDARY}
          >
            <RefreshIcon className="size-3.5" />
            <span>{t('discussionArena.scheduleHandoff.regenerate')}</span>
          </button>
        </div>
      </div>

      {receipt !== null ? (
        <ScheduleHandoffReceiptBanner
          receipt={receipt}
          onOpenScheduledView={onOpenScheduledView}
        />
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('discussionArena.scheduleHandoff.titleLabel')}
          <input
            required
            maxLength={160}
            data-testid="discussion-schedule-title-input"
            value={values.title}
            onChange={(event) => updateValues({ title: event.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('discussionArena.scheduleHandoff.actionKindLabel')}
          <select
            data-testid="discussion-schedule-kind-select"
            value={values.actionKind}
            onChange={(event) => updateValues({ actionKind: readActionKind(event.target.value) })}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="discussion">{t('discussionArena.scheduleHandoff.actionDiscussion')}</option>
            <option value="chat">{t('discussionArena.scheduleHandoff.actionChat')}</option>
            <option value="dag">{t('discussionArena.scheduleHandoff.actionDag')}</option>
          </select>
        </label>

        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('discussionArena.scheduleHandoff.triggerKindLabel')}
          <select
            data-testid="discussion-schedule-trigger-select"
            value={values.triggerKind}
            onChange={(event) =>
              updateValues({ triggerKind: event.target.value === 'once' ? 'once' : 'cron' })
            }
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="cron">{t('discussionArena.scheduleHandoff.triggerCron')}</option>
            <option value="once">{t('discussionArena.scheduleHandoff.triggerOnce')}</option>
          </select>
        </label>

        <ScheduleHandoffTriggerInputs values={values} onChange={updateValues} />

        <label className="space-y-1 text-xs font-medium text-[var(--foreground)] sm:col-span-2">
          {t('discussionArena.scheduleHandoff.teamLabel')}
          <select
            data-testid="discussion-schedule-team-select"
            value={values.selectedTeamId}
            onChange={(event) => updateValues({ selectedTeamId: event.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="">{t('discussionArena.scheduleHandoff.noTeam')}</option>
            {teamOptions.map((team) => (
              <option key={team.teamId} value={team.teamId}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {values.selectedTeamId.trim().length > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-[var(--link)]">
          <OrganizationHierarchyIcon className="size-3.5 shrink-0" />
          <span>{t('discussionArena.scheduleHandoff.teamConveneHint')}</span>
        </p>
      ) : null}

      {values.actionKind === 'discussion' ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-[var(--foreground)] mr-1">
            {t('discussionArena.scheduleHandoff.maxRoundsLabel')}
          </span>
          {ROUND_OPTIONS.map((roundOption) => (
            <button
              key={roundOption}
              type="button"
              aria-pressed={values.discussionMaxRounds === roundOption}
              onClick={() => updateValues({ discussionMaxRounds: roundOption })}
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs tabular-nums ${
                values.discussionMaxRounds === roundOption
                  ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                  : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)]'
              }`}
            >
              {String(roundOption)}R
            </button>
          ))}
        </div>
      ) : null}

      {values.actionKind === 'dag' ? (
        <div className="space-y-1.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={values.dagWriteAccess}
              onChange={(event) => updateValues({ dagWriteAccess: event.target.checked })}
            />
            <span>{t('discussionArena.scheduleHandoff.dagWriteAccessLabel')}</span>
          </label>
          {dagBlocked ? (
            <p role="alert" className="text-xs text-[var(--error)]">
              {t('discussionArena.scheduleHandoff.workspaceRequiredForDag')}
            </p>
          ) : null}
        </div>
      ) : null}

      <label className="space-y-1 text-xs font-medium text-[var(--foreground)] block">
        {t('discussionArena.scheduleHandoff.agendaLabel')}
        <textarea
          required
          rows={3}
          maxLength={4000}
          data-testid="discussion-schedule-agenda-input"
          value={values.agendaPrompt}
          onChange={(event) => updateValues({ agendaPrompt: event.target.value })}
          className="w-full resize-y px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="flex items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 p-2.5 text-xs font-medium text-[var(--foreground)] cursor-pointer">
          <input
            type="checkbox"
            data-testid="discussion-schedule-prior-summary-checkbox"
            checked={values.injectPriorSummary}
            onChange={(event) => updateValues({ injectPriorSummary: event.target.checked })}
          />
          <span>{t('discussionArena.scheduleHandoff.injectPriorSummaryLabel')}</span>
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/65 p-2.5 text-xs font-medium text-[var(--foreground)] cursor-pointer">
          <input
            type="checkbox"
            data-testid="discussion-schedule-ceo-approval-checkbox"
            checked={values.requiresCeoApproval}
            onChange={(event) => updateValues({ requiresCeoApproval: event.target.checked })}
          />
          <span>{t('discussionArena.scheduleHandoff.requiresCeoApprovalLabel')}</span>
        </label>
      </div>

      {values.requiresCeoApproval ? (
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)] block">
          {t('discussionArena.scheduleHandoff.escalationReasonLabel')}
          <input
            required
            maxLength={500}
            data-testid="discussion-schedule-escalation-input"
            value={values.escalationReason}
            onChange={(event) => updateValues({ escalationReason: event.target.value })}
            placeholder={t('discussionArena.scheduleHandoff.escalationReasonPlaceholder')}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          />
        </label>
      ) : null}

      {registerError !== null ? (
        <p role="alert" className="text-xs text-[var(--error)]">
          {registerError}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <button
          type="submit"
          data-testid="discussion-schedule-register-button"
          disabled={
            registerBusy ||
            draftBusy ||
            dagBlocked ||
            values.title.trim().length === 0 ||
            values.agendaPrompt.trim().length === 0
          }
          className={TW_BTN_PRIMARY}
        >
          <ScheduledIcon className="size-3.5" />
          <span>
            {registerBusy
              ? t('discussionArena.scheduleHandoff.registering')
              : t('discussionArena.scheduleHandoff.register')}
          </span>
        </button>
      </div>
    </form>
  );
}

export function DiscussionScheduleHandoffPanel(
  props: DiscussionScheduleHandoffPanelProps,
): ReactElement {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('discussionArena.scheduleHandoff.aria')}
      data-testid="discussion-schedule-handoff-panel"
      className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5 space-y-3"
    >
      {props.draftBusy && props.draft === null ? (
        <div
          data-testid="discussion-schedule-handoff-loading"
          className="flex flex-wrap items-center justify-between gap-3 py-1"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--foreground)]">
            <ScheduledIcon className="size-4 text-[var(--link)] shrink-0" />
            <span>{t('discussionArena.scheduleHandoff.synthesizing')}</span>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              ({props.moderatorModelName})
            </span>
          </div>
          <button
            type="button"
            onClick={props.onCancelSynthesize}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-3.5" />
            <span>{t('common.cancel')}</span>
          </button>
        </div>
      ) : props.draft === null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 px-3.5 py-2.5 text-xs text-[var(--error)]"
        >
          <div className="flex items-center gap-2">
            <AlertIcon className="size-3.5 shrink-0" />
            <span>
              {props.draftError ?? t('discussionArena.scheduleHandoff.synthesizeFailed')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => props.onRequestSynthesize()}
            className={TW_BTN_SECONDARY}
          >
            <RefreshIcon className="size-3.5" />
            <span>{t('discussionArena.view.retry')}</span>
          </button>
        </div>
      ) : (
        <ScheduleHandoffReviewForm
          key={`${props.draft.sessionId}:${String(props.draft.generatedAtMs)}:${props.defaultTeamPreset?.teamId ?? ''}`}
          draft={props.draft}
          draftBusy={props.draftBusy}
          registerBusy={props.registerBusy}
          registerError={props.registerError}
          receipt={props.receipt}
          workspaceScopeReady={props.workspaceScopeReady}
          organizationTeams={props.organizationTeams}
          defaultTeamPreset={props.defaultTeamPreset}
          onRequestSynthesize={props.onRequestSynthesize}
          onRegisterSchedule={props.onRegisterSchedule}
          onOpenScheduledView={props.onOpenScheduledView}
        />
      )}
    </section>
  );
}
