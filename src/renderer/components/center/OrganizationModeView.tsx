import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type {
  OrganizationLedgerSnapshot,
  OrganizationTeamLedgerView,
  ScheduleApprovalDecision,
  ScheduledJobItem,
} from '../../api/types';
import type { GatewayClient } from '../../api/gatewayClient';
import {
  collectUnavailableModelIds,
  type ModelAvailability,
} from '../../config/modelAvailability';
import { useModelCatalog } from '../../config/modelCatalog';
import type { RealtimeSyncStore } from '../../stores/realtimeSyncStore';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  OrganizationHierarchyIcon,
  RefreshIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_CARD } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import {
  CeoOnboardingWizard,
  type CeoMissionExecutionMode,
  type CeoMissionLaunchPayload,
  type CeoPermissionLevel,
  type CeoWorkspaceOption,
} from './CeoOnboardingWizard';
import { CeoOperationsDashboard } from './CeoOperationsDashboard';
import { OrganizationLeadershipTab } from './OrganizationLeadershipTab';
import { OrganizationTeamsTab } from './OrganizationTeamsTab';
import type { TeamLaunchDagRequest } from './organizationTeamExecution';
import {
  MAX_TEAMS_CAP,
  MAX_TEAM_MEMBERS_CAP,
  MAX_UNIQUE_AGENTS_CAP,
  capFillToneClass,
  countUniqueLogicalAgents,
  formatErrorText,
} from './organizationLedgerUi';
import { TeamBuilderForm } from './TeamBuilderForm';

type ActionResult = void | Promise<void>;

export interface OrganizationModeViewProps {
  readonly client: GatewayClient;
  readonly realtimeStore: RealtimeSyncStore;
  readonly workspaceName: string;
  readonly workspaceId: string | null;
  readonly workspaceScopeAvailable?: boolean | undefined;
  readonly ledger: OrganizationLedgerSnapshot | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly onRefresh: () => void;
  readonly onRetireTeam: (teamId: string, expectedTeamRevision: number) => ActionResult;
  readonly onFailoverLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => ActionResult;
  readonly onVacateLeadership: (
    teamId: string | null,
    expectedLeadershipRevision: number,
  ) => ActionResult;
  readonly workspaces?: readonly CeoWorkspaceOption[] | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly modelAvailability?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeExcludedModelIds?: ((nextExcludedIds: readonly string[]) => void) | undefined;
  readonly permissionLevel?: CeoPermissionLevel | undefined;
  readonly onChangePermissionLevel?: ((nextLevel: CeoPermissionLevel) => void) | undefined;
  readonly executionMode?: CeoMissionExecutionMode | undefined;
  readonly onSelectWorkspace?: ((workspaceId: string) => void) | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
  readonly onCreateProject?:
    | ((input: { readonly displayName: string; readonly hostPath: string }) => Promise<void>)
    | undefined;
  readonly onLaunchMission?: ((payload: CeoMissionLaunchPayload) => Promise<void> | void) | undefined;
  readonly onLaunchTeamDag?: ((request: TeamLaunchDagRequest) => ActionResult) | undefined;
  readonly onStartTeamDiscussion?: ((entry: OrganizationTeamLedgerView) => void) | undefined;
  readonly nativePickerAvailable?: boolean | undefined;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onDecideScheduleApproval?: (
    (scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>
  ) | undefined;
  readonly onOpenScheduledView?: (() => void) | undefined;
  readonly onOpenTeamSchedule?: ((teamId: string) => void) | undefined;
}

type OrganizationTab = 'teams' | 'election';
type RunAction = (key: string, action: () => ActionResult) => Promise<void>;

const TABS = [
  { id: 'teams', labelKey: 'organization.view.tabTeams' },
  { id: 'election', labelKey: 'organization.view.tabElection' },
] as const satisfies readonly { readonly id: OrganizationTab; readonly labelKey: string }[];

function filterWorkspaceOrganizationSchedules(
  schedules: readonly ScheduledJobItem[] | undefined,
  workspaceId: string | null,
  ledger: OrganizationLedgerSnapshot | null,
): readonly ScheduledJobItem[] {
  if (schedules === undefined || schedules.length === 0) return [];
  if (workspaceId === null) return schedules;
  const workspaceTeamIds = new Set(ledger?.teams.map((entry) => entry.team.teamId) ?? []);
  return schedules.filter(
    (item) =>
      item.workspaceId === workspaceId ||
      (item.teamId !== null && workspaceTeamIds.has(item.teamId)),
  );
}

function HardCapsStatusStrip({
  ledger,
  workspaceReady,
}: {
  readonly ledger: OrganizationLedgerSnapshot | null;
  readonly workspaceReady: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const teamCount = ledger?.teams.length ?? 0;
  const uniqueAgentCount = useMemo(() => countUniqueLogicalAgents(ledger), [ledger]);
  const maxTeamMembers = useMemo(
    () => (ledger?.teams ?? []).reduce((max, item) => Math.max(max, item.activeMembers.length), 0),
    [ledger],
  );
  const orchestratorLabel =
    ledger?.workspaceLeadership?.leaderDisplayName ??
    t(workspaceReady ? 'organization.caps.awaitingAssignment' : 'organization.caps.noWorkspace');

  const teamPct = Math.min(100, Math.round((teamCount / MAX_TEAMS_CAP) * 100));
  const agentPct = Math.min(100, Math.round((uniqueAgentCount / MAX_UNIQUE_AGENTS_CAP) * 100));
  const memberPct = Math.min(100, Math.round((maxTeamMembers / MAX_TEAM_MEMBERS_CAP) * 100));

  return (
    <section
      aria-label={t('organization.caps.aria')}
      data-testid="org-hard-caps-strip"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
    >
      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.caps.orchestrator')}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--link-soft)] text-[var(--link)]">
            {t('organization.caps.soleCoordinator')}
          </span>
        </div>
        <div className="text-xs font-semibold text-[var(--foreground)] truncate">{orchestratorLabel}</div>
        <div className="text-[11px] text-[var(--muted-foreground)]">
          {t('organization.caps.orchestratorScope')}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.caps.teamCap')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {`${String(teamCount)} / ${String(MAX_TEAMS_CAP)}`}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">
          {t('organization.caps.teamCapDetail', { n: teamCount })}
        </div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.teamCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_TEAMS_CAP}
          aria-valuenow={Math.min(teamCount, MAX_TEAMS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(teamCount, MAX_TEAMS_CAP)}`}
            style={{ width: `${String(teamPct)}%` }}
          />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.caps.agentCap')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {`${String(uniqueAgentCount)} / ${String(MAX_UNIQUE_AGENTS_CAP)}`}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">
          {t('organization.caps.agentCapDetail', { n: uniqueAgentCount })}
        </div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.agentCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_UNIQUE_AGENTS_CAP}
          aria-valuenow={Math.min(uniqueAgentCount, MAX_UNIQUE_AGENTS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(uniqueAgentCount, MAX_UNIQUE_AGENTS_CAP)}`}
            style={{ width: `${String(agentPct)}%` }}
          />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('organization.caps.memberCap')}
          </span>
          <span className="text-xs font-semibold tabular-nums text-[var(--foreground)]">
            {t('organization.caps.memberCapValue', {
              current: maxTeamMembers,
              max: MAX_TEAM_MEMBERS_CAP,
            })}
          </span>
        </div>
        <div className="text-[11px] text-[var(--foreground)]">
          {t('organization.caps.memberCapDetail')}
        </div>
        <div
          role="progressbar"
          aria-label={t('organization.caps.memberCapGauge')}
          aria-valuemin={0}
          aria-valuemax={MAX_TEAM_MEMBERS_CAP}
          aria-valuenow={Math.min(maxTeamMembers, MAX_TEAM_MEMBERS_CAP)}
          className="h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ${capFillToneClass(maxTeamMembers, MAX_TEAM_MEMBERS_CAP)}`}
            style={{ width: `${String(memberPct)}%` }}
          />
        </div>
      </div>
    </section>
  );
}

function Phase14GovernancePanel(): ReactElement {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(true);

  return (
    <section
      aria-label={t('organization.phase14.aria')}
      data-testid="org-phase14-governance-panel"
      className={`${TW_CARD} p-5 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldIcon className="w-4 h-4 text-[var(--foreground)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('organization.phase14.title')}
          </h3>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="org-phase14-panel-body"
          onClick={() => {
            setExpanded((prev) => !prev);
          }}
          className={TW_BTN_SECONDARY}
        >
          {expanded ? (
            <ChevronDownIcon className="w-3.5 h-3.5" />
          ) : (
            <ChevronRightIcon className="w-3.5 h-3.5" />
          )}
          <span>{t(expanded ? 'organization.phase14.collapse' : 'organization.phase14.expand')}</span>
        </button>
      </div>

      {expanded ? (
        <div id="org-phase14-panel-body" className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">
                {t('organization.phase14.bootstrapTitle')}
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--secondary)] text-[var(--muted-foreground)]">
                Phase 1–2
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.bootstrap1')}</li>
              <li className="text-[11px] text-[var(--foreground)]">
                {t('organization.phase14.bootstrap2')}
              </li>
              <li>{t('organization.phase14.bootstrap3')}</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">
                {t('organization.phase14.recallTitle')}
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--link-soft)] text-[var(--link)]">
                Phase 3
              </span>
            </div>
            <ol className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.recall1')}</li>
              <li>{t('organization.phase14.recall2')}</li>
              <li>{t('organization.phase14.recall3')}</li>
              <li>{t('organization.phase14.recall4')}</li>
            </ol>
          </div>

          <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--foreground)]">
                {t('organization.phase14.mobilityTitle')}
              </h4>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--success-soft)] text-[var(--success)]">
                Phase 4
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
              <li>{t('organization.phase14.mobility1')}</li>
              <li>{t('organization.phase14.mobility2')}</li>
              <li>{t('organization.phase14.mobility3')}</li>
              <li>{t('organization.phase14.mobility4')}</li>
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Organization ledger view: live teams, WorkCredit provenance, leadership state, and operator recovery. */
export function OrganizationModeView({
  client,
  realtimeStore,
  workspaceName,
  workspaceId,
  workspaceScopeAvailable = false,
  ledger,
  loading,
  error,
  profiles,
  onRefresh,
  onRetireTeam,
  onFailoverLeadership,
  onVacateLeadership,
  workspaces,
  excludedModelIds: controlledExcludedModelIds,
  modelAvailability,
  onChangeExcludedModelIds,
  permissionLevel: controlledPermissionLevel,
  onChangePermissionLevel,
  executionMode = 'dag',
  onSelectWorkspace,
  onPickDirectory,
  onCreateProject,
  onLaunchMission,
  onLaunchTeamDag,
  onStartTeamDiscussion,
  nativePickerAvailable = true,
  schedules,
  onDecideScheduleApproval,
  onOpenScheduledView,
  onOpenTeamSchedule,
}: OrganizationModeViewProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const realtimeState = useSyncExternalStore(realtimeStore.subscribe, realtimeStore.getSnapshot);
  const [tab, setTab] = useState<OrganizationTab>('teams');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedLeadershipScopeKey, setSelectedLeadershipScopeKey] = useState('workspace');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localExcludedModelIds, setLocalExcludedModelIds] = useState<readonly string[]>([]);
  const [localPermissionLevel, setLocalPermissionLevel] =
    useState<CeoPermissionLevel>('workspace-write');
  const [activeMissionConfig, setActiveMissionConfig] = useState<CeoMissionLaunchPayload | null>(
    null,
  );
  const [wizardInitialStep, setWizardInitialStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizardModeOverride, setWizardModeOverride] = useState<'wizard' | 'dashboard' | null>(null);

  const effectiveExcludedModelIds = controlledExcludedModelIds ?? localExcludedModelIds;
  const lockedExcludedModelIds = useMemo(
    () => collectUnavailableModelIds(modelCatalog.models, modelAvailability),
    [modelCatalog.models, modelAvailability],
  );
  const combinedExcludedModelIds = useMemo(
    () => Array.from(new Set([...effectiveExcludedModelIds, ...lockedExcludedModelIds])),
    [effectiveExcludedModelIds, lockedExcludedModelIds],
  );
  const workspaceSchedules = useMemo(
    () => filterWorkspaceOrganizationSchedules(schedules, workspaceId, ledger),
    [schedules, workspaceId, ledger],
  );
  const effectivePermissionLevel = controlledPermissionLevel ?? localPermissionLevel;

  const handleExcludedModelIdsChange = (nextExcludedIds: readonly string[]): void => {
    setLocalExcludedModelIds(nextExcludedIds);
    onChangeExcludedModelIds?.(nextExcludedIds);
  };

  const handlePermissionLevelChange = (nextLevel: CeoPermissionLevel): void => {
    setLocalPermissionLevel(nextLevel);
    onChangePermissionLevel?.(nextLevel);
  };

  useEffect(() => {
    if (!builderOpen) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setBuilderOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [builderOpen]);

  const run: RunAction = async (key, action) => {
    setBusyKey(key);
    setActionError(null);
    try {
      await action();
    } catch (failure: unknown) {
      setActionError(formatErrorText(failure));
    } finally {
      setBusyKey(null);
    }
  };

  const workspaceReady = workspaceId !== null;
  const teams = ledger?.teams ?? [];
  const isWizardVisible =
    wizardModeOverride !== null
      ? wizardModeOverride === 'wizard'
      : !workspaceReady || (ledger !== null && teams.length === 0);

  const handleCompleteOnboarding = async (payload: CeoMissionLaunchPayload): Promise<void> => {
    if (onLaunchMission !== undefined) {
      await onLaunchMission(payload);
    }
    setActiveMissionConfig(payload);
    setWizardModeOverride('dashboard');
  };

  return (
    <section aria-label={t('organization.view.aria')} className="flex-1 overflow-y-auto codex-scroll">
      <div className="w-full px-8 py-6 space-y-5">
        <header className="space-y-3 pb-4 border-b border-[var(--card-border)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-semibold text-[var(--foreground)]">
                  {t('pages.organizationTitle')}
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--secondary)] text-xs text-[var(--muted-foreground)]">
                  <span>{t('organization.view.activeWorkspace')}</span>
                  <span className="font-medium text-[var(--foreground)]">{workspaceName}</span>
                </span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {t('organization.view.subtitle')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="org-toggle-onboarding-wizard"
                aria-pressed={isWizardVisible}
                onClick={() => {
                  setWizardInitialStep(1);
                  setWizardModeOverride(isWizardVisible ? 'dashboard' : 'wizard');
                }}
                className={TW_BTN_SECONDARY}
              >
                <span>
                  {t(isWizardVisible ? 'organization.view.showDashboard' : 'organization.view.showWizard')}
                </span>
              </button>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className={TW_BTN_SECONDARY}
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>{t(loading ? 'common.loading' : 'common.refresh')}</span>
              </button>
              <button
                type="button"
                disabled={!workspaceReady}
                onClick={() => {
                  setBuilderOpen(true);
                }}
                className={TW_BTN_PRIMARY}
              >
                <span>{t('organization.view.newTeam')}</span>
              </button>
            </div>
          </div>

          <ul className="flex flex-wrap items-center gap-2 text-xs">
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.capPolicyRule', { maxMembers: MAX_TEAM_MEMBERS_CAP })}
            </li>
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.electionSla')}
            </li>
            <li className="px-3 py-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">
              {t('organization.view.sessionAnchorRule')}
            </li>
          </ul>
        </header>

        <HardCapsStatusStrip ledger={ledger} workspaceReady={workspaceReady} />

        <AnimatePresence initial={false}>
          {isWizardVisible ? (
            <motion.div
              key="ceo-onboarding-flow"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <CeoOnboardingWizard
                key={`wizard-step-${String(wizardInitialStep)}`}
                workspaceId={workspaceId}
                workspaceName={workspaceName}
                workspaces={workspaces}
                initialStep={wizardInitialStep}
                excludedModelIds={effectiveExcludedModelIds}
                lockedExcludedModelIds={lockedExcludedModelIds}
                permissionLevel={effectivePermissionLevel}
                executionMode={executionMode}
                nativePickerAvailable={nativePickerAvailable}
                onChangeExcludedModelIds={handleExcludedModelIdsChange}
                onChangePermissionLevel={handlePermissionLevelChange}
                onSelectWorkspace={onSelectWorkspace}
                onPickDirectory={onPickDirectory}
                onCreateProject={onCreateProject}
                onCompleteOnboarding={handleCompleteOnboarding}
                onSkipToDashboard={
                  teams.length > 0 || activeMissionConfig !== null
                    ? () => {
                        setWizardModeOverride('dashboard');
                      }
                    : undefined
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key="ceo-operations-dashboard-flow"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <CeoOperationsDashboard
                client={client}
                realtimeStore={realtimeStore}
                workspaceId={workspaceId}
                workspaceName={workspaceName}
                ledger={ledger}
                activeMissionConfig={activeMissionConfig}
                excludedModelIds={effectiveExcludedModelIds}
                lockedExcludedModelIds={lockedExcludedModelIds}
                permissionLevel={effectivePermissionLevel}
                executionMode={activeMissionConfig?.executionMode ?? executionMode}
                onChangeExcludedModelIds={handleExcludedModelIdsChange}
                onChangePermissionLevel={handlePermissionLevelChange}
                onReopenWizard={(step = 1) => {
                  setWizardInitialStep(step);
                  setWizardModeOverride('wizard');
                }}
                onOpenTeamBuilderModal={() => {
                  setBuilderOpen(true);
                }}
                schedules={workspaceSchedules}
                onDecideScheduleApproval={onDecideScheduleApproval}
                onOpenScheduledView={onOpenScheduledView}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {error !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5" />
            <span>{error}</span>
          </div>
        ) : null}
        {actionError !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5" />
            <span>{actionError}</span>
          </div>
        ) : null}

        <div
          role="tablist"
          aria-label={t('organization.view.tabsAria')}
          className="flex flex-wrap items-center gap-1 border-b border-[var(--card-border)]"
        >
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`org-tab-${item.id}`}
                aria-selected={active}
                aria-controls={`org-panel-${item.id}`}
                onClick={() => {
                  setTab(item.id);
                }}
                className={
                  active
                    ? 'px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] border-b-2 border-[var(--foreground)] -mb-px'
                    : 'px-3.5 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] border-b-2 border-transparent -mb-px transition-colors duration-150'
                }
              >
                {t(item.labelKey)}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`}>
          {ledger === null ? (
            <div className={`${TW_CARD} p-6 text-center space-y-2`}>
              <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
                <OrganizationHierarchyIcon className="w-4 h-4" />
              </div>
              <div className="text-sm font-medium text-[var(--foreground)]">
                {t(loading ? 'organization.view.loadingGovernance' : 'organization.view.noGovernance')}
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {t('organization.view.noGovernanceHint')}
              </p>
            </div>
          ) : tab === 'teams' ? (
            <OrganizationTeamsTab
              ledger={ledger}
              profiles={profiles}
              workspaceScopeAvailable={workspaceScopeAvailable}
              busyKey={busyKey}
              mutationsLocked={realtimeState.mutationsLocked}
              run={run}
              onRetireTeam={onRetireTeam}
              onInspectTeamLeadership={(teamId) => {
                setSelectedLeadershipScopeKey(`team:${teamId}`);
                setTab('election');
              }}
              onOpenBuilder={() => {
                setBuilderOpen(true);
              }}
              onLaunchTeamDag={onLaunchTeamDag}
              onStartTeamDiscussion={onStartTeamDiscussion}
              schedules={workspaceSchedules}
              onOpenTeamSchedule={onOpenTeamSchedule}
            />
          ) : (
            <OrganizationLeadershipTab
              ledger={ledger}
              selectedScopeKey={selectedLeadershipScopeKey}
              onSelectScopeKey={setSelectedLeadershipScopeKey}
              busyKey={busyKey}
              mutationsLocked={realtimeState.mutationsLocked}
              run={run}
              onFailoverLeadership={onFailoverLeadership}
              onVacateLeadership={onVacateLeadership}
            />
          )}
        </div>

        <Phase14GovernancePanel />
      </div>

      {builderOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('organization.view.builderTitle')}
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto codex-scroll rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-floating)] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                {t('organization.view.builderTitle')}
              </h3>
              <button
                type="button"
                aria-label={t('organization.view.closeBuilder')}
                onClick={() => {
                  setBuilderOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <TeamBuilderForm
              profiles={profiles}
              excludedModelIds={combinedExcludedModelIds}
              onCancel={() => {
                setBuilderOpen(false);
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
