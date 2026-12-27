import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { ScheduledModelSelection } from '../../api/scheduledActionBuilder';
import type {
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  ScheduledJobItem,
} from '../../api/types';
import type { DiscussionHandoffDefaults } from './DiscussionHandoffPanel';
import {
  DiscussionScheduleHandoffSlot,
  type SessionScheduleHandoffRecord,
} from './DiscussionScheduleHandoffPanel';
import {
  buildHandoffCreateScheduleRequest,
  type HandoffScheduleFormValues,
  type ScheduleHandoffReceipt,
} from './discussionScheduleHandoffHelpers';
import type { OrganizationTeamOption } from './organizationTeamExecution';
import type {
  DiscussionModelsMap,
  DiscussionRequest,
  DiscussionRoomClient,
} from './runDiscussion';
import { describeError } from '../../api/gatewayErrors';

export interface UseDiscussionScheduleHandoffParams {
  readonly sessionId: string | null;
  readonly running: boolean;
  readonly stateRequest: DiscussionRequest | null;
  readonly fallbackModels: DiscussionModelsMap;
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly organizationTeams: readonly OrganizationTeamOption[];
  readonly handoffDefaults: DiscussionHandoffDefaults;
  readonly scheduleDefaultSelection: ScheduledModelSelection | undefined;
  readonly discussionClient: DiscussionRoomClient | undefined;
  readonly onCreateSchedule?:
    | ((request: CreateScheduleRequest) => Promise<readonly ScheduledJobItem[] | undefined>)
    | undefined;
  readonly onOpenScheduledView?: (() => void) | undefined;
}

export interface DiscussionArenaScheduleHandoffProps {
  readonly scheduleSection: ReactNode;
  readonly hasScheduleContent: boolean;
  readonly scheduleSaved: boolean;
  readonly onRequestScheduleHandoff: (() => void) | undefined;
}

type PatchScheduleRecord = (sessionId: string, patch: Partial<SessionScheduleHandoffRecord>) => void;

function emptySessionRecord(sessionId: string): SessionScheduleHandoffRecord {
  return {
    sessionId,
    draft: null,
    draftBusy: false,
    draftError: null,
    registerBusy: false,
    registerError: null,
    receipt: null,
  };
}

function resolveModeratorMeta(
  stateRequest: DiscussionRequest | null,
  fallbackModels: DiscussionModelsMap,
): {
  readonly modelId: string;
  readonly displayName: string;
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly effect: string;
} {
  const moderator = stateRequest !== null ? stateRequest.models.moderator : fallbackModels.moderator;
  const effect = stateRequest?.effects?.moderator ?? moderator.defaultEffect;
  return {
    modelId: moderator.id,
    displayName: moderator.displayName,
    provider: moderator.provider,
    effect,
  };
}

function resolveCreatedScheduleReceipt(
  schedules: readonly ScheduledJobItem[] | undefined,
  sessionId: string,
  request: CreateScheduleRequest,
): ScheduleHandoffReceipt {
  if (schedules !== undefined) {
    const matched = [...schedules]
      .reverse()
      .find((item) => item.sourceSessionId === sessionId && item.title === request.title);
    if (matched !== undefined) {
      return {
        title: matched.title,
        approvalState: matched.approvalState,
      };
    }
  }
  return {
    title: request.title,
    approvalState: request.requiresCeoApproval === true ? 'pending_ceo_approval' : 'approved',
  };
}

/** A schedule draft belongs to its session: another session drafting its own does not stop it. */
async function runScheduleSynthesis(args: {
  readonly sessionId: string;
  readonly additionalInstructions: string | undefined;
  readonly createFn: NonNullable<DiscussionRoomClient['createScheduleHandoff']>;
  readonly aborts: Map<string, AbortController>;
  readonly patchRecord: PatchScheduleRecord;
  readonly t: TFunction;
}): Promise<void> {
  const { sessionId, createFn, aborts, patchRecord, t } = args;
  aborts.get(sessionId)?.abort();
  const controller = new AbortController();
  aborts.set(sessionId, controller);
  const isCurrentRun = (): boolean => aborts.get(sessionId) === controller;

  patchRecord(sessionId, { draftBusy: true, draftError: null });

  try {
    const response = await createFn(
      sessionId,
      args.additionalInstructions !== undefined
        ? { additionalInstructions: args.additionalInstructions }
        : {},
      controller.signal,
    );
    if (!isCurrentRun()) return;
    aborts.delete(sessionId);
    patchRecord(sessionId, { draft: response, draftBusy: false, draftError: null });
  } catch (error: unknown) {
    if (!isCurrentRun()) return;
    aborts.delete(sessionId);
    const message =
      describeError(error, t('discussionArena.scheduleHandoff.synthesizeFailed'));
    patchRecord(sessionId, { draftBusy: false, draftError: message });
  }
}

async function persistCreatedSchedule(
  request: CreateScheduleRequest,
  params: UseDiscussionScheduleHandoffParams,
): Promise<readonly ScheduledJobItem[] | undefined> {
  if (params.onCreateSchedule !== undefined) {
    return params.onCreateSchedule(request);
  }
  if (params.discussionClient?.createSchedule !== undefined) {
    return (await params.discussionClient.createSchedule(request)).schedules;
  }
  return undefined;
}

async function runScheduleRegistration(args: {
  readonly sessionId: string;
  readonly values: HandoffScheduleFormValues;
  readonly params: UseDiscussionScheduleHandoffParams;
  readonly moderator: ReturnType<typeof resolveModeratorMeta>;
  readonly patchRecord: PatchScheduleRecord;
  readonly t: TFunction;
}): Promise<void> {
  const { sessionId, values, params, moderator, patchRecord, t } = args;
  const built = buildHandoffCreateScheduleRequest({
    sessionId,
    values,
    activeWorkspaceId: params.activeWorkspaceId,
    activeWorkspaceName: params.activeWorkspaceName,
    activeWorkspacePath: params.activeWorkspacePath,
    activeWorkspaceScope: params.activeWorkspaceScope,
    organizationTeams: params.organizationTeams,
    defaultSelection: params.scheduleDefaultSelection,
    fallbackModel: {
      modelId: moderator.modelId,
      provider: moderator.provider,
      effect: moderator.effect,
    },
    approvalMode: params.handoffDefaults.approvalMode,
    dagAgentCount: params.handoffDefaults.dagAgentCount,
    dagAgentSlots: params.handoffDefaults.dagAgentSlots,
    excludedModelIds: params.handoffDefaults.dagExcludedModelIds,
  });

  if (!built.ok) {
    patchRecord(sessionId, { registerError: built.message });
    return;
  }

  patchRecord(sessionId, { registerBusy: true, registerError: null });

  try {
    const schedulesResult = await persistCreatedSchedule(built.request, params);
    const receipt = resolveCreatedScheduleReceipt(schedulesResult, sessionId, built.request);
    patchRecord(sessionId, { registerBusy: false, registerError: null, receipt });
  } catch (error: unknown) {
    const message =
      describeError(error, t('discussionArena.scheduleHandoff.registerFailed'));
    patchRecord(sessionId, { registerBusy: false, registerError: message });
  }
}

function hasSessionScheduleContent(current: SessionScheduleHandoffRecord | null): boolean {
  if (current === null) return false;
  return current.draft !== null || current.draftBusy || current.draftError !== null;
}

export function useDiscussionScheduleHandoff(
  params: UseDiscussionScheduleHandoffParams,
): { readonly arenaProps: DiscussionArenaScheduleHandoffProps } {
  const { t } = useTranslation();
  const [records, setRecords] = useState<ReadonlyMap<string, SessionScheduleHandoffRecord>>(() => new Map());
  const abortsRef = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const aborts = abortsRef.current;
    return () => {
      for (const controller of aborts.values()) controller.abort();
    };
  }, []);

  const patchRecord: PatchScheduleRecord = (sessionId, patch) => {
    setRecords((prev) => new Map(prev).set(sessionId, { ...(prev.get(sessionId) ?? emptySessionRecord(sessionId)), ...patch }));
  };

  const activeSessionId = params.sessionId;
  const current = (activeSessionId !== null ? records.get(activeSessionId) : undefined) ?? null;
  const createFn = params.discussionClient?.createScheduleHandoff;
  const canSynthesize = activeSessionId !== null && !params.running && createFn !== undefined;
  const canCreate =
    params.onCreateSchedule !== undefined || params.discussionClient?.createSchedule !== undefined;
  const moderator = resolveModeratorMeta(params.stateRequest, params.fallbackModels);
  const hasScheduleContent = hasSessionScheduleContent(current);

  const cancelSynthesize = (): void => {
    if (activeSessionId === null) return;
    abortsRef.current.get(activeSessionId)?.abort();
    abortsRef.current.delete(activeSessionId);
    patchRecord(activeSessionId, { draftBusy: false });
  };

  const triggerSynthesize = (additionalInstructions?: string): void => {
    if (activeSessionId === null || params.running || createFn === undefined) return;
    void runScheduleSynthesis({
      sessionId: activeSessionId,
      additionalInstructions,
      createFn,
      aborts: abortsRef.current,
      patchRecord,
      t,
    });
  };

  const handleRegister = async (values: HandoffScheduleFormValues): Promise<void> => {
    if (activeSessionId === null || !canCreate) return;
    await runScheduleRegistration({
      sessionId: activeSessionId,
      values,
      params,
      moderator,
      patchRecord,
      t,
    });
  };

  const sectionEnabled = activeSessionId !== null && (canSynthesize || hasScheduleContent);
  const scheduleSection: ReactNode = sectionEnabled ? (
    <DiscussionScheduleHandoffSlot
      current={current}
      moderatorModelName={moderator.displayName}
      workspaceScopeReady={params.activeWorkspaceScope !== null}
      organizationTeams={params.organizationTeams}
      onRequestSynthesize={triggerSynthesize}
      onCancelSynthesize={cancelSynthesize}
      onRegisterSchedule={handleRegister}
      onOpenScheduledView={params.onOpenScheduledView}
    />
  ) : undefined;

  return {
    arenaProps: {
      scheduleSection,
      hasScheduleContent,
      scheduleSaved: current !== null && current.receipt !== null,
      onRequestScheduleHandoff:
        canSynthesize && canCreate ? () => triggerSynthesize() : undefined,
    },
  };
}
