import { useState, type ReactElement } from 'react';
import type { NativeOrganizationLedger } from '../../../../api/nativeOrganizationTypes';
import { TW_FOCUS_RING } from '../../../../styles/twTokens';
import type { AgentProfileView } from '../../../types/uiModels';
import { CeoChatPanel } from './CeoChatPanel';
import { CeoReportFeedPanel } from './CeoReportFeedPanel';
import type { CeoExecutiveReportItem } from './ceoRoomClient';
import { useCeoExecutiveRoom } from './useCeoExecutiveRoom';

export interface CeoExecutiveRoomTabProps {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onOpenExecutionRun?: ((dagRunId: string) => void) | undefined;
}

type RoomLayoutMode = 'split' | 'reports' | 'chat';

const LAYOUT_OPTIONS: readonly { readonly id: RoomLayoutMode; readonly label: string }[] = [
  { id: 'split', label: '분할 보기' },
  { id: 'reports', label: '보고함만 보기' },
  { id: 'chat', label: 'CEO 대화만 보기' },
];

function buildReportQuestionDraft(report: CeoExecutiveReportItem): string {
  const teamLabel = report.team_name.trim() || '조직 공통';
  const titleLabel = report.title.trim() || '팀 보고서';
  return `[${teamLabel}] "${titleLabel}" 보고서의 핵심 결론과 리스크, 다음 후속 조치를 설명해 줘.`;
}

/** Two-pane CEO Executive Room: live team report inbox + 1:1 CEO Orchestrator chat room. */
export function CeoExecutiveRoomTab({
  ledger,
  profiles,
  workspaceId,
  workspaceHostPath,
  gatewayUrl,
  readOnly = false,
  onOpenExecutionRun,
}: CeoExecutiveRoomTabProps): ReactElement {
  const [layoutMode, setLayoutMode] = useState<RoomLayoutMode>('split');
  const [composerFocusNonce, setComposerFocusNonce] = useState(0);

  const roomState = useCeoExecutiveRoom({
    organizationId: ledger.organization.organizationId,
    workspaceId,
    workspaceHostPath,
    gatewayUrl,
    readOnly,
  });

  const reports = roomState.room?.reports ?? [];
  const messages = roomState.room?.messages ?? [];

  const handleAskCeoAboutReport = (report: CeoExecutiveReportItem): void => {
    roomState.setDraft(buildReportQuestionDraft(report));
    if (layoutMode === 'reports') {
      setLayoutMode('split');
    }
    setComposerFocusNonce((prev) => prev + 1);
  };

  const showReports = layoutMode !== 'chat';
  const showChat = layoutMode !== 'reports';
  const reportsColClass = layoutMode === 'reports' ? 'lg:col-span-12' : 'lg:col-span-5';
  const chatColClass = layoutMode === 'chat' ? 'lg:col-span-12' : 'lg:col-span-7';

  return (
    <section
      aria-label="CEO 집무실"
      data-testid="ceo-executive-room-tab"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">
          팀별 정착 보고와 CEO 오케스트레이터 1:1 집무실 대화를 한 화면에서 확인합니다.
        </p>

        <div
          role="group"
          aria-label="집무실 화면 배치 전환"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--secondary)]"
        >
          {LAYOUT_OPTIONS.map((option) => {
            const active = layoutMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                data-testid={`ceo-layout-${option.id}`}
                onClick={() => {
                  setLayoutMode(option.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-[var(--background)] text-[var(--foreground)] font-semibold shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                } ${TW_FOCUS_RING}`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch lg:h-[calc(100vh-16rem)] lg:min-h-[520px] lg:max-h-[820px]">
        {showReports ? (
          <div className={`${reportsColClass} min-h-[380px] lg:min-h-0 h-full`}>
            <CeoReportFeedPanel
              reports={reports}
              teams={ledger.teams}
              loading={roomState.loading}
              refreshing={roomState.refreshing}
              loadError={roomState.loadError}
              lastSyncedAtMs={roomState.lastSyncedAtMs}
              readOnly={readOnly}
              focused={layoutMode === 'reports'}
              onToggleFocus={() => {
                setLayoutMode((prev) => (prev === 'reports' ? 'split' : 'reports'));
              }}
              onRefresh={roomState.refresh}
              onAskCeoAboutReport={handleAskCeoAboutReport}
              onOpenExecutionRun={onOpenExecutionRun}
            />
          </div>
        ) : null}

        {showChat ? (
          <div className={`${chatColClass} min-h-[440px] lg:min-h-0 h-full`}>
            <CeoChatPanel
              ledger={ledger}
              profiles={profiles}
              gatewayUrl={gatewayUrl}
              orchestratorSummary={roomState.room?.orchestrator ?? null}
              messages={messages}
              pendingUserMessage={roomState.pendingUserMessage}
              liveStatus={roomState.liveStatus}
              liveMountedMcpServers={roomState.liveMountedMcpServers}
              liveMcpCalls={roomState.liveMcpCalls}
              loading={roomState.loading}
              sending={roomState.sending}
              clearing={roomState.clearing}
              actionError={roomState.actionError}
              readOnly={readOnly}
              draft={roomState.draft}
              composerFocusNonce={composerFocusNonce}
              focused={layoutMode === 'chat'}
              onChangeDraft={roomState.setDraft}
              onToggleFocus={() => {
                setLayoutMode((prev) => (prev === 'chat' ? 'split' : 'chat'));
              }}
              onSendMessage={roomState.sendMessage}
              onAbortSend={roomState.abortSend}
              onClearMessages={roomState.clearMessages}
              onDismissActionError={roomState.dismissActionError}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
