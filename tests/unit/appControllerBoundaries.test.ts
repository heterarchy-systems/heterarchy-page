import { describe, expect, it, vi } from 'vitest';
import {
  parseLocationId,
  parseLocationRevision,
  parseScopeRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { findProjectRecord } from '../../src/renderer/app/projectSelection';
import { GatewayHttpError } from '../../src/renderer/api/gatewayClient';
import { isCliAvailabilityError, type WorkspaceRecord } from '../../src/renderer/app/appContracts';
import {
  draftTurnToThreadSummary,
  inheritedThreadAge,
} from '../../src/renderer/app/discussionSnapshotMappers';
import {
  buildProjectWorkspaceViews,
  buildRecentThreadSummaries,
  collectLocalDagRunIds,
  collectMatchedDiscussionSessionIds,
} from '../../src/renderer/app/sidebarProjection';
import { deleteDagRunAction } from '../../src/renderer/app/threadMetadataActions';
import {
  buildWorkspaceRecords,
  decodeForgeLocatorRelativeRoot,
  discussionBelongsToWorkspace,
} from '../../src/renderer/app/workspaceRecordMappers';
import type { DiscussionSessionSnapshot } from '../../src/renderer/components/center/DiscussionRoom';
import type { DraftThreadTurn } from '../../src/renderer/components/center/scheduledNavigation';
import type { ThreadSummary } from '../../src/renderer/components/types/uiModels';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';

function makeDiscussionSession(
  overrides: Partial<DiscussionSessionSnapshot> & { readonly sessionId: string },
): DiscussionSessionSnapshot {
  const defaultModel = getModelCatalogSnapshot().models[0];
  if (defaultModel === undefined) {
    throw new Error('Expected at least one model in catalog snapshot');
  }
  return {
    sessionId: overrides.sessionId,
    workspaceId: overrides.workspaceId ?? null,
    workspaceName: overrides.workspaceName ?? null,
    workspacePath: overrides.workspacePath ?? null,
    title: overrides.title ?? 'Session',
    goal: overrides.goal ?? 'Goal',
    presetId: overrides.presetId ?? 'triad',
    maxRounds: overrides.maxRounds ?? 3,
    contextPreset: 'standard',
    models: { a: defaultModel, moderator: defaultModel, b: defaultModel },
    effects: { a: 'high', moderator: 'high', b: 'high' },
    attachedSkillIds: [],
    steps: [],
    turns: [],
    activeStep: null,
    status: overrides.status ?? 'completed',
    result: null,
    unavailableMessage: null,
    roundCounter: 1,
    favorite: overrides.favorite ?? false,
    startedAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_010_000,
  };
}

describe('extracted app controller & mapper boundaries', () => {
  it('decodes hf1 base64url locators and fails closed to raw locator on invalid UTF-8', () => {
    const encoded = Buffer.from('/Users/dev/project-alpha', 'utf8').toString('base64url');
    expect(decodeForgeLocatorRelativeRoot(`hf1:loc:1:${encoded}`)).toBe('/Users/dev/project-alpha');
    // 0xff 0xfe is invalid UTF-8 and must fail closed without throwing
    const badUtf8 = Buffer.from([0xff, 0xfe]).toString('base64url');
    const raw = `hf1:loc:1:${badUtf8}`;
    expect(decodeForgeLocatorRelativeRoot(raw)).toBe(raw);
  });

  it('keeps the selected project identity when two projects share a registered workspace', () => {
    const projectId = parseWorkspaceId('33333333-3333-4333-8333-333333333333');
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const locId = parseLocationId('22222222-2222-4222-8222-222222222222');
    const encoded = Buffer.from('project-alpha', 'utf8').toString('base64url');
    const locator = `hf1:${locId}:1:${encoded}`;
    const merged = buildWorkspaceRecords(
      [
        {
          location_id: locId,
          revision: parseLocationRevision(1),
          state: 'enabled',
          display_name: 'Primary',
        },
      ],
      new Map(),
      [
        {
          workspaceId: wsId,
          locationId: locId,
          locationRevision: parseLocationRevision(1),
          workspaceRevision: parseWorkspaceRevision(2),
          locator,
          active: true,
          revision: parseScopeRevision(3),
          generation: 1,
          updatedAtMs: 1_700_000_000_000,
          replayed: false,
        },
      ],
      [
        {
          workspaceId: wsId,
          projectId,
          displayName: 'project-alpha',
          locator: '/Users/dev/project-alpha',
          hostPath: '/Users/dev/project-alpha',
          scope: null,
          registeredScope: null,
          isLocalDraft: true,
        },
      ],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]?.isLocalDraft).toBe(false);
    expect(merged[0]?.hostPath).toBe('/Users/dev/project-alpha');
    expect(merged[0]?.registeredScope?.active).toBe(true);
    expect(merged[0]?.projectId).toBe(projectId);
    const sibling = { workspaceId: wsId, projectId: wsId, displayName: 'sibling', hostPath: '/Users/dev/sibling', createdAtMs: 1, updatedAtMs: 1 };
    expect(findProjectRecord(merged, sibling)).toMatchObject({ projectId: wsId, hostPath: sibling.hostPath, isLocalDraft: false });
    expect(findProjectRecord(merged, { ...sibling, workspaceId: projectId })).toBeNull();
  });

  it('matches unscoped discussions by normalized hostPath when workspaceId is null or unlisted', () => {
    const ws: WorkspaceRecord = {
      workspaceId: parseWorkspaceId('33333333-3333-4333-8333-333333333333'),
      displayName: 'alpha',
      locator: '/Users/dev/alpha',
      hostPath: '/Users/dev/alpha/',
      scope: null,
      registeredScope: null,
      isLocalDraft: true,
    };
    const listed = new Set<string>([ws.workspaceId]);

    const matchedByPath = makeDiscussionSession({
      sessionId: 'disc-path',
      workspaceId: null,
      workspacePath: '/Users/dev/alpha',
    });
    const ownedByOtherListedWs = makeDiscussionSession({
      sessionId: 'disc-other',
      workspaceId: 'ws-2',
      workspacePath: '/Users/dev/alpha',
    });

    expect(discussionBelongsToWorkspace(matchedByPath, ws, listed)).toBe(true);
    expect(
      discussionBelongsToWorkspace(ownedByOtherListedWs, ws, new Set([ws.workspaceId, 'ws-2'])),
    ).toBe(false);
  });

  it('deduplicates local draft execution threads against backend workspace threads and routes unscoped discussion children to recentThreads', () => {
    const wsId = parseWorkspaceId('44444444-4444-4444-8444-444444444444');
    const workspaces: readonly WorkspaceRecord[] = [
      {
        workspaceId: wsId,
        displayName: 'Proj',
        locator: '/Users/dev/proj',
        hostPath: '/Users/dev/proj',
        scope: null,
        registeredScope: null,
        isLocalDraft: false,
      },
    ];
    const unscopedDiscussion = makeDiscussionSession({
      sessionId: 'disc-unscoped',
      workspaceId: null,
      title: 'Global Planning',
    });
    const draftThreads: readonly DraftThreadTurn[] = [
      {
        threadId: 'local-exec-1',
        workspaceId: wsId,
        title: 'Live Run',
        promptText: 'Run DAG',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        executionMode: 'dag',
        dagRunId: 'run-1',
        awaitingReply: true,
        messages: [],
      },
    ];
    const backendThreads: readonly ThreadSummary[] = [
      {
        id: 'exec-run-1',
        workspaceId: wsId,
        dagRunId: 'run-1',
        kind: 'execution',
        executionMode: 'dag',
        title: 'Live Run',
        relativeAge: '1m',
        unread: false,
      },
      {
        id: 'exec-run-unscoped-child',
        workspaceId: wsId,
        dagRunId: 'run-2',
        kind: 'execution',
        executionMode: 'dag',
        parentThreadId: 'disc-unscoped',
        title: 'Child Execution',
        relativeAge: '2m',
        unread: false,
      },
    ];
    const threadsByWorkspace = new Map<string, readonly ThreadSummary[]>([[wsId, backendThreads]]);
    const listedWorkspaceIdSet = new Set<string>([wsId]);
    const matchedIds = collectMatchedDiscussionSessionIds(
      workspaces,
      [unscopedDiscussion],
      listedWorkspaceIdSet,
    );
    const localRunIds = collectLocalDagRunIds(draftThreads);

    const projectViews = buildProjectWorkspaceViews({
      workspaces,
      threadsByWorkspace,
      discussionSessions: [unscopedDiscussion],
      draftThreads,
      listedWorkspaceIdSet,
      allLocalDagRunIds: localRunIds,
      matchedDiscussionSessionIds: matchedIds,
      activeThreadId: 'exec-run-1',
    });

    // Duplicate backend thread for run-1 is suppressed, active backend ID is preserved on the draft,
    // and child of unscoped discussion is excluded from project folder.
    expect(projectViews[0]?.threads.map((t) => t.id)).toEqual(['exec-run-1']);

    const recent = buildRecentThreadSummaries({
      unscopedDiscussionSummaries: [
        {
          id: 'disc-unscoped',
          workspaceId: '',
          dagRunId: null,
          kind: 'discussion',
          title: 'Global Planning',
          relativeAge: 'now',
          unread: false,
        },
      ],
      unscopedDraftSummaries: [],
      threadsByWorkspace,
      allLocalDagRunIds: localRunIds,
      discussionSessions: [unscopedDiscussion],
      draftThreads,
      listedProjectIds: new Set([wsId]),
      matchedDiscussionSessionIds: matchedIds,
    });
    expect(recent.map((t) => t.id)).toEqual(['disc-unscoped', 'exec-run-unscoped-child']);
  });

  it('derives honest draft thread age without fabricating timestamps and merges favorite state', () => {
    const emptyDraft: DraftThreadTurn = {
      threadId: 'draft-empty',
      workspaceId: null,
      title: 'Empty',
      promptText: 'hi',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      messages: [],
    };
    expect(inheritedThreadAge(emptyDraft, undefined)).toEqual({ relativeAge: '' });

    const timedDraft: DraftThreadTurn = {
      threadId: 'draft-timed',
      workspaceId: 'ws-1',
      title: 'Timed',
      promptText: 'hi',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'a',
          modelLabel: 'm',
          effectLabel: 'high',
          fastMode: false,
          attachedSkillIds: [],
          createdAtMs: 1_700_000_001_000,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'b',
          modelLabel: 'm',
          effectLabel: 'high',
          fastMode: false,
          attachedSkillIds: [],
          createdAtMs: 1_700_000_009_000,
        },
      ],
    };
    const summary = draftTurnToThreadSummary(timedDraft, 'ws-1', {
      id: 'ws-thread',
      workspaceId: 'ws-1',
      dagRunId: null,
      kind: 'chat',
      title: 'Old',
      relativeAge: '3m',
      updatedAtMs: 1_700_000_005_000,
      unread: true,
      favorite: true,
    });
    expect(summary.favorite).toBe(true);
    expect(summary.updatedAtMs).toBe(1_700_000_005_000);
    expect(inheritedThreadAge(timedDraft, undefined).updatedAtMs).toBe(1_700_000_009_000);
  });

  it('classifies CLI availability failures distinctly from generic gateway HTTP errors', () => {
    const cliErr = new GatewayHttpError(503, 'CLI_UNAVAILABLE', 'codex missing', false);
    const genericErr = new GatewayHttpError(500, 'INTERNAL_ERROR', 'boom', false);
    expect(isCliAvailabilityError(cliErr, cliErr.message)).toBe(true);
    expect(isCliAvailabilityError(genericErr, genericErr.message)).toBe(false);
    expect(isCliAvailabilityError(new Error('failed'), 'CLI 실행 경로와 로그인 상태를 확인')).toBe(
      true,
    );
  });
});

describe('DAG run deletion target', () => {
  it('deletes only ids that name a projected run', () => {
    const handleDeleteOrchestrationDagRun = vi.fn();
    const remove = (targetDagId: string): void => {
      deleteDagRunAction({
        targetDagId,
        handleDeleteOrchestrationDagRun,
        setSelectedNodeId: vi.fn(),
        setSelectedSnapshotId: vi.fn(),
        setActiveDagRunId: vi.fn(),
      });
    };
    const runId = '55555555-5555-4555-8555-555555555555';
    remove(runId);
    remove(`dag-${runId}`);
    expect(handleDeleteOrchestrationDagRun).not.toHaveBeenCalled();
    remove(`dag-run-${runId}`);
    expect(handleDeleteOrchestrationDagRun).toHaveBeenCalledExactlyOnceWith(runId);
  });
});
