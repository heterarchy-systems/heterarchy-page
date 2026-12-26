import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { UpdateProfileConfigRequest } from '../../api/types';
import { OrganizationHierarchyIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { OrchestratorModelInlineEditor } from './organization/OrchestratorModelInlineEditor';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import { resolveProfileModelBadge } from './organization/organizationModelBadges';
import { resolveProfileName } from './organizationLedgerUi';
import { normalizePersonaSkillId } from './personaSkillOptions';

function InlineUsageMetric(props: {
  readonly testId: string;
  readonly label: string;
  readonly used: number;
  readonly limit: number;
  readonly hint: string;
}): ReactElement {
  const { t } = useTranslation();
  const reached = props.used >= props.limit;
  const pct = props.limit > 0 ? Math.min(100, Math.round((props.used / props.limit) * 100)) : 100;

  return (
    <div
      data-testid={props.testId}
      title={props.hint}
      className="inline-flex items-center gap-2"
    >
      <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{props.label}</span>
      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
        {t('organization.overview.usage', { used: props.used, limit: props.limit })}
      </span>
      <div
        role="progressbar"
        aria-label={props.label}
        aria-valuemin={0}
        aria-valuemax={props.limit}
        aria-valuenow={Math.min(props.used, props.limit)}
        className="w-12 h-1 rounded-full bg-[var(--secondary)] overflow-hidden"
      >
        <div
          className={`h-full rounded-full ${reached ? 'bg-[var(--warning)]' : 'bg-[var(--foreground)]'}`}
          style={{ width: `${String(pct)}%` }}
        />
      </div>
      {reached ? (
        <span className="text-[11px] font-semibold text-[var(--warning)]">
          {t('organization.overview.limitReached')}
        </span>
      ) : null}
    </div>
  );
}

/** Single-row mission control telemetry bar: orchestrator identity + organization capacity quotas. */
export function OrganizationCapacityStrip({
  ledger,
  profiles,
  readOnly = false,
  onUpdateProfile,
}: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly readOnly?: boolean | undefined;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { capacity, organization } = ledger;
  const orchestratorProfile = profiles.find(
    (profile) => profile.profileId === organization.orchestrator.profileId,
  );
  const orchestratorBadge = resolveProfileModelBadge(orchestratorProfile);
  const orchestratorPersona = normalizePersonaSkillId(orchestratorProfile?.personaSkillId);
  const orchestratorName = resolveProfileName(
    profiles,
    organization.orchestrator.profileId,
    organization.orchestrator.displayName,
  );

  return (
    <section
      aria-label={t('organization.overview.aria')}
      className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-1"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span
          title={t('organization.overview.orchestratorHint')}
          className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-medium text-[var(--muted-foreground)]"
        >
          <OrganizationHierarchyIcon className="w-3.5 h-3.5 text-[var(--foreground)]" />
          <span>{t('organization.overview.orchestrator')}</span>
        </span>
        <span
          data-testid="org-orchestrator-name"
          className="text-xs font-semibold text-[var(--foreground)] truncate"
        >
          {orchestratorName}
        </span>
        <OrganizationModelPill badge={orchestratorBadge} />
        <OrchestratorModelInlineEditor
          profile={orchestratorProfile}
          orchestratorName={orchestratorName}
          readOnly={readOnly}
          testIdPrefix="org-strip-orchestrator-model"
          onUpdateProfile={onUpdateProfile}
        />
        {orchestratorPersona !== null ? (
          <span className="max-w-48 px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)] truncate">
            {orchestratorPersona}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 shrink-0">
        <InlineUsageMetric
          testId="org-cap-teams"
          label={t('organization.overview.teams')}
          used={capacity.teamsUsed}
          limit={capacity.teamsLimit}
          hint={t('organization.overview.teamsHint')}
        />
        <InlineUsageMetric
          testId="org-cap-agents"
          label={t('organization.overview.agents')}
          used={capacity.agentsUsed}
          limit={capacity.agentsLimit}
          hint={t('organization.overview.agentsHint')}
        />
        <div
          title={t('organization.overview.perTeamHint')}
          className="inline-flex items-center gap-1.5"
        >
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.overview.perTeam')}
          </span>
          <span
            data-testid="org-cap-per-team"
            className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]"
          >
            {t('organization.overview.perTeamValue', { max: capacity.teamMembersLimit })}
          </span>
        </div>
      </div>
    </section>
  );
}
