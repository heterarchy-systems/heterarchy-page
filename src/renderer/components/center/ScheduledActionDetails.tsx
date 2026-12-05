import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SCHEDULE_DISCUSSION_MAX_ROUNDS,
  getScheduleDiscussionModelIds,
} from '../../api/scheduledActionBuilder';
import { useModelCatalog } from '../../config/modelCatalog';
import type { SkillPackageItem, ScheduledExecutionKind } from '../../api/types';
import { GitBranchIcon, SwarmNodesIcon } from '../icons/MonolineIcons';

const ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface ScheduledActionDetailsProps {
  readonly kind: ScheduledExecutionKind;
  readonly skillPackages: readonly SkillPackageItem[];
  readonly skillPackageId: string;
  readonly onSkillPackageChange: (value: string) => void;
  readonly workspaceScopeReady: boolean;
  readonly stagedDagWaves: boolean;
  readonly onStagedDagWavesChange: (staged: boolean) => void;
  readonly swarmWriteAccess: boolean;
  readonly onSwarmWriteAccessChange: (writeAccess: boolean) => void;
  readonly discussionMaxRounds: number;
  readonly onDiscussionMaxRoundsChange: (rounds: number) => void;
  readonly discussionEnableWebSearch: boolean;
  readonly onDiscussionEnableWebSearchChange: (enabled: boolean) => void;
}

function SwarmExecutionPolicySection(props: ScheduledActionDetailsProps): ReactElement {
  const { t } = useTranslation();
  const stagedDag = props.stagedDagWaves;
  const writeAccess = props.swarmWriteAccess;
  return (
    <div className="space-y-3 p-3.5 rounded-2xl bg-[var(--secondary)]/55 border border-[var(--card-border)]">
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[var(--foreground)]">{t('admin.scheduledDetails.orchestrationMode')}</span>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('admin.scheduledDetails.orchestrationMode')}>
          <button
            type="button"
            aria-pressed={!stagedDag}
            onClick={() => props.onStagedDagWavesChange(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              !stagedDag
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <SwarmNodesIcon className="w-3.5 h-3.5" />
            <span>{t('admin.scheduledDetails.autonomousSwarm')}</span>
          </button>
          <button
            type="button"
            aria-pressed={stagedDag}
            onClick={() => props.onStagedDagWavesChange(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              stagedDag
                ? 'bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]'
                : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
            }`}
          >
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>{t('admin.scheduledDetails.stagedDag')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[var(--foreground)]">{t('admin.scheduledDetails.accessPolicy')}</span>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('admin.scheduledDetails.accessPolicy')}>
          <button
            type="button"
            aria-pressed={!writeAccess}
            onClick={() => props.onSwarmWriteAccessChange(false)}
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
            onClick={() => props.onSwarmWriteAccessChange(true)}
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
  return (
    <>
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
      {props.kind === 'swarm' ? <SwarmExecutionPolicySection {...props} /> : null}
      {props.kind === 'discussion' ? <DiscussionScheduleSection {...props} /> : null}
    </>
  );
}
