// Domain client (discussionClient) — split from src/renderer/api/gatewayClient.ts.

import { decodeCommitDiscussionAdrResponse, decodeDiscussionAdrDraftResponse, decodeDiscussionDeleteResponse, decodeDiscussionHarnessTemplate, decodeDiscussionListResponse, decodeDiscussionPersonaDeleteResponse, decodeDiscussionPersonaItem, decodeDiscussionPersonaListResponse, decodeDiscussionPlanHandoffResponse, decodeDiscussionPlanHandoffStreamFrame, decodeDiscussionSessionResponse, decodeDiscussionSourceSnippetResponse, decodeDiscussionStreamFrame, decodeModeratorSystemPromptDeleteResponse, decodeModeratorSystemPromptItem, decodeModeratorSystemPromptListResponse, decodeVerifyDiscussionCitationsResponse } from '../decoders';
import { buildCreateDiscussionWireBody, buildDiscussionInterventionWireBody, buildForkDiscussionWireBody, buildResumeDiscussionWireBody, buildUpsertModeratorSystemPromptWireBody } from '../discussionGatewayHelpers';
import { GatewayHttpError, extractGatewayError } from '../gatewayErrors';
import { decodeDiscussionScheduleHandoffResponse } from '../scheduledDecoders';
import { readSseFrames } from '../sseParser';
import type { CommitDiscussionAdrRequest, CommitDiscussionAdrResponse, CreateDiscussionAdrDraftRequest, CreateDiscussionCompactionRequest, CreateDiscussionSessionRequest, DiscussionAdrDraftResponse, DiscussionDeleteResponse, DiscussionExtensionDecisionRequest, DiscussionHarnessTemplate, DiscussionListResponse, DiscussionPersonaDeleteResponse, DiscussionPersonaItem, DiscussionPersonaListResponse, DiscussionPlanHandoffResponse, DiscussionPlanHandoffStreamFrame, DiscussionScheduleHandoffResponse, DiscussionSessionResponse, DiscussionSourceSnippetResponse, DiscussionStreamFrame, ForkDiscussionSessionRequest, ModeratorSystemPromptDeleteResponse, ModeratorSystemPromptItem, ModeratorSystemPromptListResponse, PlanDiscussionHandoffRequest, ReadDiscussionSourceSnippetRequest, ResumeDiscussionSessionRequest, ScheduleDiscussionHandoffRequest, SubmitDiscussionInterventionOptions, UpdateDiscussionSessionRequest, UpsertDiscussionPersonaRequest, UpsertModeratorSystemPromptRequest, VerifyDiscussionCitationsRequest, VerifyDiscussionCitationsResponse } from '../types';
import type { GatewayClientContext } from './clientContext';

export async function getDiscussionHarnessTemplate(ctx: GatewayClientContext, preset?: string | null, signal?: AbortSignal): Promise<DiscussionHarnessTemplate> {
    const query =
      preset !== undefined && preset !== null && preset.trim().length > 0
        ? `?preset=${encodeURIComponent(preset.trim())}`
        : '';
    const raw = await ctx.requestJson(
      'GET',
      `/diagnostics/console/discussion/harness${query}`,
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionHarnessTemplate(raw);
  }

export async function listDiscussionPersonas(ctx: GatewayClientContext, signal?: AbortSignal): Promise<DiscussionPersonaListResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/discussion/personas',
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionPersonaListResponse(raw);
  }

export async function upsertDiscussionPersona(ctx: GatewayClientContext, request: UpsertDiscussionPersonaRequest, signal?: AbortSignal): Promise<DiscussionPersonaItem> {
    const wireBody = {
      fileName: request.fileName ?? null,
      tomlContent: request.tomlContent,
      overwrite: request.overwrite === true,
    };
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/discussion/personas',
      'none',
      wireBody,
      signal,
    );
    return decodeDiscussionPersonaItem(raw);
  }

export async function deleteDiscussionPersona(ctx: GatewayClientContext, personaId: string, signal?: AbortSignal): Promise<DiscussionPersonaDeleteResponse> {
    const raw = await ctx.requestJson(
      'DELETE',
      `/diagnostics/console/discussion/personas/${encodeURIComponent(personaId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionPersonaDeleteResponse(raw);
  }

export async function listModeratorSystemPrompts(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ModeratorSystemPromptListResponse> {
    return decodeModeratorSystemPromptListResponse(await ctx.requestJson('GET', '/diagnostics/console/discussion/moderator-prompts', 'none', undefined, signal));
  }

export async function upsertModeratorSystemPrompt(ctx: GatewayClientContext, request: UpsertModeratorSystemPromptRequest, signal?: AbortSignal): Promise<ModeratorSystemPromptItem> {
    return decodeModeratorSystemPromptItem(await ctx.requestJson('POST', '/diagnostics/console/discussion/moderator-prompts', 'none', buildUpsertModeratorSystemPromptWireBody(request), signal));
  }

export async function deleteModeratorSystemPrompt(ctx: GatewayClientContext, promptId: string, signal?: AbortSignal): Promise<ModeratorSystemPromptDeleteResponse> {
    return decodeModeratorSystemPromptDeleteResponse(await ctx.requestJson('DELETE', `/diagnostics/console/discussion/moderator-prompts/${encodeURIComponent(promptId)}`, 'none', undefined, signal));
  }

export async function listDiscussions(ctx: GatewayClientContext, workspaceId?: string | null, signal?: AbortSignal): Promise<DiscussionListResponse> {
    const query =
      workspaceId !== undefined && workspaceId !== null && workspaceId.trim().length > 0
        ? `?workspace_id=${encodeURIComponent(workspaceId.trim())}`
        : '';
    return decodeDiscussionListResponse(await ctx.requestJson('GET', `/diagnostics/console/discussions${query}`, 'none', undefined, signal));
  }

export async function createDiscussion(ctx: GatewayClientContext, request: CreateDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', '/diagnostics/console/discussions', 'none', buildCreateDiscussionWireBody(request), signal));
  }

export async function getDiscussion(ctx: GatewayClientContext, sessionId: string, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('GET', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', undefined, signal));
  }

export async function updateDiscussion(ctx: GatewayClientContext, sessionId: string, patch: UpdateDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    const wireBody: Record<string, unknown> = {
      title: patch.title ?? null,
      favorite: patch.favorite ?? null,
      ...(patch.adrReceipt !== undefined ? { adrReceipt: patch.adrReceipt } : {}),
      ...(patch.planLaunch !== undefined ? { planLaunch: patch.planLaunch } : {}),
    };
    return decodeDiscussionSessionResponse(await ctx.requestJson('PATCH', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', wireBody, signal));
  }

export async function deleteDiscussion(ctx: GatewayClientContext, sessionId: string, signal?: AbortSignal): Promise<DiscussionDeleteResponse> {
    return decodeDiscussionDeleteResponse(await ctx.requestJson('DELETE', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', undefined, signal));
  }

export async function submitDiscussionIntervention(ctx: GatewayClientContext, sessionId: string, text: string, signal?: AbortSignal, requestIdOrOptions?: string | SubmitDiscussionInterventionOptions): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/interventions`, 'none', buildDiscussionInterventionWireBody(text, requestIdOrOptions), signal));
  }

export async function submitDiscussionExtensionDecision(ctx: GatewayClientContext, sessionId: string, request: DiscussionExtensionDecisionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/extension-decision`, 'none', { approve: request.approve, ...(request.extraRounds !== undefined ? { extraRounds: request.extraRounds } : {}) }, signal));
  }

export async function stopDiscussion(ctx: GatewayClientContext, sessionId: string, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/stop`, 'none', undefined, signal));
  }

export async function resumeDiscussionSession(ctx: GatewayClientContext, sessionId: string, request: ResumeDiscussionSessionRequest = {}, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/resume`, 'none', buildResumeDiscussionWireBody(request), signal));
  }

export async function forkDiscussionSession(ctx: GatewayClientContext, sessionId: string, request: ForkDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/fork`, 'none', buildForkDiscussionWireBody(request), signal));
  }

export async function planDiscussionHandoff(ctx: GatewayClientContext, sessionId: string, request: PlanDiscussionHandoffRequest = {}, signal?: AbortSignal): Promise<DiscussionPlanHandoffResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/plan-handoff`,
      'none',
      { additionalInstructions: request.additionalInstructions ?? null },
      signal,
    );
    return decodeDiscussionPlanHandoffResponse(raw);
  }

export async function createScheduleHandoff(ctx: GatewayClientContext, sessionId: string, request: ScheduleDiscussionHandoffRequest = {}, signal?: AbortSignal): Promise<DiscussionScheduleHandoffResponse> {
    const raw = await ctx.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/schedule-handoff`, 'none', { additionalInstructions: request.additionalInstructions ?? null }, signal);
    return decodeDiscussionScheduleHandoffResponse(raw);
  }

export async function streamDiscussionPlanHandoff(ctx: GatewayClientContext, sessionId: string, request: PlanDiscussionHandoffRequest = {}, onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void, signal?: AbortSignal): Promise<DiscussionPlanHandoffResponse> {
    const url = `${ctx.baseUrl}/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/plan-handoff/stream`;
    const response = await ctx.performFetch(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          additionalInstructions: request.additionalInstructions ?? null,
        }),
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    let finalResponse: DiscussionPlanHandoffResponse | null = null;
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeDiscussionPlanHandoffStreamFrame(rawFrame);
      if (decoded === null) {
        continue;
      }
      onFrame(decoded);
      if (decoded.kind === 'error') {
        throw new GatewayHttpError(
          503,
          decoded.data.code,
          decoded.data.message,
          decoded.data.retryable,
        );
      }
      if (decoded.kind === 'done') {
        finalResponse = decoded.data;
      }
    }
    if (signal?.aborted === true) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    if (finalResponse === null) {
      throw new GatewayHttpError(
        502,
        'STREAM_ENDED_WITHOUT_DONE',
        'Discussion plan handoff SSE stream closed without emitting a done frame',
      );
    }
    return finalResponse;
  }

export async function createDiscussionAdrDraft(ctx: GatewayClientContext, sessionId: string, request: CreateDiscussionAdrDraftRequest = {}, signal?: AbortSignal): Promise<DiscussionAdrDraftResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/adr-draft`,
      'none',
      { projectSlug: request.projectSlug ?? null },
      signal,
    );
    return decodeDiscussionAdrDraftResponse(raw);
  }

export async function commitDiscussionAdr(ctx: GatewayClientContext, sessionId: string, request: CommitDiscussionAdrRequest, signal?: AbortSignal): Promise<CommitDiscussionAdrResponse> {
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/adr-commit`,
      'none',
      {
        title: request.title,
        path: request.path,
        project: request.project ?? null,
        tags: request.tags,
        markdownBody: request.markdownBody,
        approvalToken: request.approvalToken,
        humanApproved: request.humanApproved,
      },
      signal,
    );
    return decodeCommitDiscussionAdrResponse(raw);
  }

export async function createDiscussionCompaction(ctx: GatewayClientContext, sessionId: string, request: CreateDiscussionCompactionRequest = {}, signal?: AbortSignal): Promise<DiscussionSessionResponse> {
    const trimmedFocus = request.focusNote?.trim() ?? '';
    const raw = await ctx.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/compactions`,
      'none',
      {
        focusNote: trimmedFocus.length > 0 ? trimmedFocus : null,
      },
      signal,
    );
    return decodeDiscussionSessionResponse(raw);
  }

export async function verifyDiscussionCitations(ctx: GatewayClientContext, request: VerifyDiscussionCitationsRequest, signal?: AbortSignal): Promise<VerifyDiscussionCitationsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/discussion/verify-citations',
      'none',
      {
        workspacePath: request.workspacePath,
        targets: request.targets,
      },
      signal,
    );
    return decodeVerifyDiscussionCitationsResponse(raw);
  }

export async function readDiscussionSourceSnippet(ctx: GatewayClientContext, request: ReadDiscussionSourceSnippetRequest, signal?: AbortSignal): Promise<DiscussionSourceSnippetResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/discussion/source-snippet',
      'none',
      {
        workspacePath: request.workspacePath,
        relativePath: request.relativePath,
        startLine: request.startLine ?? null,
        endLine: request.endLine ?? null,
      },
      signal,
    );
    return decodeDiscussionSourceSnippetResponse(raw);
  }

export async function streamDiscussion(ctx: GatewayClientContext, sessionId: string, onFrame: (frame: DiscussionStreamFrame) => void, signal?: AbortSignal): Promise<void> {
    const url = `${ctx.baseUrl}/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/stream`;
    const response = await ctx.performFetch(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
        },
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeDiscussionStreamFrame(rawFrame);
      if (decoded !== null) {
        onFrame(decoded);
      }
    }
  }
