import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SCHEDULE_DISCUSSION_MAX_ROUNDS,
  getScheduleDiscussionModelIds,
} from '../../api/scheduledActionBuilder';
import { useModelCatalog } from '../../config/modelCatalog';
import type { SkillPackageItem, ScheduledExecutionKind } from '../../api/types';
import { GitBranchIcon, OrganizationHierarchyIcon } from '../icons/MonolineIcons';
import type { ScheduleFormTeamChoice } from './scheduledFormHelpers';

const ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface ScheduledActionDetailsProps {
  readonly kind: ScheduledExecutionKind;
  readonly skillPackages: readonly SkillPackageItem[];
  readonly skillPackageId: string;
  readonly onSkillPackageChange: (value: string) => void;
  readonly workspaceScopeReady: boolean;
  readonly dagWriteAccess: boolean;
  readonly onDagWriteAccessChange: (writeAccess: boolean) => void;
  readonly discussionMaxRounds: number;
  readonly onDiscussionMaxRoundsChange: (rounds: number) => void;
  readonly discussionEnableWebSearch: boolean;
  readonly onDiscussionEnableWebSearchChange: (enabled: boolean) => void;
  readonly teamChoices?: readonly ScheduleFormTeamChoice[] | undefined;
  readonly selectedTeamId?: string | undefined;
  readonly onSelectedTeamIdChange?: ((teamId: string) => void) | undefined;
  readonly injectPriorSummary?: boolean | undefined;
  readonly onInjectPriorSummaryChange?: ((enabled: boolean) => void) | undefined;
}

function DagExecutionPolicySection(props: ScheduledActionDetailsProps): ReactElement {
  const { t } = useTranslation();
  const writeAccess = props.dagWriteAccess;
  return (
    <div className="space-y-3 p-3.5 rounded-2xl bg-[var(--secondary)]/55 border border-[var(--card-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--foreground)]">{t('admin.scheduledDetails.orchestrationMode')}</span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium">
          <GitBranchIcon className="w-3.5 h-3.5" />
          <span>{t('admin.scheduledDetails.stagedDag')}</span>
        </span>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[var(--foreground)]">{t('admin.scheduledDetails.accessPolicy')}</span>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('admin.scheduledDetails.accessPolicy')}>
          <button
            type="button"
            aria-pressed={!writeAccess}
            onClick={() => props.onDagWriteAccessChange(false)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              !writeAccess
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('admin.scheduledDetails.readOnly')}
          </button>
          <button
            type="button"
            aria-pressed={writeAccess}
            onClick={() => props.onDagWriteAccessChange(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              writeAccess
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('admin.scheduledDetails.writeLease')}
          </button>
        </div>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {writeAccess ? t('admin.scheduledDetails.writeLeaseHint') : t('admin.scheduledDetails.readOnlyHint')}
        </p>
      </div>

      {!props.workspaceScopeReady ? (
        <p role="alert" className="text-xs text-[var(--error)]">{t('admin.scheduledDetails.workspaceRequired')}</p>
      ) : null}
    </div>
  );
}

function DiscussionScheduleSection(props: ScheduledActionDetailsProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const scheduleModelIds = getScheduleDiscussionModelIds(modelCatalog);
  const rounds = props.discussionMaxRounds || SCHEDULE_DISCUSSION_MAX_ROUNDS;
  const webSearch = props.discussionEnableWebSearch;
  return (
    <div className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--secondary)]/55 border border-[var(--card-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label={t('admin.scheduledDetails.maxRounds')}>
          <span className="text-xs font-medium text-[var(--foreground)] mr-1">{t('admin.scheduledDetails.rounds')}</span>
          {ROUND_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={rounds === option}
              onClick={() => props.onDiscussionMaxRoundsChange(option)}
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs tabular-nums transition-colors ${
                rounds === option
                  ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                  : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
              }`}
            >
              {String(option)}R
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={webSearch}
          onClick={() => props.onDiscussionEnableWebSearchChange(!webSearch)}
          className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
            webSearch
              ? 'bg-[var(--link)]/15 text-[var(--link)] border-[var(--link)]/40'
              : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
          }`}
        >
          {webSearch ? t('admin.scheduledDetails.webSearchOn') : t('admin.scheduledDetails.webSearchOff')}
        </button>
      </div>
      <p className="text-xs text-[var(--muted-foreground)] tabular-nums">
        {t(webSearch ? 'admin.scheduledDetails.summaryWebOn' : 'admin.scheduledDetails.summaryWebOff', { models: scheduleModelIds.join(' · '), rounds })}
      </p>
    </div>
  );
}

export function ScheduledActionDetails(props: ScheduledActionDetailsProps): ReactElement {
  const { t } = useTranslation();
  const teamChoices = props.teamChoices ?? [];
  const selectedTeamId = props.selectedTeamId ?? '';
  const injectPriorSummary = props.injectPriorSummary ?? true;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
          {t('admin.scheduledDetails.skillPackage')}
          <select
            value={props.skillPackageId}
            onChange={(event) => props.onSkillPackageChange(event.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
          >
            <option value="">{t('admin.scheduledDetails.noPackage')}</option>
            {props.skillPackages.map((item) => (
              <option key={item.packageId} value={item.packageId}>
                ${item.packageId} · {item.displayName}
              </option>
            ))}
          </select>
        </label>

        {props.onSelectedTeamIdChange !== undefined ? (
          <label className="space-y-1 text-xs font-medium text-[var(--foreground)]">
            {t('admin.scheduledForm.teamLabel')}
            <select
              value={selectedTeamId}
              onChange={(event) => props.onSelectedTeamIdChange?.(event.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-normal"
            >
              <option value="">{t('admin.scheduledForm.noTeam')}</option>
              {teamChoices.map((team) => (
                <option key={team.teamId} value={team.teamId}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {selectedTeamId.length > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-[var(--link)]">
          <OrganizationHierarchyIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{t('admin.scheduledForm.teamConveneHint')}</span>
        </p>
      ) : null}

      {props.onInjectPriorSummaryChange !== undefined ? (
        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 cursor-pointer">
          <input
            type="checkbox"
            checked={injectPriorSummary}
            onChange={(event) => props.onInjectPriorSummaryChange?.(event.target.checked)}
            className="mt-0.5 rounded border-[var(--border)]"
          />
          <span className="space-y-0.5">
            <span className="block text-xs font-medium text-[var(--foreground)]">
              {t('admin.scheduledForm.injectPriorSummaryLabel')}
            </span>
            <span className="block text-[11px] text-[var(--muted-foreground)] leading-relaxed">
              {t('admin.scheduledForm.injectPriorSummaryHint')}
            </span>
          </span>
        </label>
      ) : null}

      {props.kind === 'dag' ? <DagExecutionPolicySection {...props} /> : null}
      {props.kind === 'discussion' ? <DiscussionScheduleSection {...props} /> : null}
    </div>
  );
}
