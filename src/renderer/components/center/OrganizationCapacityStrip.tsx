import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import { TW_SUB_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import { resolveProfileModelBadge } from './organization/organizationModelBadges';
import { resolveProfileName } from './organizationLedgerUi';
import { normalizePersonaSkillId } from './personaSkillOptions';

function UsageTile(props: {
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
    <div data-testid={props.testId} className={`${TW_SUB_CARD} px-3.5 py-3 space-y-1.5`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{props.label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
          {t('organization.overview.usage', { used: props.used, limit: props.limit })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={props.label}
        aria-valuemin={0}
        aria-valuemax={props.limit}
        aria-valuenow={Math.min(props.used, props.limit)}
        className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
      >
        <div
          className={`h-full rounded-full ${reached ? 'bg-[var(--warning)]' : 'bg-[var(--foreground)]'}`}
          style={{ width: `${String(pct)}%` }}
        />
      </div>
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {reached ? (
          <span className="font-semibold text-[var(--foreground)]">{`${t('organization.overview.limitReached')} · `}</span>
        ) : null}
        {props.hint}
      </div>
    </div>
  );
}

/** Caps and the Orchestrator at a glance, straight from the ledger's capacity object. */
export function OrganizationCapacityStrip({
  ledger,
  profiles,
}: {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
}): ReactElement {
  const { t } = useTranslation();
  const { capacity, organization } = ledger;
  const orchestratorProfile = profiles.find(
    (profile) => profile.profileId === organization.orchestrator.profileId,
  );
  const orchestratorBadge = resolveProfileModelBadge(orchestratorProfile);
  const orchestratorPersona = normalizePersonaSkillId(orchestratorProfile?.personaSkillId);
  return (
    <section aria-label={t('organization.overview.aria')} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <div className={`${TW_SUB_CARD} px-3.5 py-3 space-y-1.5`}>
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {t('organization.overview.orchestrator')}
        </span>
        <div data-testid="org-orchestrator-name" className="text-xs font-semibold text-[var(--foreground)] truncate">
          {resolveProfileName(profiles, organization.orchestrator.profileId, organization.orchestrator.displayName)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <OrganizationModelPill badge={orchestratorBadge} />
          {orchestratorPersona !== null ? (
            <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)] truncate max-w-full">
              {orchestratorPersona}
            </span>
          ) : null}
        </div>
        <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.overview.orchestratorHint')}</div>
      </div>
      <UsageTile
        testId="org-cap-teams"
        label={t('organization.overview.teams')}
        used={capacity.teamsUsed}
        limit={capacity.teamsLimit}
        hint={t('organization.overview.teamsHint')}
      />
      <UsageTile
        testId="org-cap-agents"
        label={t('organization.overview.agents')}
        used={capacity.agentsUsed}
        limit={capacity.agentsLimit}
        hint={t('organization.overview.agentsHint')}
      />
      <div className={`${TW_SUB_CARD} px-3.5 py-3 space-y-1.5`}>
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('organization.overview.perTeam')}</span>
        <div data-testid="org-cap-per-team" className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
          {t('organization.overview.perTeamValue', { max: capacity.teamMembersLimit })}
        </div>
        <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.overview.perTeamHint')}</div>
      </div>
    </section>
  );
}
