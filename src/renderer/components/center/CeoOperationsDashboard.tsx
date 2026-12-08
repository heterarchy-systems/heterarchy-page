import { useMemo, useState, type ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../api/gatewayClient';
import type {
  OrganizationLedgerSnapshot,
  ScheduleApprovalDecision,
  ScheduledJobItem,
} from '../../api/types';
import type { RealtimeSyncStore } from '../../stores/realtimeSyncStore';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_MODAL_BACKDROP,
  TW_MODAL_GROUP_LIST,
  TW_MODAL_SURFACE,
  TW_SUB_CARD,
} from '../../styles/twTokens';
import { ProviderBadgeIcon } from '../common/ProviderBadgeIcon';
import {
  GitBranchIcon,
  RefreshIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import type {
  CeoMissionExecutionMode,
  CeoMissionLaunchPayload,
  CeoPermissionLevel,
} from './CeoOnboardingWizard';
import { CeoDagProgressPanel } from './CeoDagProgressPanel';
import { CeoScheduleApprovalAlertBar } from './CeoScheduleApprovalAlertBar';
import { ExcludedModelsPicker } from './ExcludedModelsPicker';
import { computeProviderExclusionBatch } from './excludedModelBatch';
import { isModelExcluded } from './orchestrationPromptBuilders';

export interface CeoOperationsDashboardProps {
  readonly client: GatewayClient;
  readonly realtimeStore: RealtimeSyncStore;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly ledger: OrganizationLedgerSnapshot | null;
  readonly activeMissionConfig: CeoMissionLaunchPayload | null;
  readonly excludedModelIds: readonly string[];
  readonly lockedExcludedModelIds?: readonly string[] | undefined;
  readonly permissionLevel: CeoPermissionLevel;
  readonly executionMode: CeoMissionExecutionMode;
  readonly onChangeExcludedModelIds: (nextExcludedIds: readonly string[]) => void;
  readonly onChangePermissionLevel: (nextLevel: CeoPermissionLevel) => void;
  readonly onReopenWizard: (step?: 1 | 2 | 3 | 4) => void;
  readonly onOpenTeamBuilderModal: () => void;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
  readonly onDecideScheduleApproval?: (
    (scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>
  ) | undefined;
  readonly onOpenScheduledView?: (() => void) | undefined;
}

function CeoFullAccessConfirmModal({
  open,
  onCancel,
  onConfirm,
}: {
  readonly open: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('organization.permission.confirmTitle')}
        className={`${TW_MODAL_SURFACE} max-w-md space-y-4`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#7c3aed]/15 text-[#7c3aed] flex items-center justify-center shrink-0">
            <ShieldIcon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t('organization.permission.confirmTitle')}
            </h3>
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('organization.dashboard.fullAccessDesc')}
            </p>
          </div>
        </div>

        <div className={TW_MODAL_GROUP_LIST}>
          <div className="px-3.5 py-2.5 text-xs text-[var(--foreground)]">
            {t('organization.dashboard.fullAccessRisk')}
          </div>
          <div className="px-3.5 py-2.5 text-xs text-[var(--muted-foreground)] border-t border-[var(--card-border)]">
            {t('organization.dashboard.fullAccessPolicy')}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className={TW_BTN_CANCEL_PILL}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            data-testid="ceo-confirm-full-access-btn"
            onClick={onConfirm}
            className={TW_BTN_DANGER_CONFIRM_PILL}
          >
            {t('organization.dashboard.confirmFullAccess')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CeoOperationsDashboard({
  client,
  realtimeStore,
  workspaceId,
  workspaceName,
  ledger,
  activeMissionConfig,
  excludedModelIds,
  lockedExcludedModelIds = [],
  permissionLevel,
  onChangeExcludedModelIds,
  onChangePermissionLevel,
  onReopenWizard,
  onOpenTeamBuilderModal,
  schedules,
  onDecideScheduleApproval,
  onOpenScheduledView,
}: CeoOperationsDashboardProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const effectiveExcludedModelIds = useMemo(
    () => Array.from(new Set([...excludedModelIds, ...lockedExcludedModelIds])),
    [excludedModelIds, lockedExcludedModelIds],
  );
  const allowedModels = useMemo(() => {
    const filtered = modelCatalog.models.filter(
      (model) => !isModelExcluded(model.id, effectiveExcludedModelIds),
    );
    return filtered.length > 0 ? filtered : [modelCatalog.defaultModel];
  }, [modelCatalog.models, modelCatalog.defaultModel, effectiveExcludedModelIds]);

  const teams = useMemo(() => ledger?.teams ?? [], [ledger]);

  const orchestratorInfo = useMemo(() => {
    if (activeMissionConfig !== null) {
      const modelSpec =
        allowedModels.find((model) => model.id === activeMissionConfig.orchestratorModelId) ??
        allowedModels[0] ??
        modelCatalog.defaultModel;
      const effect = modelSpec.effects.includes(activeMissionConfig.orchestratorEffect)
        ? activeMissionConfig.orchestratorEffect
        : modelSpec.defaultEffect;
      return {
        name: activeMissionConfig.orchestratorName,
        modelId: modelSpec.id,
        provider: modelSpec.provider,
        effect,
      };
    }
    const configuredName = ledger?.workspaceLeadership?.leaderDisplayName ?? undefined;
    const fallbackModel = allowedModels[0] ?? modelCatalog.defaultModel;
    return {
      name:
        configuredName !== undefined && configuredName.trim().length > 0
          ? configuredName
          : `${fallbackModel.displayName} Orchestrator`,
      modelId: fallbackModel.id,
      provider: fallbackModel.provider,
      effect: fallbackModel.defaultEffect,
    };
  }, [activeMissionConfig, allowedModels, ledger?.workspaceLeadership?.leaderDisplayName, modelCatalog.defaultModel]);

  const activeMissionSummary = useMemo(() => {
    if (activeMissionConfig !== null && activeMissionConfig.missionPrompt.trim().length > 0) {
      return activeMissionConfig.missionPrompt;
    }
    return (
      teams.find((entry) => entry.team.purpose.trim().length > 0)?.team.purpose ??
      t('organization.dashboard.noMission')
    );
  }, [activeMissionConfig, teams, t]);

  const [excludedDrawerOpen, setExcludedDrawerOpen] = useState(false);
  const [pendingFullAccessConfirm, setPendingFullAccessConfirm] = useState(false);

  const handleToggleExcludedModel = (modelId: string): void => {
    if (isModelExcluded(modelId, lockedExcludedModelIds)) {
      return;
    }
    const isExcluded = isModelExcluded(modelId, excludedModelIds);
    if (isExcluded) {
      onChangeExcludedModelIds(
        excludedModelIds.filter((id) => id.trim().toLowerCase() !== modelId.trim().toLowerCase()),
      );
      return;
    }
    const remainingAllowed = modelCatalog.models.filter(
      (model) => !isModelExcluded(model.id, [...effectiveExcludedModelIds, modelId]),
    );
    if (!modelCatalog.loaded || remainingAllowed.length === 0) {
      return;
    }
    onChangeExcludedModelIds([...excludedModelIds, modelId]);
  };

  const handleToggleExcludedProvider = (
    _provider: ModelProviderFamilyTab,
    nextExclude: boolean,
    providerModels: readonly BenchmarkModelSpec[],
  ): void => {
    if (!modelCatalog.loaded) return;
    const batch = computeProviderExclusionBatch({
      allModels: modelCatalog.models,
      currentManualExclusions: excludedModelIds,
      lockedExcludedModelIds,
      providerModels,
      nextExclude,
    });
    if (batch.changed && !batch.blockedByMinOne) {
      onChangeExcludedModelIds(batch.nextManualExclusions);
    }
  };

  const handleSelectPermission = (nextLevel: CeoPermissionLevel): void => {
    if (nextLevel === 'full-access' && permissionLevel !== 'full-access') {
      setPendingFullAccessConfirm(true);
      return;
    }
    onChangePermissionLevel(nextLevel);
  };

  const permissionLabel = t(
    permissionLevel === 'full-access'
      ? 'approval.fullAccess'
      : permissionLevel === 'workspace-write'
        ? 'organization.permission.workspaceWrite'
        : 'organization.permission.readOnly',
  );

  return (
    <motion.div
      data-testid="ceo-operations-dashboard"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-4"
    >
      <CeoScheduleApprovalAlertBar
        schedules={schedules}
        onDecideScheduleApproval={onDecideScheduleApproval}
        onOpenScheduledView={onOpenScheduledView}
      />

      {/* Zone A: Executive Command Header */}
      <section
        aria-label={t('organization.dashboard.aria')}
        data-testid="ceo-executive-header"
        className={`${TW_CARD} p-5 space-y-4`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-[11px] font-semibold">
                <span>{t('organization.dashboard.stepBadge')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)]">
                <span>{t('organization.dashboard.ceoBadge')}</span>
              </span>
              
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--foreground)]">
                {activeMissionConfig?.teamName ?? t('organization.dashboard.defaultTeamName', { workspace: workspaceName })}
              </h3>
              <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--muted-foreground)]">
                {t('organization.dashboard.workspaceTag', { name: workspaceName })}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--link-soft)] text-[var(--link)] font-mono text-[11px] font-medium">
                <GitBranchIcon className="w-3.5 h-3.5" />
                <span>{t('organization.dashboard.modeDag')}</span>
              </span>
            </div>

            <p
              data-testid="ceo-active-mission-summary"
              className="text-xs text-[var(--muted-foreground)] line-clamp-2"
            >
              {activeMissionSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="ceo-open-onboarding-wizard"
              onClick={() => {
                onReopenWizard(1);
              }}
              className={TW_BTN_SECONDARY}
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{t('organization.dashboard.reopenWizard')}</span>
            </button>
            <button
              type="button"
              data-testid="ceo-open-manual-team-builder"
              onClick={onOpenTeamBuilderModal}
              className={TW_BTN_PRIMARY}
            >
              <span>{t('organization.dashboard.manualBuilder')}</span>
            </button>
          </div>
        </div>

        {/* Executive Guard Bar: Orchestrator, Permission Shield, Excluded Models Guard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--card-border)]">
          {/* Orchestrator Status */}
          <div className={`${TW_SUB_CARD} px-3.5 py-2.5 flex items-center justify-between gap-2`}>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.dashboard.orchestrator')}</div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] truncate">
                <ProviderBadgeIcon
                  provider={orchestratorInfo.provider}
                  className="w-3.5 h-3.5 shrink-0"
                />
                <span className="truncate">{orchestratorInfo.name}</span>
              </div>
              <div className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                {`${orchestratorInfo.modelId} · ${formatNativeEffectTitle(orchestratorInfo.effect)}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onReopenWizard(2);
              }}
              className="px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] shrink-0"
            >
              {t('organization.dashboard.change')}
            </button>
          </div>

          {/* Permission Guard Pill (Full access purple shield for both Codex & AGY) */}
          <div className={`${TW_SUB_CARD} px-3.5 py-2.5 flex items-center justify-between gap-2`}>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.dashboard.permissionGuard')}</div>
              <div
                data-testid="ceo-permission-badge"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]"
              >
                <ShieldIcon
                  className={
                    permissionLevel === 'full-access'
                      ? 'w-3.5 h-3.5 text-[#7c3aed] shrink-0'
                      : 'w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0'
                  }
                />
                <span
                  className={
                    permissionLevel === 'full-access' ? 'text-[#7c3aed] font-semibold' : 'text-[var(--foreground)]'
                  }
                >
                  {permissionLabel}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'read-only', labelKey: 'organization.dashboard.permRead' },
                  { id: 'workspace-write', labelKey: 'organization.dashboard.permWrite' },
                  { id: 'full-access', labelKey: 'organization.dashboard.permFull' },
                ] as const
              ).map((perm) => {
                const active = permissionLevel === perm.id;
                const isFull = perm.id === 'full-access';
                return (
                  <button
                    key={perm.id}
                    type="button"
                    data-testid={`ceo-permission-switch-${perm.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      handleSelectPermission(perm.id);
                    }}
                    className={
                      active
                        ? isFull
                          ? 'px-2 py-1 rounded-lg bg-[#7c3aed] text-white text-[11px] font-semibold'
                          : 'px-2 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-semibold'
                        : 'px-2 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)]'
                    }
                  >
                    {t(perm.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Excluded Models Guard Pill */}
          <div className={`${TW_SUB_CARD} px-3.5 py-2.5 flex items-center justify-between gap-2`}>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--muted-foreground)]">{t('organization.dashboard.excludedGuard')}</div>
              <div
                data-testid="ceo-excluded-models-pill"
                className="text-xs font-semibold text-[var(--foreground)] truncate"
              >
                {excludedModelIds.length > 0
                  ? t('organization.dashboard.excludedBlocked', { n: excludedModelIds.length })
                  : t('organization.dashboard.allAllowed', { total: modelCatalog.models.length })}
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)] truncate">
                {t('organization.dashboard.allowedOfTotal', { allowed: allowedModels.length, total: modelCatalog.models.length })}
              </div>
            </div>
            <button
              type="button"
              data-testid="ceo-toggle-excluded-models-drawer"
              aria-expanded={excludedDrawerOpen}
              onClick={() => {
                setExcludedDrawerOpen((prev) => !prev);
              }}
              className="px-2.5 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] shrink-0"
            >
              {t(excludedDrawerOpen ? 'organization.dashboard.collapse' : 'organization.dashboard.configureExcluded')}
            </button>
          </div>
        </div>

        {/* Runtime Excluded Models Toggle Matrix Drawer */}
        <AnimatePresence initial={false}>
          {excludedDrawerOpen ? (
            <motion.div
              key="excluded-drawer"
              data-testid="ceo-excluded-models-drawer"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden"
            >
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    {t('organization.dashboard.matrixTitle')}
                  </div>
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    {t('organization.dashboard.matrixHint')}
                  </span>
                </div>
                <ExcludedModelsPicker
                  excludedModelIds={effectiveExcludedModelIds}
                  lockedExcludedModelIds={lockedExcludedModelIds}
                  onToggleModel={(model) => {
                    handleToggleExcludedModel(model.id);
                  }}
                  onToggleProvider={handleToggleExcludedProvider}
                  chipTestIdPrefix="ceo-runtime-exclude-chip-"
                  groupTestIdPrefix="ceo-excluded-models-group"
                  variant="cards"
                  surfaceTone="card"
                />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>

      <CeoDagProgressPanel
        key={workspaceId ?? 'no-workspace'}
        client={client}
        realtimeStore={realtimeStore}
        workspaceId={workspaceId}
      />

      <CeoFullAccessConfirmModal
        open={pendingFullAccessConfirm}
        onCancel={() => {
          setPendingFullAccessConfirm(false);
        }}
        onConfirm={() => {
          onChangePermissionLevel('full-access');
          setPendingFullAccessConfirm(false);
        }}
      />
    </motion.div>
  );
}
