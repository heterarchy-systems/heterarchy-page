import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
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
  readonly activeTeamPreset: { readonly teamId: string; readonly teamName: string } | null;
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
        scheduleId: matched.scheduleId,
        title: matched.title,
        approvalState: matched.approvalState,
      };
    }
  }
  return {
    scheduleId: null,
    title: request.title,
    approvalState: request.requiresCeoApproval === true ? 'pending_ceo_approval' : 'approved',
  };
}

async function runScheduleSynthesis(args: {
  readonly sessionId: string;
  readonly additionalInstructions: string | undefined;
  readonly createFn: NonNullable<DiscussionRoomClient['createScheduleHandoff']>;
  readonly abortRef: RefObject<AbortController | null>;
  readonly nonceRef: RefObject<number>;
  readonly setRecord: Dispatch<SetStateAction<SessionScheduleHandoffRecord | null>>;
  readonly t: TFunction;
}): Promise<void> {
  const { sessionId, createFn, abortRef, nonceRef, setRecord, t } = args;
  nonceRef.current += 1;
  const runNonce = nonceRef.current;
  abortRef.current?.abort();
  const controller = new AbortController();
  abortRef.current = controller;

  setRecord((prev) => ({
    ...(prev?.sessionId === sessionId ? prev : emptySessionRecord(sessionId)),
    draftBusy: true,
    draftError: null,
  }));

  try {
    const response = await createFn(
      sessionId,
      args.additionalInstructions !== undefined
        ? { additionalInstructions: args.additionalInstructions }
        : {},
      controller.signal,
    );
    if (nonceRef.current !== runNonce || controller.signal.aborted) return;
    setRecord((prev) => ({
      ...(prev?.sessionId === sessionId ? prev : emptySessionRecord(sessionId)),
      draft: response,
      draftBusy: false,
      draftError: null,
    }));
  } catch (error: unknown) {
    if (nonceRef.current !== runNonce || controller.signal.aborted) return;
    const message =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : t('discussionArena.scheduleHandoff.synthesizeFailed');
    setRecord((prev) => ({
      ...(prev?.sessionId === sessionId ? prev : emptySessionRecord(sessionId)),
      draftBusy: false,
      draftError: message,
    }));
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
  readonly setRecord: Dispatch<SetStateAction<SessionScheduleHandoffRecord | null>>;
  readonly t: TFunction;
}): Promise<void> {
  const { sessionId, values, params, moderator, setRecord, t } = args;
  const built = buildHandoffCreateScheduleRequest({
    sessionId,
    values,
    activeWorkspaceId: params.activeWorkspaceId,
    activeWorkspaceName: params.activeWorkspaceName,
    activeWorkspacePath: params.activeWorkspacePath,
    activeWorkspaceScope: params.activeWorkspaceScope,
    organizationTeams: params.organizationTeams,
    defaultTeamPreset: params.activeTeamPreset,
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
    setRecord((prev) =>
      prev?.sessionId === sessionId ? { ...prev, registerError: built.message } : prev,
    );
    return;
  }

  setRecord((prev) =>
    prev?.sessionId === sessionId ? { ...prev, registerBusy: true, registerError: null } : prev,
  );

  try {
    const schedulesResult = await persistCreatedSchedule(built.request, params);
    const receipt = resolveCreatedScheduleReceipt(schedulesResult, sessionId, built.request);
    setRecord((prev) =>
      prev?.sessionId === sessionId
        ? { ...prev, registerBusy: false, registerError: null, receipt }
        : prev,
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : t('discussionArena.scheduleHandoff.registerFailed');
    setRecord((prev) =>
      prev?.sessionId === sessionId
        ? { ...prev, registerBusy: false, registerError: message }
        : prev,
    );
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
  const [record, setRecord] = useState<SessionScheduleHandoffRecord | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nonceRef = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  const activeSessionId = params.sessionId;
  const current =
    activeSessionId !== null && record !== null && record.sessionId === activeSessionId
      ? record
      : null;
  const createFn = params.discussionClient?.createScheduleHandoff;
  const canSynthesize = activeSessionId !== null && !params.running && createFn !== undefined;
  const canCreate =
    params.onCreateSchedule !== undefined || params.discussionClient?.createSchedule !== undefined;
  const moderator = resolveModeratorMeta(params.stateRequest, params.fallbackModels);
  const hasScheduleContent = hasSessionScheduleContent(current);

  const cancelSynthesize = (): void => {
    nonceRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setRecord((prev) =>
      activeSessionId !== null && prev !== null && prev.sessionId === activeSessionId
        ? { ...prev, draftBusy: false }
        : prev,
    );
  };

  const triggerSynthesize = (additionalInstructions?: string): void => {
    if (activeSessionId === null || params.running || createFn === undefined) return;
    void runScheduleSynthesis({
      sessionId: activeSessionId,
      additionalInstructions,
      createFn,
      abortRef,
      nonceRef,
      setRecord,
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
      setRecord,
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
      defaultTeamPreset={params.activeTeamPreset}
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
