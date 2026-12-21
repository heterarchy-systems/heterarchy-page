import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import type { NativeOrganizationLedger } from '../../../../api/nativeOrganizationTypes';
import { TW_CARD, TW_FOCUS_RING } from '../../../../styles/twTokens';
import { MarkdownContent } from '../../../common/MarkdownContent';
import {
  AlertIcon,
  ArrowUpIcon,
  AutoSparkIcon,
  CloseIcon,
  DiscussionIcon,
  HorizontalExpandIcon,
  TrashIcon,
} from '../../../icons/MonolineIcons';
import type { AgentProfileView } from '../../../types/uiModels';
import { normalizePersonaSkillId } from '../../personaSkillOptions';
import { OrganizationModelPill } from '../OrganizationModelPill';
import { formatFriendlyModelStem, resolveProfileModelBadge } from '../organizationModelBadges';
import type { AgentEngineKind, ResolvedAgentModelBadge } from '../organizationViewContracts';
import type { CeoChatMessageItem, CeoOrchestratorSummary } from './ceoRoomClient';

export interface CeoChatPanelProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly orchestratorSummary: CeoOrchestratorSummary | null;
  readonly messages: readonly CeoChatMessageItem[];
  readonly pendingUserMessage: CeoChatMessageItem | null;
  readonly loading: boolean;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly actionError: string | null;
  readonly readOnly: boolean;
  readonly draft: string;
  readonly composerFocusNonce: number;
  readonly focused: boolean;
  readonly onChangeDraft: (nextValue: string) => void;
  readonly onToggleFocus: () => void;
  readonly onSendMessage: (content: string) => Promise<boolean>;
  readonly onClearMessages: () => Promise<boolean>;
  readonly onDismissActionError: () => void;
}

const MAX_COMPOSER_HEIGHT_PX = 180;

const QUICK_BRIEFING_PROMPTS: readonly string[] = [
  '현재 각 팀 진행 상황과 핵심 이슈 보고해 줘',
  '최근 알렉산드리아 매매·복기 일지와 손익 요약해 줘',
  '현재 활성 스케줄과 리스크 통제 상태 점검해 줘',
];

function formatMessageTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '--:--';
  return new Date(timestampMs).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeEngineKind(raw: string): AgentEngineKind {
  const lower = raw.trim().toLowerCase();
  if (lower === 'claude' || lower.includes('anthropic')) return 'claude';
  if (lower === 'agy' || lower.includes('antigravity') || lower.includes('gemini')) return 'agy';
  if (lower === 'codex' || lower.includes('openai')) return 'codex';
  return 'unknown';
}

function formatEngineLabel(engine: AgentEngineKind, raw: string): string {
  if (engine === 'claude') return 'Claude';
  if (engine === 'agy') return 'AGY';
  if (engine === 'codex') return 'Codex';
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : 'CLI';
}

function resolveCeoBadge(
  summary: CeoOrchestratorSummary | null,
  profile: AgentProfileView | undefined,
): ResolvedAgentModelBadge {
  const fallbackBadge = resolveProfileModelBadge(profile);
  if (summary === null) return fallbackBadge;
  const modelId = summary.model_id.trim();
  if (modelId.length === 0) return fallbackBadge;

  const engine = normalizeEngineKind(summary.cli_engine || modelId);
  const engineLabel = formatEngineLabel(engine, summary.cli_engine);
  const reasoning = summary.reasoning_effort.trim() || fallbackBadge.reasoning;
  const suffix = reasoning !== null && reasoning.length > 0 ? ` · ${reasoning}` : '';
  return {
    engine,
    engineLabel,
    modelId,
    reasoning,
    compactLabel: `${engineLabel} · ${modelId}${suffix}`,
    shortModelLabel: `${modelId}${suffix}`,
    shortDisplayLabel: `${formatFriendlyModelStem(modelId)}${suffix}`,
    verifiedRuntimeModel: modelId,
  };
}

function resolveCeoIdentity(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  summary: CeoOrchestratorSummary | null,
): {
  readonly displayName: string;
  readonly badge: ResolvedAgentModelBadge;
  readonly personaSkillId: string | null;
} {
  const orch = ledger.organization.orchestrator;
  const profile = profiles.find((item) => item.profileId === orch.profileId);
  const wireName = orch.displayName?.trim() ?? '';
  const summaryName = summary?.display_name.trim() ?? '';
  const profileName = profile?.displayName.trim() ?? '';
  const displayName =
    wireName.length > 0
      ? wireName
      : summaryName.length > 0
        ? summaryName
        : profileName.length > 0
          ? profileName
          : 'CEO 오케스트레이터';
  const personaSkillId =
    normalizePersonaSkillId(summary?.persona_skill_id) ??
    normalizePersonaSkillId(profile?.personaSkillId);
  return {
    displayName,
    badge: resolveCeoBadge(summary, profile),
    personaSkillId,
  };
}

function CeoChatHeader({
  displayName,
  badge,
  personaSkillId,
  sending,
  clearing,
  readOnly,
  hasMessages,
  focused,
  onToggleFocus,
  onClearMessages,
}: {
  readonly displayName: string;
  readonly badge: ResolvedAgentModelBadge;
  readonly personaSkillId: string | null;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly readOnly: boolean;
  readonly hasMessages: boolean;
  readonly focused: boolean;
  readonly onToggleFocus: () => void;
  readonly onClearMessages: () => void;
}): ReactElement {
  const statusDotClass = sending
    ? 'bg-[var(--link)] animate-pulse'
    : readOnly
      ? 'bg-[var(--muted-foreground)]/40'
      : 'bg-[var(--success)]';
  const statusLabel = sending ? '답변 작성 중' : readOnly ? '읽기 전용' : '대기 중';

  return (
    <header className="px-4 py-3 border-b border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <DiscussionIcon className="w-4 h-4 text-[var(--foreground)] shrink-0" />
        <h3 className="text-sm font-semibold text-[var(--foreground)] truncate">{displayName}</h3>
        <OrganizationModelPill badge={badge} compact />
        {personaSkillId !== null ? (
          <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-[11px] font-medium text-[var(--link)]">
            {personaSkillId}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)]">
          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
          <span>{statusLabel}</span>
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          aria-pressed={focused}
          onClick={onToggleFocus}
          aria-label={focused ? '분할 보기로 돌아가기' : 'CEO 대화창 전체 너비로 보기'}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <HorizontalExpandIcon className="w-3.5 h-3.5" />
          <span>{focused ? '분할 보기' : '대화창 확대'}</span>
        </button>
        <button
          type="button"
          data-testid="ceo-chat-clear-button"
          disabled={readOnly || sending || clearing || !hasMessages}
          onClick={onClearMessages}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--danger-pill-bg)] hover:text-[var(--danger-pill-fg)] hover:border-[var(--danger-pill-bg)] text-[11px] font-medium text-[var(--muted-foreground)] disabled:opacity-45 disabled:pointer-events-none transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
          <span>{clearing ? '비우는 중…' : '대화 비우기'}</span>
        </button>
      </div>
    </header>
  );
}

function ChatBubbleRow({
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

function CeoThinkingRow(): ReactElement {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="ceo-chat-thinking"
      className="mr-auto max-w-[90%] rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--muted-foreground)]"
    >
      <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse" />
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] animate-pulse [animation-delay:300ms]" />
      </span>
      <span>CEO가 조직 원장과 알렉산드리아 기록을 검토해 답변 작성 중…</span>
    </div>
  );
}

function CeoChatEmptyState({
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
            : '조직 원장, 팀 보고서, 실행 스케줄과 알렉산드리아 기록을 근거로 CEO에게 직접 질문하고 지시할 수 있습니다.'}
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

/** Standard 1:1 chat room UX with the organization's CEO Orchestrator. */
export function CeoChatPanel({
  ledger,
  profiles,
  orchestratorSummary,
  messages,
  pendingUserMessage,
  loading,
  sending,
  clearing,
  actionError,
  readOnly,
  draft,
  composerFocusNonce,
  focused,
  onChangeDraft,
  onToggleFocus,
  onSendMessage,
  onClearMessages,
  onDismissActionError,
}: CeoChatPanelProps): ReactElement {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);

  const identity = resolveCeoIdentity(ledger, profiles, orchestratorSummary);
  const visibleMessages: readonly CeoChatMessageItem[] =
    pendingUserMessage !== null &&
    !messages.some((item) => item.message_id === pendingUserMessage.message_id)
      ? [...messages, pendingUserMessage]
      : messages;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el === null) return;
    el.style.height = 'auto';
    const nextHeight = el.scrollHeight;
    if (nextHeight > 0) {
      const clamped = Math.min(nextHeight, MAX_COMPOSER_HEIGHT_PX);
      el.style.height = `${String(clamped)}px`;
      el.style.overflowY = nextHeight > MAX_COMPOSER_HEIGHT_PX ? 'auto' : 'hidden';
    }
  }, [draft]);

  useEffect(() => {
    const container = scrollRef.current;
    if (container === null) return;
    container.scrollTop = container.scrollHeight;
  }, [visibleMessages.length, sending]);

  useEffect(() => {
    if (composerFocusNonce <= 0) return;
    const el = textareaRef.current;
    if (el === null) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, [composerFocusNonce]);

  const submitPrompt = async (promptText: string): Promise<void> => {
    const trimmed = promptText.trim();
    if (trimmed.length === 0 || readOnly || sending) return;
    const isFromDraft = promptText === draft;
    if (isFromDraft) onChangeDraft('');
    const ok = await onSendMessage(trimmed);
    if (!ok && isFromDraft) {
      onChangeDraft(promptText);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing || composingRef.current) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitPrompt(draft);
    }
  };

  const canSend = !readOnly && !sending && draft.trim().length > 0;

  return (
    <section
      aria-label="CEO 1:1 대화창"
      data-testid="ceo-chat-panel"
      className={`${TW_CARD} flex flex-col min-h-0 h-full overflow-hidden`}
    >
      <CeoChatHeader
        displayName={identity.displayName}
        badge={identity.badge}
        personaSkillId={identity.personaSkillId}
        sending={sending}
        clearing={clearing}
        readOnly={readOnly}
        hasMessages={messages.length > 0}
        focused={focused}
        onToggleFocus={onToggleFocus}
        onClearMessages={() => {
          void onClearMessages();
        }}
      />

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="CEO 대화 기록"
        className="flex-1 min-h-0 overflow-y-auto codex-scroll px-4 py-4 flex flex-col gap-3"
      >
        {visibleMessages.length === 0 && !sending ? (
          <CeoChatEmptyState
            ceoDisplayName={identity.displayName}
            loading={loading}
            readOnly={readOnly}
            sending={sending}
            onPickPrompt={(prompt) => {
              void submitPrompt(prompt);
            }}
          />
        ) : (
          visibleMessages.map((msg) => (
            <ChatBubbleRow
              key={msg.message_id}
              message={msg}
              ceoDisplayName={identity.displayName}
            />
          ))
        )}
        {sending ? <CeoThinkingRow /> : null}
      </div>

      <footer className="px-4 pb-3.5 pt-2 border-t border-[var(--card-border)] bg-[var(--background)] space-y-2 shrink-0">
        {actionError !== null ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{actionError}</span>
            </div>
            <button
              type="button"
              aria-label="오류 안내 닫기"
              onClick={onDismissActionError}
              className={`p-0.5 rounded-full hover:bg-[var(--background)]/60 shrink-0 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {visibleMessages.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" aria-label="빠른 브리핑 질문">
            {QUICK_BRIEFING_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={readOnly || sending}
                onClick={() => {
                  void submitPrompt(prompt);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-[11px] font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
              >
                <AutoSparkIcon className="w-3 h-3 shrink-0 text-[var(--link)]" />
                <span className="truncate max-w-64">{prompt}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 shadow-[var(--shadow-composer)] focus-within:border-[var(--link)] transition-colors duration-150">
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              disabled={readOnly || sending}
              onChange={(event) => {
                onChangeDraft(event.target.value);
              }}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                readOnly
                  ? '보관된 조직은 읽기 전용입니다.'
                  : `${identity.displayName}에게 현황 보고나 의사결정을 요청하세요…`
              }
              aria-label="CEO에게 보낼 메시지 입력"
              data-testid="ceo-chat-composer-textarea"
              className="w-full resize-none bg-transparent text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none disabled:opacity-60 codex-scroll"
            />
            <button
              type="button"
              disabled={!canSend}
              data-testid="ceo-chat-send-button"
              aria-label="메시지 전송"
              onClick={() => {
                void submitPrompt(draft);
              }}
              className={`w-8 h-8 shrink-0 rounded-full bg-[var(--foreground)] text-[var(--background)] flex items-center justify-center hover:opacity-90 disabled:opacity-35 disabled:pointer-events-none transition-opacity duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <ArrowUpIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)] px-1">
          <span>Enter 전송 · Shift+Enter 줄바꿈</span>
          {readOnly ? <span>보관된 조직은 메시지를 보낼 수 없습니다</span> : null}
        </div>
      </footer>
    </section>
  );
}
