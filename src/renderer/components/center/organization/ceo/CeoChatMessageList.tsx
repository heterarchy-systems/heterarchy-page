import type { ReactElement } from 'react';
import type { ChatLiveStatusView } from '../../../../api/types/consoleChat';
import type { McpLiveCallEntry, MountedMcpReceiptItem } from '../../../../api/types/mcpReceipt';
import { TW_FOCUS_RING } from '../../../../styles/twTokens';
import { MarkdownContent } from '../../../common/MarkdownContent';
import { McpConnectionProofStrip } from '../../../common/McpConnectionProofStrip';
import { sanitizeLiveStreamPreview } from '../../../common/liveStreamPreview';
import { AutoSparkIcon, DiscussionIcon } from '../../../icons/MonolineIcons';
import {
  QUICK_BRIEFING_PROMPTS,
  type CeoChatMessageItem,
} from './ceoRoomClient';

function formatMessageTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  return new Date(timestampMs).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CeoChatBubbleRow({
  message,
  ceoDisplayName,
}: {
  readonly message: CeoChatMessageItem;
  readonly ceoDisplayName: string;
}): ReactElement {
  const timeText = formatMessageTime(message.created_at_ms);

  if (message.role === 'user') {
    return (
      <div
        data-testid={`ceo-chat-user-${message.message_id}`}
        className="ml-auto max-w-[85%] rounded-2xl bg-[var(--secondary)] px-4 py-3 text-sm leading-relaxed text-[var(--foreground)] select-text space-y-1.5"
      >
        <MarkdownContent text={message.content} size="compact" />
        <div className="flex items-center justify-end gap-2 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          <span>{message.author_label.trim() || '오너'}</span>
          <span>·</span>
          <time>{timeText}</time>
        </div>
      </div>
    );
  }

  const receipt = message.model_receipt?.trim() ?? '';
  return (
    <div
      data-testid={`ceo-chat-assistant-${message.message_id}`}
      className="mr-auto max-w-[94%] rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3 space-y-2 select-text"
    >
      <div className="text-xs font-semibold text-[var(--foreground)]">
        {message.author_label.trim() || ceoDisplayName}
      </div>
      <MarkdownContent text={message.content} size="compact" />
      {message.mcp_receipt !== null ? (
        <McpConnectionProofStrip receipt={message.mcp_receipt} compact />
      ) : null}
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
        {receipt.length > 0 ? (
          <>
            <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)]">
              {receipt}
            </span>
            <span>·</span>
          </>
        ) : null}
        <time>{timeText}</time>
      </div>
    </div>
  );
}

export function CeoStreamingRow({
  ceoDisplayName,
  liveStatus,
  mountedMcpServers,
  liveMcpCalls,
}: {
  readonly ceoDisplayName: string;
  readonly liveStatus: ChatLiveStatusView | null;
  readonly mountedMcpServers: readonly MountedMcpReceiptItem[];
  readonly liveMcpCalls: readonly McpLiveCallEntry[];
}): ReactElement {
  const livePreview = sanitizeLiveStreamPreview(liveStatus?.textPreview);
  const actionLabel = liveStatus?.actionLabel.trim() ?? '';
  const detail = liveStatus?.detail?.trim() ?? '';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="ceo-chat-thinking"
      className="mr-auto max-w-[94%] rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3 space-y-2.5 select-text"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
        <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:150ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:300ms]" />
        </span>
        <span className="font-semibold text-[var(--foreground)]">{ceoDisplayName}</span>
        {actionLabel.length > 0 ? (
          <span data-testid="ceo-chat-live-status" className="font-mono text-[11px] text-[var(--foreground)]/80">
            · {actionLabel}
            {detail.length > 0 ? ` (${detail})` : ''}
          </span>
        ) : (
          <span>조직 원장과 MCP 도구를 검토해 답변 작성 중…</span>
        )}
      </div>

      {mountedMcpServers.length > 0 || liveMcpCalls.length > 0 ? (
        <McpConnectionProofStrip
          mountedServers={mountedMcpServers}
          liveCalls={liveMcpCalls}
          compact
        />
      ) : null}

      {livePreview.proseText !== null ? (
        <div data-testid="ceo-chat-live-stream" className="w-full">
          <MarkdownContent
            text={livePreview.proseText}
            size="compact"
            showTailCaret={!livePreview.isGeneratingArtifact}
          />
        </div>
      ) : null}
    </div>
  );
}

export function CeoChatEmptyState({
  ceoDisplayName,
  loading,
  readOnly,
  sending,
  onPickPrompt,
}: {
  readonly ceoDisplayName: string;
  readonly loading: boolean;
  readonly readOnly: boolean;
  readonly sending: boolean;
  readonly onPickPrompt: (prompt: string) => void;
}): ReactElement {
  return (
    <div className="my-auto mx-auto max-w-lg py-8 px-4 text-center space-y-4">
      <div className="w-10 h-10 mx-auto rounded-2xl bg-[var(--secondary)] flex items-center justify-center text-[var(--foreground)]">
        <DiscussionIcon className="w-4 h-4" />
      </div>
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-[var(--foreground)]">
          {loading ? 'CEO 1:1 집무실을 여는 중입니다…' : `${ceoDisplayName}와의 1:1 대화`}
        </h4>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
          {loading
            ? '대화 이력과 오케스트레이터 상태를 불러오고 있습니다.'
            : '조직 원장, 팀 보고서, 실행 스케줄과 연결된 MCP 도구를 근거로 CEO에게 직접 질문하고 지시할 수 있습니다.'}
        </p>
      </div>
      {!loading ? (
        <div className="grid grid-cols-1 gap-2 text-left">
          {QUICK_BRIEFING_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={readOnly || sending}
              onClick={() => {
                onPickPrompt(prompt);
              }}
              className={`flex items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] px-3.5 py-2.5 text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <AutoSparkIcon className="w-3.5 h-3.5 shrink-0 text-[var(--link)]" />
              <span className="truncate">{prompt}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
