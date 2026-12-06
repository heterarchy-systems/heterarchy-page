import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../../src/renderer/i18n';
import { DiscussionLiveSpeakerCard } from '../../src/renderer/components/center/DiscussionArenaLiveTraceCard';
import { DiscussionArenaTurnCard } from '../../src/renderer/components/center/DiscussionArenaTurnCard';
import { buildTurnEditorialMeta } from '../../src/renderer/components/center/discussionArenaPresentation';
import type {
  DiscussionActiveStep,
  DiscussionTurn,
} from '../../src/renderer/components/center/runDiscussion';
import { MarkdownContent } from '../../src/renderer/components/common/MarkdownContent';
import { sanitizeLiveStreamPreview } from '../../src/renderer/components/common/liveStreamPreview';
import { truncatePreservingInlineMath } from '../../src/renderer/components/common/markdownMathParser';

afterEach(() => {
  cleanup();
});

describe('Markdown KaTeX math & live stream artifact suppression contracts', () => {
  it('renders inline LaTeX attached directly to Korean postpositions and inside ordered lists', () => {
    const markdown = [
      '1. **수학적 증명 및 전체 표 확인:**',
      '   현행 가결 조건 $\\text{YES} > \\lfloor E/2 \\rfloor \\iff \\text{YES} \\ge \\lfloor E/2 \\rfloor + 1$ 아래에서, 교체 봉쇄에 필요한 최소 미응답(또는 비찬성) 수는',
      '   $B_{\\text{ops}}(E) = E - \\lfloor E/2 \\rfloor = \\lceil E/2 \\rceil$입니다. 여기에 Policy 참여 정족수 $P \\ge Q$를 추가하면 정족수 미달(`NoQuorum` + 30분',
      '   락아웃)을 유발하는 최소 미응답 수는 $B_Q(E) = E - Q + 1$이며, 봉쇄 최소 비용은 $\\min(B_Q(E), B_{\\text{ops}}(E))$가 됩니다.',
    ].join('\n');

    const { container } = render(<MarkdownContent text={markdown} size="reading" />);

    const inlineNodes = screen.getAllByTestId('markdown-inline-math');
    expect(inlineNodes).toHaveLength(5);
    const renderedVisibleMath = inlineNodes
      .map((node) => node.querySelector('.katex-html')?.textContent ?? '')
      .join(' ');
    expect(renderedVisibleMath).toContain('⌊');
    expect(renderedVisibleMath).toContain('⌈');
    expect(renderedVisibleMath).not.toContain('\\lfloor');

    const fullText = container.textContent;
    expect(fullText).toContain('입니다.');
    expect(fullText).toContain('를 추가하면');
    expect(fullText).toContain('이며, 봉쇄 최소 비용은');
    expect(fullText).toContain('가 됩니다.');
    expect(fullText).toContain('NoQuorum');
  });

  it('rejects currency ranges, escaped dollars, and code spans while still rendering adjacent valid math', () => {
    const markdown = [
      '월 운영비는 $50에서 $100으로 상승하며 단가는 $50~$100 수준입니다.',
      '예산 상한은 $100이고 변수$x_1$는 이스케이프 \\$200 및 환경변수 `$HOME`과 분리됩니다.',
    ].join('\n\n');

    const { container } = render(<MarkdownContent text={markdown} />);

    const inlineNodes = screen.getAllByTestId('markdown-inline-math');
    expect(inlineNodes).toHaveLength(1);
    expect(inlineNodes[0]?.querySelector('.katex')).not.toBeNull();

    const text = container.textContent;
    expect(text).toContain('$50에서 $100으로');
    expect(text).toContain('$50~$100');
    expect(text).toContain('예산 상한은 $100이고 변수');
    expect(text).toContain('$200');
    expect(screen.getByText('$HOME').tagName).toBe('CODE');
  });

  it('renders standalone, fenced, and list-indented display math without DOM nesting warnings or swallowing prose', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const markdown = [
        '$$',
        'B_{\\text{ops}}(E) = E - \\lfloor E/2 \\rfloor = \\lceil E/2 \\rceil',
        '$$',
        '',
        '\\[ P \\ge Q \\implies B_Q(E) = E - Q + 1 \\]',
        '',
        '```math',
        '\\sum_{i=1}^{n} w_i = 1',
        '```',
        '',
        '1. 리스트 내부 블록 수식:',
        '   $$',
        '   \\Delta = B_Q(E) - B_{\\text{ops}}(E)',
        '   $$',
        '',
        '인라인 복수 디스플레이 $$A$$와 $$B$$도 연결 조사(와)를 보존합니다.',
        '또한 \\(x + y = z\\) 형태도 지원합니다.',
      ].join('\n');

      const { container } = render(<MarkdownContent text={markdown} />);

      const displayNodes = screen.getAllByTestId('markdown-display-math');
      expect(displayNodes).toHaveLength(6);
      for (const node of displayNodes) {
        expect(node.querySelector('.katex-display')).not.toBeNull();
      }
      expect(screen.getAllByTestId('markdown-inline-math')).toHaveLength(1);
      expect(container.textContent).toContain('와');
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('preserves unescaped pipes and norm delimiters inside Markdown table math cells', () => {
    const markdown = [
      '| 항목 | 판정 식 |',
      '| :--- | :--- |',
      '| 절대 오차 | $|A - B| \\le \\epsilon$ |',
      '| 정규화 노름 | $\\|x\\|_2 = 1$ |',
    ].join('\n');

    render(<MarkdownContent text={markdown} />);

    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);

    const mathCells = within(table).getAllByTestId('markdown-inline-math');
    expect(mathCells).toHaveLength(2);
    const firstBodyRow = rows[1];
    const secondBodyRow = rows[2];
    if (firstBodyRow === undefined || secondBodyRow === undefined) {
      throw new Error('expected two Markdown table body rows');
    }
    expect(within(firstBodyRow).getAllByRole('cell')).toHaveLength(2);
    expect(within(secondBodyRow).getAllByRole('cell')).toHaveLength(2);
  });

  it('blocks untrusted href links and degrades gracefully while streaming incomplete math', () => {
    const xssAttempt = '$\\href{javascript:alert(1)}{click}$';
    const { container, rerender } = render(<MarkdownContent text={xssAttempt} showTailCaret />);

    expect(container.querySelector('a')).toBeNull();

    rerender(<MarkdownContent text={'$\\unknownCommandDoesNotExist{1}$'} showTailCaret />);
    expect(screen.getByTestId('markdown-inline-math-fallback')).toHaveTextContent(
      '\\unknownCommandDoesNotExist{1}',
    );

    rerender(<MarkdownContent text={'$$\nB_{\\text{ops}}(E) = \\frac{E'} showTailCaret />);
    expect(screen.getByTestId('markdown-display-math-fallback')).toBeInTheDocument();

    rerender(
      <MarkdownContent
        text={'$$\nB_{\\text{ops}}(E) = \\frac{E}{2}\n$$'}
        showTailCaret={false}
      />,
    );
    expect(screen.queryByTestId('markdown-display-math-fallback')).toBeNull();
    expect(screen.getByTestId('markdown-display-math').querySelector('.katex-display')).not.toBeNull();
  });

  it('preserves underscores and avoids mid-formula slicing in truncated DiscussionArenaTurnCard excerpts', () => {
    const prefix = '정족수 규칙과 과반 가결 조건의 상호작용을 검증하기 위해 각 좌석의 산술 가정을 대조합니다. '.repeat(
      6,
    );
    const formulaNearBoundary =
      '$B_{\\text{ops}}(E) = E - \\lfloor E/2 \\rfloor = \\lceil E/2 \\rceil$입니다.';
    const suffix = ' 추가적으로 타임아웃 락아웃 비용과 재상정 대기 시간을 함께 고려해야 합니다.'.repeat(4);
    const longBody = `${prefix}${formulaNearBoundary}${suffix}`;

    const turn: DiscussionTurn = {
      turnSeq: 3,
      roundIndex: 2,
      role: 'b',
      jobId: 'job-turn-3',
      model: 'gemini-3.1-pro-preview',
      text: longBody,
      proseText: longBody,
      createdAtMs: 1_796_559_500_000,
    };

    const meta = buildTurnEditorialMeta({
      turn,
      fallbackTurnSeq: 3,
      steps: [],
      t: i18n.t.bind(i18n),
    });

    expect(meta.isTruncated).toBe(true);
    expect(meta.excerptText).not.toContain('B_{ops}');
    expect(meta.excerptText).toContain(
      '$B_{\\text{ops}}(E) = E - \\lfloor E/2 \\rfloor = \\lceil E/2 \\rceil$',
    );

    render(
      <ul>
        <DiscussionArenaTurnCard
          turn={turn}
          meta={meta}
          isFocused={false}
          running={false}
          onOpenFullTurn={vi.fn()}
        />
      </ul>,
    );

    expect(screen.queryByTestId('markdown-inline-math-fallback')).toBeNull();
    expect(screen.getByTestId('markdown-inline-math').querySelector('.katex')).not.toBeNull();

    const oversizedFormula =
      '$B_{\\text{ops}}(E) = \\sum_{k=1}^{n} \\left(\\lfloor E_k / 2 \\rfloor + \\lceil Q_k / 2 \\rceil\\right)$';
    const cutBeforeDollar = truncatePreservingInlineMath(
      `임계 정족수 검증 결과 ${oversizedFormula} 후속 설명입니다.`,
      30,
    );
    expect(cutBeforeDollar).toBe('임계 정족수 검증 결과…');
    expect(cutBeforeDollar).not.toContain('$');
  });

  it('suppresses tail-cropped CSS/HTML/code dumps during live speaker streaming and shows a calm generating status', () => {
    const tailCroppedCss = [
      'padding: 9px 12px;',
      'font-weight: 600;',
      'font-size: 12.5px;',
      'cursor: pointer;',
      'color: var(--accent);',
      '}',
      '.sb-fold-body {',
      'padding: 10px 12px;',
      'background: var(--panel);',
      'border-top: 1px solid var(--border);',
      '}',
      '.sb-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
      '/* 푸터 */',
    ].join('\n');

    expect(sanitizeLiveStreamPreview(tailCroppedCss)).toEqual({
      proseText: null,
      isGeneratingArtifact: true,
    });

    const prosePlusFence = [
      '핵심 거버넌스 개입 패널 요약입니다.',
      '',
      '```html',
      '<!doctype html>',
      '<style>.sb-fold-body { padding: 10px; }</style>',
    ].join('\n');
    expect(sanitizeLiveStreamPreview(prosePlusFence)).toEqual({
      proseText: '핵심 거버넌스 개입 패널 요약입니다.',
      isGeneratingArtifact: true,
    });

    const step: DiscussionActiveStep = {
      stepIndex: 3,
      totalSteps: 12,
      round: 2,
      role: 'c',
      participantId: 'seat-c',
      participantDisplayName: '미니멀리스트 리팩터 가디언',
      shortLabel: '참가자 C',
      title: '참가자 C 중재자 스티어링 반영 및 교차 검증',
      modelId: 'claude-sonnet-4-6',
      modelDisplayName: 'Claude Sonnet 4.6',
      effect: 'high',
    };

    const { container } = render(
      <ul>
        <DiscussionLiveSpeakerCard
          step={step}
          trace={{
            activities: [],
            reasoningSummary: null,
            textPreview: tailCroppedCss,
            latestActionLabel: '최종 발언 정리 중',
          }}
          activeStepElapsedLabel="00:18"
          isParallel={false}
        />
      </ul>,
    );

    expect(screen.getByTestId('live-stream-generating-indicator')).toBeInTheDocument();
    expect(container.textContent).not.toContain('.sb-fold-body');
    expect(container.textContent).not.toContain('padding: 9px 12px');
  });
});
