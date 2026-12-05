import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import { decodeDiscussionSessionResponse } from '../../src/renderer/api/decoders';
import { MarkdownContent } from '../../src/renderer/components/common/MarkdownContent';
import {
  CHAT_UI_MOCKUP_DIRECTIVE_HEADER,
  buildSandboxedMockupSrcDoc,
  extractUiMockupsFromMarkdown,
  isMockupCodeBlock,
  sanitizeMockupHtml,
  stripMockupFencesForExcerpt,
} from '../../src/renderer/components/common/uiMockupUtils';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import { DiscussionArenaView } from '../../src/renderer/components/center/DiscussionArenaView';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import type { DiscussionTurn } from '../../src/renderer/components/center/runDiscussion';

afterEach(() => {
  cleanup();
});

const SAMPLE_MOCKUP_A = `<!doctype html>
<html lang="ko">
<head>
  <title>안 A — 컴팩트 카드형</title>
  <style>
    .panel { padding: 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; }
  </style>
</head>
<body>
  <main class="panel">
    <h1>안 A — 컴팩트 카드형</h1>
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#0f172a" /></svg>
  </main>
</body>
</html>`;

const SAMPLE_MOCKUP_B = `<style>.split{display:grid;grid-template-columns:1fr 1fr;gap:12px}</style>
<section class="split"><h1>안 B — 2단 비교형</h1><div class="card">Detail</div></section>`;

const SAMPLE_MOCKUP_MOD = `<style>.final{padding:20px;background:#f8fafc}</style>
<main class="final"><h1>중재자 최종 통합 시안</h1></main>`;

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 토론',
        description: '기본 3자 토론',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: 3,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론 작성',
    },
    initialSteps: [],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

function makeRawSessionWire(overrides?: Record<string, unknown>): Record<string, unknown> {
  return {
    sessionId: 'disc-round34-1',
    requestId: 'req-round34-1',
    title: 'UI 시안 테스트',
    goal: '대시보드 레이아웃을 비교해 주세요',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: {
      moderator: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'xhigh' },
      a: { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'agy', modelId: 'gemini-4-carbon', effect: 'high' },
      b: { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'claude', modelId: 'claude-sonnet-5-5', effect: 'high' },
    },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 1,
    maxRounds: 3,
    steps: [],
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    parentSessionId: null,
    forkedFromTurnSeq: null,
    branchLabel: null,
    quotaExhaustedRole: null,
    adrReceipt: null,
    startedAtMs: 1_700_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_001_000,
    ...overrides,
  };
}

describe('Round 34 Part 1 — UI Mockup sanitizer, sandbox preview, toggles, and Arena compare', () => {
  it('strictly strips active scripts, event handlers, dangerous URIs, embeds, and external assets while preserving inline CSS and SVG', () => {
    const malicious = `
      <style>
        @import url("https://evil.example/a.css");
        .hero { background: url("https://evil.example/bg.png"); color: #0f172a; padding: 12px; }
        .bad { width: expression(alert(1)); }
      </style>
      <meta http-equiv="refresh" content="0;url=https://evil.example" />
      <base href="https://evil.example/" />
      <script>alert("xss")</script>
      <iframe src="https://evil.example/embed"></iframe>
      <object data="https://evil.example/obj"></object>
      <embed src="https://evil.example/emb" />
      <div class="hero" onclick="alert(1)" onmouseover="steal()" style="background-image:url(https://evil.example/x.png);display:flex">
        <h1>안전한 대시보드</h1>
        <a href="javascript:alert(2)">bad link</a>
        <a href="https://evil.example/out">ext link</a>
        <img src="https://evil.example/pixel.png" onerror="alert(3)" />
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#2563eb" /></svg>
      </div>
    `;

    const cleaned = sanitizeMockupHtml(malicious);
    expect(cleaned).not.toMatch(/<script/i);
    expect(cleaned).not.toMatch(/<iframe/i);
    expect(cleaned).not.toMatch(/<object/i);
    expect(cleaned).not.toMatch(/<embed/i);
    expect(cleaned).not.toMatch(/<base/i);
    expect(cleaned).not.toMatch(/http-equiv/i);
    expect(cleaned).not.toMatch(/\bonclick\s*=/i);
    expect(cleaned).not.toMatch(/\bonmouseover\s*=/i);
    expect(cleaned).not.toMatch(/\bonerror\s*=/i);
    expect(cleaned).not.toMatch(/javascript:/i);
    expect(cleaned).not.toMatch(/https:\/\/evil\.example/i);
    expect(cleaned).not.toMatch(/@import/i);
    expect(cleaned).not.toMatch(/expression\s*\(/i);

    expect(cleaned).toContain('안전한 대시보드');
    expect(cleaned).toContain('color: #0f172a');
    expect(cleaned).toContain('xmlns="http://www.w3.org/2000/svg"');

    const srcDoc = buildSandboxedMockupSrcDoc(malicious, 'html-mockup');
    expect(srcDoc.startsWith('<!doctype html>')).toBe(true);
    expect(srcDoc).toContain(
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; base-uri \'none\'; form-action \'none\';" />',
    );
    expect(srcDoc).toContain('box-sizing: border-box');
    expect(srcDoc).toContain('안전한 대시보드');
    expect(srcDoc).not.toMatch(/<script/i);
  });

  it('defeats slash-separated attributes, HTML-entity URLs, CSS hex escapes, deep nested tags, and SVG data URIs', () => {
    const bypassPayload = `
      <style>
        @\\69mport "https://evil.example/escaped.css";
        .a { background: \\75rl("https://evil.example/bg.png"); }
        .b { background: url("\\68ttps://evil.example/hex.png"); }
        .ok { fill: url(#grad-1); }
      </style>
      <img/src="https://evil.example/slash.png"/onerror="alert(2)">
      <svg/onload="alert(3)" xmlns="http://www.w3.org/2000/svg"><foreignObject><script>alert(4)</script></foreignObject><circle r="4" /></svg>
      <a href="&#106;avascript:alert(5)">entity-js</a>
      <img src="&#104;ttps://evil.example/entity.png" />
      <img src="data:image/svg+xml;base64,PHN2Zy8+" />
      <img src="data:image/png;base64,iVBORw0KGgo=" />
      <a href="#section-1">anchor</a>
      <scr<scr<scr<scr<scr<script>alert(1)</script>
    `;

    const cleaned = sanitizeMockupHtml(bypassPayload);
    expect(cleaned).not.toMatch(/evil\.example/i);
    expect(cleaned).not.toMatch(/javascript:/i);
    expect(cleaned).not.toMatch(/\bon(?:error|load)\s*=/i);
    expect(cleaned).not.toMatch(/<script/i);
    expect(cleaned).not.toMatch(/<foreignobject/i);
    expect(cleaned).not.toMatch(/@import/i);
    expect(cleaned).not.toMatch(/image\/svg\+xml/i);
    expect(cleaned).toContain('url("#grad-1")');
    expect(cleaned).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(cleaned).toContain('href="#section-1"');
  });

  it('detects explicit mockup fences, standalone SVG, and styled UI HTML while ignoring plain code blocks', () => {
    expect(isMockupCodeBlock('html-mockup', '<div>hi</div>')).toBe(true);
    expect(isMockupCodeBlock('ui-mockup', '<section>card</section>')).toBe(true);
    expect(isMockupCodeBlock('svg', '<svg viewBox="0 0 10 10"><circle r="4" /></svg>')).toBe(true);
    expect(isMockupCodeBlock('html', '<style>.a{color:red}</style><div class="a">Hi</div>')).toBe(true);
    expect(isMockupCodeBlock('html', '<span>just a fragment without style or doctype</span>')).toBe(false);
    expect(isMockupCodeBlock('ts', 'export const x = 1;')).toBe(false);
  });

  it('shows a calm streaming placeholder while streaming a mockup block and switches to a strict sandboxed iframe with preview/code/viewport/fullscreen controls once complete', async () => {
    const user = userEvent.setup();
    const md = `아래 UI 시안을 검토해 주세요.\n\n\`\`\`html-mockup\n${SAMPLE_MOCKUP_A}\n\`\`\``;

    const { rerender } = render(<MarkdownContent text={md} showTailCaret />);
    expect(screen.getByTestId('ui-mockup-streaming-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('ui-mockup-sandbox-iframe')).toBeNull();

    rerender(<MarkdownContent text={md} showTailCaret={false} />);
    expect(screen.queryByTestId('ui-mockup-streaming-placeholder')).toBeNull();

    const iframe = screen.getByTestId('ui-mockup-sandbox-iframe');
    expect(iframe.getAttribute('sandbox')).toBe('');
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('srcdoc')).toContain('안 A — 컴팩트 카드형');

    // Viewport toggle (Desktop <-> Compact)
    await user.click(screen.getByTestId('ui-mockup-viewport-compact'));
    expect(screen.getByTestId('ui-mockup-preview-stage').getAttribute('data-viewport')).toBe('compact');

    // Code view tab <-> Preview tab
    await user.click(screen.getByTestId('ui-mockup-tab-code'));
    expect(screen.getByTestId('ui-mockup-code-view')).toHaveTextContent('안 A — 컴팩트 카드형');
    await user.click(screen.getByTestId('ui-mockup-tab-preview'));
    expect(screen.getByTestId('ui-mockup-sandbox-iframe')).toBeInTheDocument();

    // Fullscreen modal + Escape close
    await user.click(screen.getByTestId('ui-mockup-fullscreen-button'));
    expect(screen.getByTestId('ui-mockup-fullscreen-modal')).toBeInTheDocument();
    const fsIframe = screen.getByTestId('ui-mockup-fullscreen-iframe');
    expect(fsIframe.getAttribute('sandbox')).toBe('');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('ui-mockup-fullscreen-modal')).toBeNull();
  });

  it('decodes enableUiMockups defaulting to false when omitted and true when present', () => {
    const legacy = decodeDiscussionSessionResponse(makeRawSessionWire(), 'session');
    expect(legacy.enableUiMockups).toBe(false);

    const enabled = decodeDiscussionSessionResponse(
      makeRawSessionWire({ enableUiMockups: true }),
      'session',
    );
    expect(enabled.enableUiMockups).toBe(true);
  });

  it('synchronizes Discussion setup toggle & composer pill toggle and forwards enableUiMockups in createDiscussion', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];
    const createdResponse: DiscussionSessionResponse = decodeDiscussionSessionResponse(
      makeRawSessionWire({ enableUiMockups: true }),
      'session',
    );
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      listPersonas: vi.fn(() => Promise.resolve({ personas: [] })),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        capturedRequests.push(req);
        return Promise.resolve(createdResponse);
      }),
      getSession: vi.fn(() => Promise.resolve(createdResponse)),
      streamSession: vi.fn(() => Promise.resolve()),
      submitIntervention: vi.fn(() => Promise.resolve(createdResponse)),
      stopSession: vi.fn(() => Promise.resolve(createdResponse)),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceName="heterarchy-page"
        activeWorkspacePath="/repo/heterarchy-page"
        discussionClient={client}
      />,
    );

    const topToggle = await screen.findByTestId('discussion-ui-mockup-toggle');
    const composerToggle = screen.getByTestId('discussion-composer-ui-mockup-toggle');

    expect(topToggle).toHaveAttribute('aria-pressed', 'false');
    expect(composerToggle).toHaveAttribute('aria-pressed', 'false');

    // Toggle from top bar -> composer pill synchronizes
    await user.click(topToggle);
    expect(topToggle).toHaveAttribute('aria-pressed', 'true');
    expect(composerToggle).toHaveAttribute('aria-pressed', 'true');

    // Toggle OFF then ON from composer pill -> top bar synchronizes
    await user.click(composerToggle);
    expect(topToggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(composerToggle);
    expect(topToggle).toHaveAttribute('aria-pressed', 'true');

    const goalInput = screen.getByLabelText(/공통 목표|Shared goal/i);
    await user.type(goalInput, '신규 설정 화면 UI 시안을 제안해 주세요');
    await user.click(screen.getByRole('button', { name: /토론 시작|Start discussion/i }));

    await waitFor(() => {
      expect(capturedRequests.length).toBe(1);
    });
    expect(capturedRequests[0]?.enableUiMockups).toBe(true);
  });

  it('appends the chat UI mockup directive when FloatingComposer chat UI 시안 pill is ON', async () => {
    const user = userEvent.setup();
    const submitted: string[] = [];

    render(
      <FloatingComposer
        draftText="결제 요약 카드 UI 만들어줘"
        activeWorkspaceName="heterarchy-page"
        branchName="main"
        worktreeIsolated={false}
        approvalMode="approve_for_me"
        executionMode="chat"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={vi.fn()}
        onToggleWorktree={vi.fn()}
        onCycleApprovalMode={vi.fn()}
        onSelectProfile={vi.fn()}
        onAttachSkill={vi.fn()}
        onRemoveSkill={vi.fn()}
        onRunSlashAction={vi.fn()}
        onSubmitPrompt={(text) => {
          submitted.push(text ?? '');
          return Promise.resolve();
        }}
      />,
    );

    const toggle = screen.getByTestId('composer-ui-mockup-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /보내기|Send prompt/i }));
    await waitFor(() => {
      expect(submitted.length).toBe(1);
    });
    expect(submitted[0]).toContain('결제 요약 카드 UI 만들어줘');
    expect(submitted[0]).toContain(CHAT_UI_MOCKUP_DIRECTIVE_HEADER);
    expect(submitted[0]).toContain('html-mockup');
  });

  it('strips raw HTML from truncated Arena turn excerpts, renders inline preview cards, and opens the 2-column compare modal across all turns including Moderator synthesis', async () => {
    const user = userEvent.setup();
    const longProse =
      '사용자 온보딩 흐름에서 핵심 지표와 빠른 액션을 첫 화면에 배치하는 것이 전환율에 결정적입니다. '.repeat(
        10,
      );
    const turnAText = `${longProse}\n\n\`\`\`html-mockup\n${SAMPLE_MOCKUP_A}\n\`\`\``;
    const turnBText = `2단 레이아웃으로 비교 가독성을 높입니다.\n\n\`\`\`html-mockup\n${SAMPLE_MOCKUP_B}\n\`\`\``;
    const modConclusionText = `두 안의 장점을 결합한 최종안입니다.\n\n\`\`\`html-mockup\n${SAMPLE_MOCKUP_MOD}\n\`\`\``;

    expect(stripMockupFencesForExcerpt(turnAText)).not.toContain('<!doctype html>');
    expect(extractUiMockupsFromMarkdown(turnAText).length).toBe(1);

    const models = getModelCatalogSnapshot().models;
    const modelA = models[0];
    const modelB = models[1] ?? modelA;
    const modelM = models[2] ?? modelA;
    if (modelA === undefined || modelB === undefined || modelM === undefined) {
      throw new Error('Benchmark catalog unexpectedly empty');
    }

    const turns: readonly DiscussionTurn[] = [
      {
        turnSeq: 1,
        role: 'a',
        participantId: 'a',
        model: modelA.id,
        text: turnAText,
        jobId: 'job-a-1',
        createdAtMs: 1_700_000_001_000,
      },
      {
        turnSeq: 2,
        role: 'b',
        participantId: 'b',
        model: modelB.id,
        text: turnBText,
        jobId: 'job-b-2',
        createdAtMs: 1_700_000_002_000,
      },
      {
        turnSeq: 3,
        role: 'moderator',
        participantId: 'moderator',
        model: modelM.id,
        text: modConclusionText,
        jobId: 'job-m-3',
        createdAtMs: 1_700_000_003_000,
      },
    ];

    render(
      <DiscussionArenaView
        sessionId="disc-compare-1"
        sessionTitle="대시보드 UI 시안 토론"
        sessionStatus="completed"
        goal="대시보드 UI 시안을 비교해 주세요"
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        models={{ a: modelA, b: modelB, moderator: modelM }}
        effects={{ a: modelA.defaultEffect, b: modelB.defaultEffect, moderator: modelM.defaultEffect }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={turns}
        conclusion={turns[2]}
        result={null}
        unavailableMessage={null}
        requestId="req-compare-1"
        totalElapsedLabel="00:42"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun
        onBackToSetup={vi.fn()}
        onStopDiscussion={vi.fn()}
        onRestartDiscussion={vi.fn()}
        onSubmitIntervention={vi.fn()}
      />,
    );

    // Truncated Turn A renders inline mockup card without dumping raw <!doctype html> in excerpt prose
    const inlineMockupsContainer = screen.getByTestId('discussion-turn-inline-mockups');
    expect(within(inlineMockupsContainer).getByTestId('ui-mockup-sandbox-iframe')).toBeInTheDocument();

    // Header compare button counts ALL 3 mockups (A, B, and Moderator conclusion)
    const compareBtn = screen.getByTestId('discussion-compare-mockups-button');
    expect(compareBtn).toHaveTextContent('3');

    await user.click(compareBtn);
    const modal = screen.getByTestId('discussion-mockup-compare-modal');
    expect(modal).toBeInTheDocument();

    const leftSelect = screen.getByTestId('mockup-compare-left-select');
    const rightSelect = screen.getByTestId('mockup-compare-right-select');
    expect(within(leftSelect).getAllByRole('option').length).toBe(3);
    expect(within(rightSelect).getAllByRole('option').length).toBe(3);

    const leftIframe = screen.getByTestId('mockup-compare-left-iframe');
    const rightIframe = screen.getByTestId('mockup-compare-right-iframe');
    expect(leftIframe.getAttribute('sandbox')).toBe('');
    expect(rightIframe.getAttribute('sandbox')).toBe('');
    expect(leftIframe.getAttribute('srcdoc')).toContain('안 A — 컴팩트 카드형');
    expect(rightIframe.getAttribute('srcdoc')).toContain('안 B — 2단 비교형');

    // Escape closes the compare modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('discussion-mockup-compare-modal')).toBeNull();
  });
});
