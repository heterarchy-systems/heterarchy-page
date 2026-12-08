import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import { enforceSingleCoordinatorRole, resolveSlotRosterName } from '../../config/slotRosterRules';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_INPUT,
  TW_MODAL_BACKDROP,
  TW_MODAL_GROUP_LIST,
  TW_MODAL_SURFACE,
  TW_SUB_CARD,
} from '../../styles/twTokens';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  AutoSparkIcon,
  CheckIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  GitBranchIcon,
  PlayIcon,
  PlusIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { ONBOARDING_PROVIDER_TABS } from '../../config/providerMeta';
import { ProviderBadgeIcon } from '../common/ProviderBadgeIcon';
import type { ComposerSlotSelectionMode } from '../../api/types';
import {
  findDuplicateProject,
  inferProjectDisplayName,
} from '../sidebar/projectUniqueness';
import { ExcludedModelsPicker } from './ExcludedModelsPicker';
import { computeProviderExclusionBatch } from './excludedModelBatch';
import { isModelExcluded, recommendModelForSlotRole } from './orchestrationPromptBuilders';

export type CeoSlotRole = 'COORDINATOR' | 'LEADER_CANDIDATE' | 'WORKER' | 'VERIFIER';

export type CeoPermissionLevel = 'read-only' | 'workspace-write' | 'full-access';

export type CeoMissionExecutionMode = 'dag';

export interface CeoAgentSlotConfig {
  readonly slotIndex: number;
  readonly rosterName: string;
  readonly displayName: string;
  readonly role: CeoSlotRole;
  readonly provider: ModelProviderFamilyTab;
  readonly modelId: string;
  readonly effect: string;
  readonly objective: string;
  readonly selectionMode?: ComposerSlotSelectionMode | undefined;
  readonly selectionReason?: string | undefined;
}

export interface CeoWorkspaceOption {
  readonly workspaceId: string;
  readonly displayName: string;
  readonly locator: string;
  readonly isLocalDraft?: boolean | undefined;
}

export interface CeoMissionLaunchPayload {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly teamName: string;
  readonly missionPrompt: string;
  readonly orchestratorName: string;
  readonly orchestratorModelId: string;
  readonly orchestratorProvider: ModelProviderFamilyTab;
  readonly orchestratorEffect: string;
  readonly agentCount: number;
  readonly agentSlots: readonly CeoAgentSlotConfig[];
  readonly excludedModelIds: readonly string[];
  readonly executionMode: CeoMissionExecutionMode;
  readonly permissionLevel: CeoPermissionLevel;
  readonly triggerLeaderElection: boolean;
}

export interface CeoOnboardingWizardProps {
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly workspaces?: readonly CeoWorkspaceOption[] | undefined;
  readonly initialStep?: 1 | 2 | 3 | 4 | undefined;
  readonly excludedModelIds: readonly string[];
  readonly lockedExcludedModelIds?: readonly string[] | undefined;
  readonly permissionLevel: CeoPermissionLevel;
  readonly executionMode?: CeoMissionExecutionMode | undefined;
  readonly nativePickerAvailable?: boolean | undefined;
  readonly onChangeExcludedModelIds: (nextExcludedIds: readonly string[]) => void;
  readonly onChangePermissionLevel: (nextLevel: CeoPermissionLevel) => void;
  readonly onSelectWorkspace?: ((workspaceId: string) => void) | undefined;
  readonly onPickDirectory?: (() => Promise<string | null>) | undefined;
  readonly onCreateProject?:
    | ((input: { readonly displayName: string; readonly hostPath: string }) => Promise<void>)
    | undefined;
  readonly onCompleteOnboarding: (payload: CeoMissionLaunchPayload) => Promise<void> | void;
  readonly onSkipToDashboard?: (() => void) | undefined;
}

const AGENT_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const SLOT_ROLE_OPTIONS = [
  { value: 'WORKER', labelKey: 'organization.wizard.roleWorker' },
  { value: 'VERIFIER', labelKey: 'organization.wizard.roleVerifier' },
  { value: 'LEADER_CANDIDATE', labelKey: 'organization.wizard.roleLeader' },
  { value: 'COORDINATOR', labelKey: 'organization.wizard.roleCoordinator' },
] as const satisfies readonly { readonly value: CeoSlotRole; readonly labelKey: string }[];

/** Template `prompt` text is sent to agents as the mission, so it stays literal; only the label is localized. */
const MISSION_TEMPLATES = [
  {
    id: 'audit',
    labelKey: 'organization.wizard.templateAudit',
    prompt: '모듈 간 공개 API 계약과 타입 경계를 감사하고 회귀 위험 지점을 리포트로 정리해줘.',
  },
  {
    id: 'feature',
    labelKey: 'organization.wizard.templateFeature',
    prompt: '파일 충돌 없는 격리 슬라이스로 핵심 기능을 병렬 구현하고 독립 검증 게이트를 통과시켜줘.',
  },
  {
    id: 'bugfix',
    labelKey: 'organization.wizard.templateBugfix',
    prompt: '실패 원인을 재현 테스트로 격리한 뒤 최소 범위 패치를 적용하고 전체 검증을 완료해줘.',
  },
] as const satisfies readonly { readonly id: string; readonly labelKey: string; readonly prompt: string }[];

const STEP_META = [
  { step: 1, code: '01', titleKey: 'organization.wizard.stepWorkspace' },
  { step: 2, code: '02', titleKey: 'organization.wizard.stepOrchestrator' },
  { step: 3, code: '03', titleKey: 'organization.wizard.stepAgents' },
  { step: 4, code: '04', titleKey: 'organization.wizard.stepMission' },
  { step: 5, code: '05', titleKey: 'organization.wizard.stepDashboard' },
] as const satisfies readonly { readonly step: 1 | 2 | 3 | 4 | 5; readonly code: string; readonly titleKey: string }[];

function inferFolderBasename(hostPath: string): string {
  const normalized = hostPath.trim().replace(/\/+$/, '');
  if (normalized.length === 0) {
    return '';
  }
  const last = normalized.split('/').at(-1);
  return last !== undefined && last.length > 0 ? last : 'workspace';
}

function pickAllowedModels(
  excludedIds: readonly string[],
  catalog: ModelCatalogSnapshot,
): readonly BenchmarkModelSpec[] {
  const excludedSet = new Set(excludedIds.map((id) => id.toLowerCase()));
  const allowed = catalog.models.filter((m) => !excludedSet.has(m.id.toLowerCase()));
  return allowed.length > 0 ? allowed : [catalog.defaultModel];
}

function clampEffectForModel(model: BenchmarkModelSpec, desiredEffect: string): string {
  return model.effects.includes(desiredEffect) ? desiredEffect : model.defaultEffect;
}

function computeVerifierQuorumForCount(totalAgents: number): number {
  if (totalAgents <= 1) {
    return 1;
  }
  const authors = Math.max(1, totalAgents - 1);
  return Math.max(1, Math.ceil(authors / 4));
}

function defaultRoleForSlot(index: number, totalCount: number): CeoSlotRole {
  if (totalCount === 1) {
    return 'WORKER';
  }
  if (index === 0) {
    return 'LEADER_CANDIDATE';
  }
  const verifierCount = computeVerifierQuorumForCount(totalCount);
  if (index >= totalCount - verifierCount) {
    return 'VERIFIER';
  }
  return 'WORKER';
}

function defaultObjectiveForRole(role: CeoSlotRole, index: number): string {
  switch (role) {
    case 'COORDINATOR':
    case 'LEADER_CANDIDATE':
      return '미션 목표를 하위 단계로 분해하고 파일 범위와 검증 기준을 조율합니다.';
    case 'VERIFIER':
      return '산출물의 계약 정합성, 파일 충돌 여부, 테스트 통과 증거를 독립 검증합니다.';
    case 'WORKER':
      return `할당된 슬라이스 #${String(index + 1)} 구현 및 단위 검증을 완수합니다.`;
  }
}

function buildCeoAgentSlots(
  count: number,
  excludedModelIds: readonly string[],
  catalog: ModelCatalogSnapshot,
  existingSlots: readonly CeoAgentSlotConfig[] = [],
  preferredModelId?: string,
): readonly CeoAgentSlotConfig[] {
  const safeCount = Math.max(1, Math.min(12, Math.round(count)));
  const allowedModels = pickAllowedModels(excludedModelIds, catalog);
  const fallbackModel =
    (preferredModelId !== undefined
      ? allowedModels.find((m) => m.id === preferredModelId)
      : undefined) ??
    allowedModels.find((m) => m.id === 'gpt-6-luna') ??
    allowedModels[0] ??
    catalog.defaultModel;
  const verifierModel =
    allowedModels.find((m) => m.id === 'gpt-6.2-sol' || m.id === 'gemini-4-hydrogen') ??
    fallbackModel;

  const allExistingAuto =
    existingSlots.length > 0 && existingSlots.every((slot) => slot.selectionMode === 'auto');
  const usedModelIds: string[] = [];
  const usedProvidersByRole: Record<CeoSlotRole, ModelProviderFamilyTab[]> = {
    COORDINATOR: [],
    LEADER_CANDIDATE: [],
    WORKER: [],
    VERIFIER: [],
  };
  const roleOrdinals: Record<CeoSlotRole, number> = {
    COORDINATOR: 0,
    LEADER_CANDIDATE: 0,
    WORKER: 0,
    VERIFIER: 0,
  };

  const usedRosterNames = new Set<string>();
  const built: CeoAgentSlotConfig[] = [];
  for (let index = 0; index < safeCount; index += 1) {
    const existing = existingSlots[index];
    const rawRole = existing?.role ?? defaultRoleForSlot(index, safeCount);
    const role: CeoSlotRole = enforceSingleCoordinatorRole(rawRole, roleOrdinals.COORDINATOR > 0);
    const roleOrdinal = roleOrdinals[role] + 1;
    roleOrdinals[role] = roleOrdinal;
    const shouldAutoMatch =
      existing !== undefined ? existing.selectionMode === 'auto' : allExistingAuto;
    const rosterName = resolveSlotRosterName({
      existingRosterName: existing?.rosterName,
      role,
      roleOrdinal,
      slotIndex: index + 1,
      usedNames: usedRosterNames,
    });

    if (shouldAutoMatch) {
      const recommendation = recommendModelForSlotRole(role, {
        excludedModelIds,
        roleOrdinal,
        usedModelIds,
        usedProvidersForRole: usedProvidersByRole[role],
        catalog,
      });
      usedModelIds.push(recommendation.model.id);
      usedProvidersByRole[role].push(recommendation.model.provider);
      built.push({
        slotIndex: index,
        rosterName,
        displayName: `${recommendation.model.displayName} (${rosterName})`,
        role,
        provider: recommendation.model.provider,
        modelId: recommendation.model.id,
        effect: recommendation.effect,
        objective: existing?.objective ?? defaultObjectiveForRole(role, index),
        selectionMode: 'auto',
        selectionReason: recommendation.reason,
      });
      continue;
    }

    const defaultForRole = role === 'VERIFIER' ? verifierModel : fallbackModel;
    const matchedAllowed =
      existing !== undefined
        ? allowedModels.find((m) => m.id === existing.modelId)
        : undefined;
    const chosenModel = matchedAllowed ?? defaultForRole;
    const effect = clampEffectForModel(
      chosenModel,
      existing?.effect ?? chosenModel.defaultEffect,
    );
    usedModelIds.push(chosenModel.id);
    usedProvidersByRole[role].push(chosenModel.provider);

    built.push({
      slotIndex: index,
      rosterName,
      displayName: `${chosenModel.displayName} (${rosterName})`,
      role,
      provider: chosenModel.provider,
      modelId: chosenModel.id,
      effect,
      objective: existing?.objective ?? defaultObjectiveForRole(role, index),
      selectionMode: 'manual',
    });
  }

  return built;
}

function WarningTriangleSvg({ className = 'w-4 h-4' }: { readonly className?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.68 3.35 2.38 14.5a1.5 1.5 0 0 0 1.31 2.25h12.62a1.5 1.5 0 0 0 1.31-2.25L11.32 3.35a1.5 1.5 0 0 0-2.64 0Z" />
      <path d="M10 7.75v3.75" />
      <circle cx="10" cy="14" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

function FolderAccessSvg({ className = 'w-6 h-6' }: { readonly className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 6.75A2.25 2.25 0 0 1 5.25 4.5h4.1c.6 0 1.17.24 1.59.66l1.34 1.34h6.47A2.25 2.25 0 0 1 21 8.75v8.5a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 17.25v-10.5Z"
        fill="#3b9eff"
      />
      <path
        d="M3 9.25h18v8a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 17.25v-8Z"
        fill="#5fb2ff"
      />
    </svg>
  );
}

function TerminalAccessSvg({ className = 'w-6 h-6' }: { readonly className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="4.5" fill="#3a3a3c" />
      <path
        d="M7.5 9.5 10.5 12l-3 2.5M12.25 14.5h4.25"
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function InternetAccessSvg({ className = 'w-6 h-6' }: { readonly className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="8.5"
        fill="#38bdf8"
        fillOpacity="0.18"
        stroke="#38bdf8"
        strokeWidth="1.65"
      />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="#38bdf8" strokeWidth="1.5" />
      <path d="M4 9.25h16M4 14.75h16" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function isSlotRole(value: string): value is CeoSlotRole {
  return (
    value === 'COORDINATOR' ||
    value === 'LEADER_CANDIDATE' ||
    value === 'WORKER' ||
    value === 'VERIFIER'
  );
}

/**
 * 5-Step Progressive Onboarding Flow with directional motion transitions.
 * Guides the CEO from Workspace Setup -> Orchestrator & Effect -> 1..12 Agent Slots & Excluded Models -> Mission & Access -> CEO Operations Dashboard.
 */
function resolveCeoOrchestratorModel(
  allowedModels: readonly BenchmarkModelSpec[],
  preferredId: string | null,
  catalog: ModelCatalogSnapshot,
): BenchmarkModelSpec {
  const targetId = preferredId ?? catalog.defaultModelId;
  return allowedModels.find((m) => m.id === targetId) ?? allowedModels[0] ?? catalog.defaultModel;
}

function resolveInitialCeoSlots(
  excludedModelIds: readonly string[],
  catalog: ModelCatalogSnapshot,
): readonly CeoAgentSlotConfig[] {
  return catalog.loaded ? buildCeoAgentSlots(3, excludedModelIds, catalog) : [];
}

function resolveBatchModelId(
  batchModelId: string | null,
  allowedModels: readonly BenchmarkModelSpec[],
  catalog: ModelCatalogSnapshot,
): string {
  return batchModelId ?? allowedModels[0]?.id ?? catalog.defaultModelId;
}

function isCeoLaunchDisabled(isLaunching: boolean, catalogLoaded: boolean): boolean {
  return isLaunching || !catalogLoaded;
}

export function CeoOnboardingWizard({
  workspaceId,
  workspaceName,
  workspaces = [],
  initialStep,
  excludedModelIds,
  lockedExcludedModelIds = [],
  permissionLevel,
  executionMode: initialExecutionMode = 'dag',
  nativePickerAvailable = true,
  onChangeExcludedModelIds,
  onChangePermissionLevel,
  onSelectWorkspace,
  onPickDirectory,
  onCreateProject,
  onCompleteOnboarding,
  onSkipToDashboard,
}: CeoOnboardingWizardProps): ReactElement {
  const { t } = useTranslation();
  const resolvedInitialStep: 1 | 2 | 3 | 4 =
    initialStep ?? (workspaceId !== null && workspaceId.trim().length > 0 ? 1 : 1);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(resolvedInitialStep);
  const [direction, setDirection] = useState<1 | -1>(1);

  // Step 1 state: workspace selection / local folder registration
  const [localWorkspaceId, setLocalWorkspaceId] = useState<string | null>(workspaceId);
  const [localWorkspaceName, setLocalWorkspaceName] = useState<string>(
    workspaceName.trim().length > 0 ? workspaceName.trim() : 'heterarchy-workspace',
  );
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderPath, setNewFolderPath] = useState('');
  const [isRegisteringFolder, setIsRegisteringFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  // Step 2 state: Workspace Orchestrator & capability-validated native effect
  const modelCatalog = useModelCatalog();
  const effectiveExcludedModelIds = useMemo(
    () => Array.from(new Set([...excludedModelIds, ...lockedExcludedModelIds])),
    [excludedModelIds, lockedExcludedModelIds],
  );
  const allowedModels = useMemo(
    () => pickAllowedModels(effectiveExcludedModelIds, modelCatalog),
    [effectiveExcludedModelIds, modelCatalog],
  );
  const [orchProviderTab, setOrchProviderTab] = useState<ModelProviderFamilyTab>('codex');
  const [orchestratorModelId, setOrchestratorModelId] = useState<string | null>(null);
  const activeOrchestratorModel = useMemo(
    () => resolveCeoOrchestratorModel(allowedModels, orchestratorModelId, modelCatalog),
    [allowedModels, modelCatalog, orchestratorModelId],
  );
  const [rawOrchestratorEffect, setRawOrchestratorEffect] = useState<string | null>(null);
  const orchestratorEffect = clampEffectForModel(
    activeOrchestratorModel,
    rawOrchestratorEffect ?? activeOrchestratorModel.defaultEffect,
  );
  const [customOrchestratorName, setCustomOrchestratorName] = useState<string>('');

  // Step 3 state: Agent Count (1..12), Per-Slot preferences, and Excluded Model auto-reassignment notice
  const [agentCount, setAgentCount] = useState<number>(3);
  const [rawSlots, setRawSlots] = useState<readonly CeoAgentSlotConfig[]>(() =>
    resolveInitialCeoSlots(effectiveExcludedModelIds, modelCatalog),
  );
  const [batchModelId, setBatchModelId] = useState<string | null>(null);
  const effectiveBatchModelId = resolveBatchModelId(batchModelId, allowedModels, modelCatalog);
  const [exclusionNotice, setExclusionNotice] = useState<string | null>(null);

  const agentSlots = useMemo(
    () => buildCeoAgentSlots(agentCount, effectiveExcludedModelIds, modelCatalog, rawSlots),
    [agentCount, effectiveExcludedModelIds, modelCatalog, rawSlots],
  );

  // Step 4 state: Mission Prompt, Team Name, Execution Mode (DAG), Permission Level & Full Access Modal
  const [teamName, setTeamName] = useState<string>('');
  const [missionPrompt, setMissionPrompt] = useState<string>('');
  const [executionMode, setExecutionMode] = useState<CeoMissionExecutionMode>(initialExecutionMode);
  const [modeBurstKey, setModeBurstKey] = useState<number>(0);
  const [triggerLeaderElection, setTriggerLeaderElection] = useState<boolean>(true);
  const [fullAccessConfirmed, setFullAccessConfirmed] = useState<boolean>(
    permissionLevel === 'full-access',
  );
  const [pendingFullAccessModal, setPendingFullAccessModal] = useState<boolean>(false);
  const [isLaunching, setIsLaunching] = useState<boolean>(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const effectiveWorkspaceId =
    workspaceId ??
    localWorkspaceId ??
    workspaces[0]?.workspaceId ??
    null;
  const effectiveWorkspaceName =
    (workspaceName.trim().length > 0 ? workspaceName.trim() : null) ??
    workspaces.find((w) => w.workspaceId === effectiveWorkspaceId)?.displayName ??
    localWorkspaceName;

  const availableWorkspaceList: readonly CeoWorkspaceOption[] = useMemo(() => {
    if (workspaces.length > 0) {
      return workspaces;
    }
    if (effectiveWorkspaceId !== null) {
      return [
        {
          workspaceId: effectiveWorkspaceId,
          displayName: effectiveWorkspaceName,
          locator: `/workspace/${effectiveWorkspaceName}`,
        },
      ];
    }
    return [];
  }, [effectiveWorkspaceId, effectiveWorkspaceName, workspaces]);

  const duplicateWorkspaceMatch = useMemo(
    () =>
      findDuplicateProject(availableWorkspaceList, {
        displayName: newFolderName,
        hostPath: newFolderPath,
      }),
    [availableWorkspaceList, newFolderName, newFolderPath],
  );

  const navigateToStep = (nextStep: 1 | 2 | 3 | 4): void => {
    setDirection(nextStep >= step ? 1 : -1);
    setStep(nextStep);
  };

  const handlePickLocalDirectory = async (): Promise<void> => {
    setFolderError(null);
    if (onPickDirectory === undefined) {
      return;
    }
    try {
      const picked = await onPickDirectory();
      if (picked !== null && picked.trim().length > 0) {
        setNewFolderPath(picked.trim());
        if (newFolderName.trim().length === 0) {
          setNewFolderName(inferProjectDisplayName(picked) || inferFolderBasename(picked));
        }
      }
    } catch (error: unknown) {
      setFolderError(error instanceof Error ? error.message : t('organization.wizard.pickFolderFailed'));
    }
  };

  const handleRegisterLocalFolder = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmedPath = newFolderPath.trim();
    if (trimmedPath.length === 0) {
      setFolderError(t('organization.wizard.pathRequired'));
      return;
    }
    if (duplicateWorkspaceMatch !== null) {
      setFolderError(duplicateWorkspaceMatch.message);
      return;
    }
    const resolvedName =
      newFolderName.trim().length > 0
        ? newFolderName.trim()
        : inferProjectDisplayName(trimmedPath) || inferFolderBasename(trimmedPath);
    setIsRegisteringFolder(true);
    setFolderError(null);
    try {
      if (onCreateProject !== undefined) {
        await onCreateProject({ displayName: resolvedName, hostPath: trimmedPath });
      }
      const syntheticId = `ws-${resolvedName.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}`;
      setLocalWorkspaceId(workspaceId ?? syntheticId);
      setLocalWorkspaceName(resolvedName);
      setNewFolderName('');
      setNewFolderPath('');
    } catch (error: unknown) {
      setFolderError(error instanceof Error ? error.message : t('organization.wizard.registerFailed'));
    } finally {
      setIsRegisteringFolder(false);
    }
  };

  const handleToggleExcludedModel = (model: BenchmarkModelSpec): void => {
    if (isModelExcluded(model.id, lockedExcludedModelIds)) {
      return;
    }
    const isCurrentlyExcluded = excludedModelIds.some(
      (id) => id.toLowerCase() === model.id.toLowerCase(),
    );
    if (isCurrentlyExcluded) {
      const next = excludedModelIds.filter((id) => id.toLowerCase() !== model.id.toLowerCase());
      onChangeExcludedModelIds(next);
      setExclusionNotice(null);
      return;
    }
    const nextCandidateEffective = Array.from(
      new Set([...excludedModelIds, model.id, ...lockedExcludedModelIds]),
    );
    const remainingCount = modelCatalog.models.filter(
      (item) => !isModelExcluded(item.id, nextCandidateEffective),
    ).length;
    if (!modelCatalog.loaded || remainingCount === 0) {
      setExclusionNotice(t('organization.wizard.minOneModel'));
      return;
    }
    const nextExcluded = [...excludedModelIds, model.id];
    onChangeExcludedModelIds(nextExcluded);
    const nextAllowed = pickAllowedModels(nextCandidateEffective, modelCatalog);
    const fallback = nextAllowed[0] ?? modelCatalog.defaultModel;
    const affectedSlots = agentSlots.filter((s) => s.modelId === model.id).length;
    if (activeOrchestratorModel.id === model.id) {
      setOrchestratorModelId(fallback.id);
      setRawOrchestratorEffect(fallback.defaultEffect);
    }
    setRawSlots((prev) =>
      buildCeoAgentSlots(agentCount, nextCandidateEffective, modelCatalog, prev, fallback.id),
    );
    if (affectedSlots > 0 || activeOrchestratorModel.id === model.id) {
      setExclusionNotice(t('organization.wizard.modelReassigned', { model: model.displayName, fallback: fallback.displayName }));
    } else {
      setExclusionNotice(t('organization.wizard.modelBlocked', { model: model.displayName }));
    }
  };

  const handleToggleExcludedProvider = (
    provider: ModelProviderFamilyTab,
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
    if (batch.blockedByMinOne) {
      setExclusionNotice(t('organization.wizard.minOneModel'));
      return;
    }
    if (!batch.changed) return;
    onChangeExcludedModelIds(batch.nextManualExclusions);
    const nextEffective = Array.from(
      new Set([...batch.nextManualExclusions, ...lockedExcludedModelIds]),
    );
    const providerLabel = provider === 'codex' ? 'Codex' : provider === 'claude' ? 'Claude Code' : 'AGY';
    if (!nextExclude) {
      setExclusionNotice(t('organization.wizard.providerAllowed', { provider: providerLabel }));
      return;
    }
    const nextAllowed = pickAllowedModels(nextEffective, modelCatalog);
    const fallback = nextAllowed[0] ?? modelCatalog.defaultModel;
    if (isModelExcluded(activeOrchestratorModel.id, nextEffective)) {
      setOrchestratorModelId(fallback.id);
      setRawOrchestratorEffect(fallback.defaultEffect);
    }
    setRawSlots((prev) =>
      buildCeoAgentSlots(agentCount, nextEffective, modelCatalog, prev, fallback.id),
    );
    setExclusionNotice(
      t('organization.wizard.providerBlocked', { provider: providerLabel, fallback: fallback.displayName }),
    );
  };

  const handleChangeAgentCount = (nextCount: number): void => {
    const clamped = Math.max(1, Math.min(12, nextCount));
    setAgentCount(clamped);
    setRawSlots((prev) => buildCeoAgentSlots(clamped, excludedModelIds, modelCatalog, prev));
  };

  const allSlotsAuto =
    agentSlots.length > 0 && agentSlots.every((slot) => slot.selectionMode === 'auto');

  const handleToggleAutoAssignAllSlots = (): void => {
    if (allSlotsAuto) {
      setRawSlots((prev) => {
        const current = buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, prev);
        return current.map((slot) => ({
          ...slot,
          selectionMode: 'manual',
          selectionReason: undefined,
        }));
      });
      return;
    }
    setRawSlots((prev) => {
      const current = buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, prev);
      const markedAuto = current.map((slot) => ({
        ...slot,
        selectionMode: 'auto' as const,
      }));
      return buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, markedAuto);
    });
  };

  const handleToggleSlotAutoMode = (slotIndex: number): void => {
    setRawSlots((prev) => {
      const current = buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, prev);
      const toggled = current.map((slot, idx) => {
        if (idx !== slotIndex) {
          return slot;
        }
        if (slot.selectionMode === 'auto') {
          return {
            ...slot,
            selectionMode: 'manual' as const,
            selectionReason: undefined,
          };
        }
        return {
          ...slot,
          selectionMode: 'auto' as const,
        };
      });
      return buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, toggled);
    });
  };

  const handleUpdateSlot = (
    slotIndex: number,
    patch: Partial<Pick<CeoAgentSlotConfig, 'rosterName' | 'role' | 'modelId' | 'effect'>>,
  ): void => {
    setRawSlots((prev) => {
      const current = buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, prev);
      const isManualModelOverride = patch.modelId !== undefined || patch.effect !== undefined;
      const updated = current.map((slot, idx) => {
        if (idx !== slotIndex) {
          return slot;
        }
        const nextModel =
          patch.modelId !== undefined
            ? (allowedModels.find((m) => m.id === patch.modelId) ??
              allowedModels[0] ??
              modelCatalog.defaultModel)
            : (allowedModels.find((m) => m.id === slot.modelId) ??
              allowedModels[0] ??
              modelCatalog.defaultModel);
        const nextEffect = clampEffectForModel(
          nextModel,
          patch.effect ?? (patch.modelId !== undefined ? nextModel.defaultEffect : slot.effect),
        );
        const nextRole = patch.role ?? slot.role;
        const nextRosterName = patch.rosterName ?? slot.rosterName;
        return {
          ...slot,
          rosterName: nextRosterName,
          displayName: `${nextModel.displayName} (${nextRosterName})`,
          role: nextRole,
          provider: nextModel.provider,
          modelId: nextModel.id,
          effect: nextEffect,
          selectionMode: isManualModelOverride ? ('manual' as const) : slot.selectionMode,
          selectionReason: isManualModelOverride ? undefined : slot.selectionReason,
        };
      });
      return buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, updated);
    });
  };

  const handleApplyBatchModelToWorkers = (): void => {
    const targetModel =
      allowedModels.find((m) => m.id === effectiveBatchModelId) ??
      allowedModels[0] ??
      modelCatalog.defaultModel;
    setRawSlots((prev) => {
      const current = buildCeoAgentSlots(agentCount, excludedModelIds, modelCatalog, prev);
      return current.map((slot) => ({
        ...slot,
        provider: targetModel.provider,
        modelId: targetModel.id,
        effect: targetModel.defaultEffect,
        displayName: `${targetModel.displayName} (${slot.rosterName})`,
        selectionMode: 'manual',
        selectionReason: undefined,
      }));
    });
  };

  const handleSelectPermission = (targetLevel: CeoPermissionLevel): void => {
    if (targetLevel === 'full-access' && !fullAccessConfirmed) {
      setPendingFullAccessModal(true);
      return;
    }
    onChangePermissionLevel(targetLevel);
  };

  const handleConfirmFullAccess = (): void => {
    setPendingFullAccessModal(false);
    setFullAccessConfirmed(true);
    onChangePermissionLevel('full-access');
  };

  const handleLaunchMission = async (): Promise<void> => {
    const resolvedWsId = effectiveWorkspaceId ?? 'workspace-default';
    const resolvedTeamName =
      teamName.trim().length > 0 ? teamName.trim() : `${effectiveWorkspaceName} Operations Team`;
    const resolvedOrchName =
      customOrchestratorName.trim().length > 0
        ? customOrchestratorName.trim()
        : `${activeOrchestratorModel.displayName} Orchestrator`;
    const resolvedMission =
      missionPrompt.trim().length > 0
        ? missionPrompt.trim()
        : `${effectiveWorkspaceName} 자율 멀티에이전트 작전 수행`;

    setIsLaunching(true);
    setLaunchError(null);
    try {
      await onCompleteOnboarding({
        workspaceId: resolvedWsId,
        workspaceName: effectiveWorkspaceName,
        teamName: resolvedTeamName,
        missionPrompt: resolvedMission,
        orchestratorName: resolvedOrchName,
        orchestratorModelId: activeOrchestratorModel.id,
        orchestratorProvider: activeOrchestratorModel.provider,
        orchestratorEffect,
        agentCount,
        agentSlots,
        excludedModelIds,
        executionMode,
        permissionLevel,
        triggerLeaderElection,
      });
    } catch (error: unknown) {
      setLaunchError(error instanceof Error ? error.message : t('organization.wizard.launchFailed'));
    } finally {
      setIsLaunching(false);
    }
  };

  const progressPct = Math.round((step / 4) * 100);
  const providerOrchestratorModels = allowedModels.filter((m) => m.provider === orchProviderTab);
  const verifierQuorum = computeVerifierQuorumForCount(agentCount);

  return (
    <section
      aria-label={t('organization.wizard.aria')}
      data-testid="ceo-onboarding-wizard"
      className={`${TW_CARD} p-6 space-y-5`}
    >
      {/* Top Stepper Bar */}
      <div
        data-testid="ceo-onboarding-stepper"
        className="rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--foreground)] text-[var(--background)] font-mono text-[11px] font-semibold">
              {t('organization.wizard.badge')}
            </span>
            <span className="text-xs font-medium text-[var(--muted-foreground)]">{t('organization.wizard.tagline')}</span>
          </div>
          {onSkipToDashboard !== undefined ? (
            <button
              type="button"
              data-testid="onboarding-skip-to-dashboard"
              onClick={onSkipToDashboard}
              className={TW_BTN_SECONDARY}
            >
              <span>{t('organization.wizard.skipToDashboard')}</span>
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STEP_META.map((item) => {
            const isCompleted = item.step < step;
            const isCurrent = item.step === step;
            const isClickable = item.step <= 4 && item.step !== step;
            return (
              <button
                key={item.step}
                type="button"
                disabled={!isClickable}
                data-testid={`onboarding-step-pill-${String(item.step)}`}
                onClick={() => {
                  if (item.step !== 5) {
                    navigateToStep(item.step);
                  }
                }}
                className={
                  isCurrent
                    ? 'flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-left transition-colors duration-150'
                    : isCompleted
                      ? 'flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)] text-left cursor-pointer transition-colors duration-150'
                      : 'flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--card-border)] bg-[var(--card)]/60 text-[var(--muted-foreground)] text-left opacity-75'
                }
              >
                <span
                  className={
                    isCurrent
                      ? 'w-5 h-5 rounded-full bg-[var(--background)] text-[var(--foreground)] font-mono text-[11px] font-bold flex items-center justify-center shrink-0'
                      : isCompleted
                        ? 'w-5 h-5 rounded-full bg-[var(--success-soft)] text-[var(--success)] font-mono text-[11px] font-bold flex items-center justify-center shrink-0'
                        : 'w-5 h-5 rounded-full bg-[var(--secondary)] text-[var(--muted-foreground)] font-mono text-[11px] font-medium flex items-center justify-center shrink-0'
                  }
                >
                  {isCompleted ? <CheckIcon className="w-3 h-3" /> : item.code}
                </span>
                <span className="text-xs font-semibold truncate">{t(item.titleKey)}</span>
              </button>
            );
          })}
        </div>

        <div
          role="progressbar"
          data-testid="onboarding-progress-bar"
          aria-label={t('organization.wizard.progressAria')}
          aria-valuemin={1}
          aria-valuemax={5}
          aria-valuenow={step}
          className="h-1.5 w-full rounded-full bg-[var(--secondary)] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[var(--foreground)] transition-all duration-300"
            style={{ width: `${String(progressPct)}%` }}
          />
        </div>
      </div>

      {/* Animated Step Stage */}
      <AnimatePresence initial={false}>
        {step === 1 ? (
          <motion.div
            key="onboarding-step-1"
            data-testid="onboarding-step-1"
            initial={{ opacity: 0, x: direction * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -16 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">{t('organization.wizard.step1Title')}</h3>
              <p className="text-xs text-[var(--muted-foreground)]">{t('organization.wizard.step1Desc')}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left: Existing Workspaces */}
              <div className={`${TW_SUB_CARD} p-4 space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.registeredTitle')}</span>
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    {t('organization.wizard.availableCount', { n: availableWorkspaceList.length })}
                  </span>
                </div>

                {availableWorkspaceList.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] p-4 text-xs text-[var(--muted-foreground)]">
                    {t('organization.wizard.noWorkspaces')}
                  </div>
                ) : (
                  <ul className="space-y-2 max-h-56 overflow-y-auto codex-scroll">
                    {availableWorkspaceList.map((ws) => {
                      const isSelected = ws.workspaceId === effectiveWorkspaceId;
                      return (
                        <li key={ws.workspaceId}>
                          <button
                            type="button"
                            data-testid={`onboarding-select-workspace-${ws.workspaceId}`}
                            onClick={() => {
                              setLocalWorkspaceId(ws.workspaceId);
                              setLocalWorkspaceName(ws.displayName);
                              onSelectWorkspace?.(ws.workspaceId);
                            }}
                            className={
                              isSelected
                                ? 'w-full text-left p-3 rounded-xl border-2 border-[var(--foreground)] bg-[var(--card)] flex items-center justify-between gap-2 transition-colors duration-150'
                                : 'w-full text-left p-3 rounded-xl border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] flex items-center justify-between gap-2 transition-colors duration-150'
                            }
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isSelected ? (
                                <FolderOpenIcon className="w-4 h-4 text-[var(--foreground)] shrink-0" />
                              ) : (
                                <FolderClosedIcon className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                                  {`${ws.displayName} · ${ws.workspaceId}`}
                                </div>
                                <div className="font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                                  {ws.locator}
                                </div>
                              </div>
                            </div>
                            {isSelected ? (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[11px] font-semibold shrink-0">
                                {t('organization.wizard.selected')}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Right: Register Local Folder */}
              <form
                onSubmit={(event) => void handleRegisterLocalFolder(event)}
                className={`${TW_SUB_CARD} p-4 space-y-3`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.connectFolder')}</span>
                  {nativePickerAvailable && onPickDirectory !== undefined ? (
                    <button
                      type="button"
                      data-testid="onboarding-pick-folder-btn"
                      onClick={() => void handlePickLocalDirectory()}
                      className={TW_BTN_SECONDARY}
                    >
                      <FolderClosedIcon className="w-3.5 h-3.5" />
                      <span>{t('organization.wizard.pickFolder')}</span>
                    </button>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="onboarding-new-ws-path"
                    className="text-[11px] font-medium text-[var(--muted-foreground)]"
                  >
                    {t('organization.wizard.pathLabel')}
                  </label>
                  <input
                    id="onboarding-new-ws-path"
                    type="text"
                    aria-label={t('organization.wizard.pathLabel')}
                    value={newFolderPath}
                    onChange={(event) => {
                      const nextPath = event.target.value;
                      setNewFolderPath(nextPath);
                      if (newFolderName.trim().length === 0) {
                        setNewFolderName(inferFolderBasename(nextPath));
                      }
                    }}
                    placeholder="/Users/username/Documents/my-project"
                    className={`${TW_INPUT} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="onboarding-new-ws-name"
                    className="text-[11px] font-medium text-[var(--muted-foreground)]"
                  >
                    {t('organization.wizard.nameLabel')}
                  </label>
                  <input
                    id="onboarding-new-ws-name"
                    type="text"
                    aria-label={t('organization.wizard.nameLabel')}
                    value={newFolderName}
                    onChange={(event) => {
                      setNewFolderName(event.target.value);
                    }}
                    placeholder={t('organization.wizard.namePlaceholder')}
                    className={TW_INPUT}
                  />
                </div>

                {duplicateWorkspaceMatch !== null ? (
                  <div
                    role="alert"
                    data-testid="onboarding-duplicate-workspace-error"
                    className="px-3 py-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)] space-y-2"
                  >
                    <div>{duplicateWorkspaceMatch.message}</div>
                    <button
                      type="button"
                      data-testid="onboarding-select-duplicate-workspace-btn"
                      onClick={() => {
                        setLocalWorkspaceId(duplicateWorkspaceMatch.existing.workspaceId);
                        setLocalWorkspaceName(duplicateWorkspaceMatch.existing.displayName);
                        onSelectWorkspace?.(duplicateWorkspaceMatch.existing.workspaceId);
                        setNewFolderName('');
                        setNewFolderPath('');
                        setFolderError(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--error)]/40 bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-semibold text-[var(--foreground)] transition-colors duration-150"
                    >
                      <span>{t('organization.wizard.selectExisting', { name: duplicateWorkspaceMatch.existing.displayName })}</span>
                    </button>
                  </div>
                ) : folderError !== null ? (
                  <div
                    role="alert"
                    className="px-3 py-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
                  >
                    {folderError}
                  </div>
                ) : null}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    data-testid="onboarding-register-workspace-btn"
                    disabled={
                      isRegisteringFolder ||
                      newFolderPath.trim().length === 0 ||
                      duplicateWorkspaceMatch !== null
                    }
                    className={TW_BTN_SECONDARY}
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    <span>{t(isRegisteringFolder ? 'organization.wizard.connecting' : 'organization.wizard.register')}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--card-border)]">
              <div className="text-xs text-[var(--muted-foreground)]">
                {t('organization.wizard.currentWorkspace')}{' '}
                <strong className="text-[var(--foreground)]">
                  {effectiveWorkspaceId !== null ? effectiveWorkspaceName : t('organization.wizard.noneSelected')}
                </strong>
              </div>
              <button
                type="button"
                data-testid="onboarding-next-step-1"
                disabled={effectiveWorkspaceId === null}
                onClick={() => {
                  navigateToStep(2);
                }}
                className={TW_BTN_PRIMARY}
              >
                <span>{t('organization.wizard.step1Next')}</span>
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        ) : null}

        {step === 2 ? (
          <motion.div
            key="onboarding-step-2"
            data-testid="onboarding-step-2"
            initial={{ opacity: 0, x: direction * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -16 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">{t('organization.wizard.step2Title')}</h3>
                <p className="text-xs text-[var(--muted-foreground)]">{t('organization.wizard.step2Desc')}</p>
              </div>

              <div
                role="group"
                aria-label={t('organization.wizard.providerAria')}
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--sidebar)] border border-[var(--card-border)]"
              >
                {ONBOARDING_PROVIDER_TABS.map((tab) => {
                  const active = orchProviderTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`onboarding-orch-provider-${tab.id}`}
                      aria-pressed={active}
                      onClick={() => {
                        setOrchProviderTab(tab.id);
                      }}
                      className={
                        active
                          ? 'px-3 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold transition-colors duration-150'
                          : 'px-3 py-1 rounded-lg text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {providerOrchestratorModels.map((model) => {
                const isSelected = model.id === activeOrchestratorModel.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    data-testid={`onboarding-orch-model-${model.id}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setOrchestratorModelId(model.id);
                      setRawOrchestratorEffect(
                        clampEffectForModel(model, orchestratorEffect),
                      );
                    }}
                    className={
                      isSelected
                        ? 'text-left p-3.5 rounded-xl border-2 border-[var(--foreground)] bg-[var(--card)] space-y-1.5 transition-colors duration-150'
                        : 'text-left p-3.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] space-y-1.5 transition-colors duration-150'
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                        <ProviderBadgeIcon provider={model.provider} />
                        <span>{model.displayName}</span>
                      </span>
                      {isSelected ? <CheckIcon className="w-3.5 h-3.5 text-[var(--foreground)]" /> : null}
                    </div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      <span className="font-mono">{model.id}</span>{` · ${t('organization.wizard.defaultEffect', { effect: formatNativeEffectTitle(model.defaultEffect) })}`}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className={`${TW_SUB_CARD} p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center`}>
              <div className="space-y-1.5" data-testid="onboarding-orch-effect-selector">
                <div className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.effectLabel')}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeOrchestratorModel.effects.map((eff) => {
                    const active = eff === orchestratorEffect;
                    return (
                      <button
                        key={eff}
                        type="button"
                        data-testid={`onboarding-orch-effect-${eff}`}
                        aria-pressed={active}
                        onClick={() => {
                          setRawOrchestratorEffect(eff);
                        }}
                        className={
                          active
                            ? 'px-3 py-1 rounded-lg bg-[var(--foreground)] text-[var(--background)] font-mono text-xs font-semibold transition-colors duration-150'
                            : 'px-3 py-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-mono text-xs text-[var(--foreground)] transition-colors duration-150'
                        }
                      >
                        {formatNativeEffectTitle(eff)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="onboarding-orch-display-name"
                  className="text-xs font-medium text-[var(--foreground)]"
                >
                  {t('organization.wizard.orchestratorName')}
                </label>
                <input
                  id="onboarding-orch-display-name"
                  type="text"
                  aria-label={t('organization.wizard.orchestratorName')}
                  value={customOrchestratorName}
                  onChange={(event) => {
                    setCustomOrchestratorName(event.target.value);
                  }}
                  placeholder={`${activeOrchestratorModel.displayName} Orchestrator`}
                  className={TW_INPUT}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                data-testid="onboarding-prev-step-2"
                onClick={() => {
                  navigateToStep(1);
                }}
                className={TW_BTN_SECONDARY}
              >
                <ArrowLeftIcon className="w-3.5 h-3.5" />
                <span>{t('organization.wizard.prev')}</span>
              </button>
              <button
                type="button"
                data-testid="onboarding-next-step-2"
                onClick={() => {
                  navigateToStep(3);
                }}
                className={TW_BTN_PRIMARY}
              >
                <span>{t('organization.wizard.step2Next')}</span>
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        ) : null}

        {step === 3 ? (
          <motion.div
            key="onboarding-step-3"
            data-testid="onboarding-step-3"
            initial={{ opacity: 0, x: direction * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -16 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">{t('organization.wizard.step3Title')}</h3>
              <p className="text-xs text-[var(--muted-foreground)]">{t('organization.wizard.step3Desc')}</p>
            </div>

            {/* Excluded Agents / Models Matrix */}
            <div
              data-testid="excluded-models-matrix"
              className={`${TW_SUB_CARD} p-4 space-y-2.5`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldIcon className="w-4 h-4 text-[var(--foreground)]" />
                  <span className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.excludeTitle')}</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--card)] border border-[var(--card-border)] text-[11px] font-semibold text-[var(--foreground)]">
                  {t('organization.wizard.excludeCount', { blocked: effectiveExcludedModelIds.length, allowed: allowedModels.length })}
                </span>
              </div>

              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.wizard.excludeHint')}</p>

              {exclusionNotice !== null ? (
                <div
                  role="status"
                  data-testid="excluded-model-notice"
                  className="px-3 py-1.5 rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] text-xs font-medium"
                >
                  {exclusionNotice}
                </div>
              ) : null}

              <div className="pt-1">
                <ExcludedModelsPicker
                  excludedModelIds={effectiveExcludedModelIds}
                  lockedExcludedModelIds={lockedExcludedModelIds}
                  onToggleModel={handleToggleExcludedModel}
                  onToggleProvider={handleToggleExcludedProvider}
                  chipTestIdPrefix="exclude-model-chip-"
                  groupTestIdPrefix="onboarding-excluded-models-group"
                  variant="detailed"
                  surfaceTone="card"
                />
              </div>
            </div>

            {/* Agent Count Selector (1..12) */}
            <div
              data-testid="onboarding-agent-count-selector"
              className={`${TW_SUB_CARD} p-4 space-y-3`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.countTitle')}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {t('organization.wizard.countSummary', { n: agentCount, quorum: verifierQuorum })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="onboarding-auto-select-slots-btn"
                    aria-pressed={allSlotsAuto}
                    onClick={handleToggleAutoAssignAllSlots}
                    className={
                      allSlotsAuto
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold transition-colors duration-150'
                        : TW_BTN_SECONDARY
                    }
                  >
                    <AutoSparkIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t(allSlotsAuto ? 'organization.wizard.autoPickOn' : 'organization.wizard.autoPickOff')}</span>
                  </button>
                  <select
                    aria-label={t('organization.wizard.batchModelAria')}
                    value={effectiveBatchModelId}
                    onChange={(event) => {
                      setBatchModelId(event.target.value);
                    }}
                    className="px-2.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--card)] font-mono text-xs text-[var(--foreground)]"
                  >
                    {allowedModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} · {m.strengthLabel} ({m.provider.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="onboarding-apply-all-model-btn"
                    onClick={handleApplyBatchModelToWorkers}
                    className={TW_BTN_SECONDARY}
                  >
                    <span>{t('organization.wizard.applyAll')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {AGENT_COUNT_OPTIONS.map((count) => {
                  const active = agentCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      data-testid={`onboarding-agent-count-${String(count)}`}
                      aria-pressed={active}
                      onClick={() => {
                        handleChangeAgentCount(count);
                      }}
                      className={
                        active
                          ? 'px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-bold tabular-nums transition-colors duration-150'
                          : 'px-3 py-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] tabular-nums transition-colors duration-150'
                      }
                    >
                      {t('organization.wizard.countOption', { n: count })}
                    </button>
                  );
                })}
              </div>

              {/* Per-Slot Configuration Table */}
              <ul
                data-testid="onboarding-agent-slots-list"
                className="space-y-2 max-h-64 overflow-y-auto codex-scroll pt-1"
              >
                {agentSlots.map((slot, index) => {
                  const slotModel =
                    allowedModels.find((m) => m.id === slot.modelId) ??
                    allowedModels[0] ??
                    modelCatalog.defaultModel;
                  const isSlotAuto = slot.selectionMode === 'auto';
                  return (
                    <li
                      key={slot.slotIndex}
                      data-testid={`onboarding-agent-slot-row-${String(index)}`}
                      className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 flex flex-wrap items-center gap-2"
                    >
                      <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] font-semibold text-[var(--foreground)] tabular-nums">
                        #{String(index + 1).padStart(2, '0')}
                      </span>

                      <button
                        type="button"
                        data-testid={`onboarding-slot-auto-toggle-${String(index)}`}
                        aria-pressed={isSlotAuto}
                        aria-label={t('organization.wizard.slotAutoAria', { n: index + 1 })}
                        onClick={() => {
                          handleToggleSlotAutoMode(index);
                        }}
                        className={
                          isSlotAuto
                            ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] font-semibold transition-colors duration-150'
                            : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                        }
                      >
                        <AutoSparkIcon className="w-3 h-3 shrink-0" />
                        <span>{t(isSlotAuto ? 'organization.wizard.slotAuto' : 'organization.wizard.slotManual')}</span>
                      </button>

                      <input
                        type="text"
                        aria-label={t('organization.wizard.slotHandleAria', { n: index + 1 })}
                        data-testid={`onboarding-slot-handle-${String(index)}`}
                        value={slot.rosterName}
                        onChange={(event) => {
                          handleUpdateSlot(index, { rosterName: event.target.value });
                        }}
                        className="w-32 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)]"
                      />

                      <select
                        aria-label={t('organization.wizard.slotRoleAria', { n: index + 1 })}
                        data-testid={`onboarding-slot-role-${String(index)}`}
                        value={slot.role}
                        onChange={(event) => {
                          const val = event.target.value;
                          if (isSlotRole(val)) {
                            handleUpdateSlot(index, { role: val });
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)]"
                      >
                        {SLOT_ROLE_OPTIONS.map((roleOpt) => (
                          <option key={roleOpt.value} value={roleOpt.value}>
                            {t(roleOpt.labelKey)}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={t('organization.wizard.slotModelAria', { n: index + 1 })}
                        data-testid={`onboarding-slot-model-${String(index)}`}
                        value={slotModel.id}
                        onChange={(event) => {
                          handleUpdateSlot(index, { modelId: event.target.value });
                        }}
                        className="flex-1 min-w-40 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)]"
                      >
                        {allowedModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName} · {m.strengthLabel} ({m.provider.toUpperCase()})
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={t('organization.wizard.slotEffectAria', { n: index + 1 })}
                        data-testid={`onboarding-slot-effect-${String(index)}`}
                        value={slot.effect}
                        onChange={(event) => {
                          handleUpdateSlot(index, { effect: event.target.value });
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono text-xs text-[var(--foreground)]"
                      >
                        {slotModel.effects.map((eff) => (
                          <option key={eff} value={eff}>
                            {formatNativeEffectTitle(eff)}
                          </option>
                        ))}
                      </select>

                      {isSlotAuto && slot.selectionReason !== undefined ? (
                        <span
                          data-testid={`onboarding-slot-auto-reason-${String(index)}`}
                          className="w-full text-[11px] text-[var(--muted-foreground)] pl-1"
                        >
                          {t('organization.wizard.autoReason', { reason: slot.selectionReason })}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                data-testid="onboarding-prev-step-3"
                onClick={() => {
                  navigateToStep(2);
                }}
                className={TW_BTN_SECONDARY}
              >
                <ArrowLeftIcon className="w-3.5 h-3.5" />
                <span>{t('organization.wizard.prev')}</span>
              </button>
              <button
                type="button"
                data-testid="onboarding-next-step-3"
                onClick={() => {
                  navigateToStep(4);
                }}
                className={TW_BTN_PRIMARY}
              >
                <span>{t('organization.wizard.step3Next')}</span>
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        ) : null}

        {step === 4 ? (
          <motion.div
            key="onboarding-step-4"
            data-testid="onboarding-step-4"
            initial={{ opacity: 0, x: direction * 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -16 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">{t('organization.wizard.step4Title')}</h3>
              <p className="text-xs text-[var(--muted-foreground)]">{t('organization.wizard.step4Desc')}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="onboarding-team-name-input"
                  className="text-xs font-medium text-[var(--foreground)]"
                >
                  {t('organization.wizard.teamName')}
                </label>
                <input
                  id="onboarding-team-name-input"
                  data-testid="onboarding-team-name-input"
                  type="text"
                  aria-label={t('organization.wizard.teamName')}
                  value={teamName}
                  onChange={(event) => {
                    setTeamName(event.target.value);
                  }}
                  placeholder={`${effectiveWorkspaceName} Operations Team`}
                  className={TW_INPUT}
                />
              </div>

              <div className="space-y-1">
                <span className="text-xs font-medium text-[var(--foreground)]">{t('organization.wizard.templates')}</span>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {MISSION_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`onboarding-mission-template-${tpl.id}`}
                      onClick={() => {
                        setMissionPrompt(tpl.prompt);
                      }}
                      className={TW_BTN_SECONDARY}
                    >
                      <span>{t(tpl.labelKey)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="onboarding-mission-prompt"
                className="text-xs font-medium text-[var(--foreground)]"
              >
                {t('organization.wizard.missionLabel')}
              </label>
              <textarea
                id="onboarding-mission-prompt"
                data-testid="onboarding-mission-prompt"
                aria-label={t('organization.wizard.missionAria')}
                rows={3}
                value={missionPrompt}
                onChange={(event) => {
                  setMissionPrompt(event.target.value);
                }}
                placeholder={t('organization.wizard.missionPlaceholder')}
                className={`${TW_INPUT} resize-none text-sm`}
              />
            </div>

            {/* Execution Mode Selector */}
            <div
              data-testid="onboarding-execution-mode-selector"
              className="grid grid-cols-1 gap-3"
            >
              <button
                type="button"
                data-testid="onboarding-mode-dag"
                aria-pressed={true}
                onClick={() => {
                  setExecutionMode('dag');
                  setModeBurstKey((prev) => prev + 1);
                }}
                className="dag-mode-wave-surface text-left p-3.5 rounded-2xl border-2 border-[var(--link)] bg-[var(--card)] space-y-1.5 transition-colors duration-150"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                    <GitBranchIcon
                      className="w-4 h-4 text-[var(--link)]"
                      active
                      burstKey={modeBurstKey}
                    />
                    <span>{t('organization.wizard.dagTitle')}</span>
                  </span>
                  <CheckIcon className="w-4 h-4 text-[var(--link)]" />
                </div>
                <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{t('organization.wizard.dagDesc')}</p>
              </button>
            </div>

            {/* Permission Level Selector (Codex & Antigravity Unified Purple Shield for Full Access) */}
            <div className="space-y-2" data-testid="onboarding-permission-selector">
              <div className="text-xs font-semibold text-[var(--foreground)]">{t('organization.wizard.permissionTitle')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  data-testid="onboarding-permission-read-only"
                  aria-pressed={permissionLevel === 'read-only'}
                  onClick={() => {
                    handleSelectPermission('read-only');
                  }}
                  className={
                    permissionLevel === 'read-only'
                      ? 'text-left p-3 rounded-xl border-2 border-[var(--foreground)] bg-[var(--card)] space-y-1 transition-colors duration-150'
                      : 'text-left p-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] space-y-1 transition-colors duration-150'
                  }
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                    <ShieldIcon className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
                    <span>{t('organization.permission.readOnly')}</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.wizard.readOnlyDesc')}</p>
                </button>

                <button
                  type="button"
                  data-testid="onboarding-permission-workspace-write"
                  aria-pressed={permissionLevel === 'workspace-write'}
                  onClick={() => {
                    handleSelectPermission('workspace-write');
                  }}
                  className={
                    permissionLevel === 'workspace-write'
                      ? 'text-left p-3 rounded-xl border-2 border-[var(--foreground)] bg-[var(--card)] space-y-1 transition-colors duration-150'
                      : 'text-left p-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] space-y-1 transition-colors duration-150'
                  }
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                    <ShieldIcon className="w-3.5 h-3.5 text-[var(--link)]" />
                    <span>{t('organization.permission.workspaceWrite')}</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.wizard.workspaceWriteDesc')}</p>
                </button>

                <button
                  type="button"
                  data-testid="onboarding-permission-full-access"
                  aria-pressed={permissionLevel === 'full-access'}
                  onClick={() => {
                    handleSelectPermission('full-access');
                  }}
                  className={
                    permissionLevel === 'full-access'
                      ? 'text-left p-3 rounded-xl border-2 border-[#7c3aed] bg-[#7c3aed]/10 space-y-1 transition-colors duration-150'
                      : 'text-left p-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] hover:bg-[var(--secondary)] space-y-1 transition-colors duration-150'
                  }
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7c3aed]">
                    <ShieldIcon className="w-3.5 h-3.5 text-[#7c3aed]" />
                    <span>{t('approval.fullAccess')}</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.wizard.fullAccessDesc')}</p>
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
              <input
                type="checkbox"
                className="accent-[var(--foreground)]"
                checked={triggerLeaderElection}
                onChange={(event) => {
                  setTriggerLeaderElection(event.target.checked);
                }}
              />
              <span>{t('organization.wizard.triggerElection')}</span>
            </label>

            {launchError !== null ? (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
              >
                {launchError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                data-testid="onboarding-prev-step-4"
                onClick={() => {
                  navigateToStep(3);
                }}
                className={TW_BTN_SECONDARY}
              >
                <ArrowLeftIcon className="w-3.5 h-3.5" />
                <span>{t('organization.wizard.prev')}</span>
              </button>

              <button
                type="button"
                data-testid="onboarding-launch-mission-btn"
                disabled={isCeoLaunchDisabled(isLaunching, modelCatalog.loaded)}
                onClick={() => {
                  void handleLaunchMission();
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity duration-150"
              >
                <PlayIcon className="w-3.5 h-3.5" />
                <span>{t(isLaunching ? 'organization.wizard.launching' : 'organization.wizard.launch')}</span>
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Unified Codex/AGY Full Access Confirmation Modal */}
      {pendingFullAccessModal ? (
        <div
          data-testid="onboarding-full-access-modal-backdrop"
          className={TW_MODAL_BACKDROP}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="onboarding-full-access-title"
            data-testid="onboarding-full-access-modal"
            className={TW_MODAL_SURFACE}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <WarningTriangleSvg className="w-5 h-5 shrink-0 text-[var(--foreground)]" />
                <h3
                  id="onboarding-full-access-title"
                  className="text-base font-bold tracking-tight text-[var(--foreground)]"
                >
                  {t('organization.permission.confirmTitle')}
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#7c3aed]/12 font-mono text-[11px] font-semibold text-[#7c3aed]">
                <ShieldIcon className="w-3 h-3 text-[#7c3aed]" />
                <span>{t('organization.wizard.fullAccessBadge')}</span>
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t('organization.wizard.fullAccessWarning')}</p>

            <div className={TW_MODAL_GROUP_LIST}>
              <div className="flex items-start gap-3 py-2.5">
                <FolderAccessSvg className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[var(--foreground)]">{t('organization.wizard.accessFiles')}</div>
                  <div className="text-xs text-[var(--muted-foreground)] leading-snug">{t('organization.wizard.accessFilesDesc')}</div>
                </div>
              </div>

              <div className="flex items-start gap-3 py-2.5">
                <TerminalAccessSvg className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[var(--foreground)]">{t('organization.wizard.accessTerminal')}</div>
                  <div className="text-xs text-[var(--muted-foreground)] leading-snug">{t('organization.wizard.accessTerminalDesc')}</div>
                </div>
              </div>

              <div className="flex items-start gap-3 py-2.5">
                <InternetAccessSvg className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[var(--foreground)]">{t('organization.wizard.accessInternet')}</div>
                  <div className="text-xs text-[var(--muted-foreground)] leading-snug">{t('organization.wizard.accessInternetDesc')}</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="onboarding-full-access-cancel-btn"
                onClick={() => {
                  setPendingFullAccessModal(false);
                }}
                className={TW_BTN_CANCEL_PILL}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                data-testid="onboarding-full-access-confirm-btn"
                onClick={handleConfirmFullAccess}
                className={TW_BTN_DANGER_CONFIRM_PILL}
              >
                <WarningTriangleSvg className="w-3.5 h-3.5 shrink-0" />
                <span>{t('organization.wizard.confirm')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
