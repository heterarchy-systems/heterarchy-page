import { buildCreateDiscussionWireBody } from './discussionGatewayHelpers';
import type {
  CreateScheduleRequest,
  ScheduledAction,
  ScheduledTrigger,
  UpdateScheduleRequest,
} from './types';

export function buildScheduledTriggerWire(trigger: ScheduledTrigger): Record<string, unknown> {
  if (trigger.kind === 'once') {
    return { kind: trigger.kind, run_at_ms: trigger.runAtMs, timezone: trigger.timezone };
  }
  return {
    kind: trigger.kind,
    cron_expression: trigger.cronExpression,
    timezone: trigger.timezone,
  };
}

function buildScheduledChatRequestWire(
  request: Extract<ScheduledAction, { readonly kind: 'chat' }>['request'],
): Record<string, unknown> {
  return {
    thread_id: request.threadId,
    workspace_id: request.workspaceId,
    workspace_name: request.workspaceName,
    workspace_path: request.workspacePath ?? null,
    message: request.message,
    model_id: request.modelId,
    provider: request.provider,
    effect: request.effect,
    fast_mode: request.fastMode,
    enable_web_search: request.enableWebSearch ?? false,
    attached_skills: [...request.attachedSkills],
    approval_mode: request.approval_mode ?? request.approvalMode ?? 'read-only',
  };
}

function buildScheduledDagRequestWire(
  request: Extract<ScheduledAction, { readonly kind: 'dag' }>['request'],
): Record<string, unknown> {
  return {
    scope: request.scope,
    authority: request.authority,
    count: request.count,
    provider: request.provider,
    model_id: request.model_id,
    effect: request.effect,
    prompt: request.prompt,
    approval_mode: request.approval_mode,
    agent_slots: request.agent_slots.map((slot) => ({
      slotIndex: slot.slotIndex,
      rosterName: slot.rosterName,
      role: slot.role,
      provider: slot.provider,
      modelId: slot.modelId,
      effect: slot.effect,
      selectionMode: slot.selectionMode,
      selectionReason: slot.selectionReason,
      writeFiles: slot.writeFiles === null ? null : [...slot.writeFiles],
      objective: slot.objective,
      allowSubagents: slot.allowSubagents,
    })),
    excluded_model_ids: [...request.excluded_model_ids],
    workspace_host_path: request.workspace_host_path,
    staged_dag_waves: request.staged_dag_waves,
    autonomous_coordinator: request.autonomous_coordinator,
  };
}

export function buildScheduledActionWire(action: ScheduledAction): Record<string, unknown> {
  if (action.kind === 'chat') {
    return { kind: action.kind, request: buildScheduledChatRequestWire(action.request) };
  }
  if (action.kind === 'discussion') {
    return {
      kind: action.kind,
      request: buildCreateDiscussionWireBody(action.request),
    };
  }
  return { kind: action.kind, request: buildScheduledDagRequestWire(action.request) };
}

/**
 * Team target of a schedule. `organization_id` makes the team a native Organization team and is only
 * meaningful with `team_id`; the gateway rejects it alone, so it is refused here before sending.
 */
function buildScheduleTeamTargetWire(
  request: Pick<CreateScheduleRequest, 'teamId' | 'teamName' | 'organizationId'>,
): Record<string, unknown> {
  const teamId = request.teamId ?? null;
  const organizationId = request.organizationId ?? null;
  if (organizationId !== null && teamId === null) {
    throw new Error('A schedule that targets an organization must also name the team.');
  }
  return { team_id: teamId, team_name: request.teamName ?? null, organization_id: organizationId };
}

export function buildCreateScheduleWireBody(request: CreateScheduleRequest): Record<string, unknown> {
  return {
    title: request.title,
    workspace_id: request.workspaceId,
    workspace_name: request.workspaceName,
    frequency_label: request.frequencyLabel,
    skill_package_id: request.skillPackageId,
    trigger: buildScheduledTriggerWire(request.trigger),
    action: buildScheduledActionWire(request.action),
    ...buildScheduleTeamTargetWire(request),
    created_by_kind: request.createdByKind ?? 'user',
    source_session_id: request.sourceSessionId ?? null,
    inject_prior_summary: request.injectPriorSummary ?? true,
    requires_ceo_approval: request.requiresCeoApproval ?? false,
    escalation_reason: request.escalationReason ?? null,
  };
}

export function buildUpdateScheduleWireBody(request: UpdateScheduleRequest): Record<string, unknown> {
  return {
    title: request.title,
    workspace_id: request.workspaceId,
    workspace_name: request.workspaceName,
    frequency_label: request.frequencyLabel ?? null,
    skill_package_id: request.skillPackageId,
    trigger: buildScheduledTriggerWire(request.trigger),
    action: buildScheduledActionWire(request.action),
    ...buildScheduleTeamTargetWire(request),
    inject_prior_summary: request.injectPriorSummary ?? true,
    enabled: request.enabled ?? true,
  };
}
