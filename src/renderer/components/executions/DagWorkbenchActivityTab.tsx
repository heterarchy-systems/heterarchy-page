import type { ReactElement } from 'react';
import { tryParseSnapshotId } from '../../api/snapshotOutputHelpers';
import type { SnapshotStreamClient } from '../../stores/streamBufferStore';
import { McpConnectionProofStrip } from '../common/McpConnectionProofStrip';
import {
  useSnapshotConsoleStream,
  type SnapshotConsoleStreamView,
} from '../common/useSnapshotConsoleStream';
import { StreamCatchupRenderer } from '../center/StreamCatchupRenderer';
import type { WorkbenchNodeModel } from './workbenchTypes';

export interface DagWorkbenchActivityTabProps {
  readonly node: WorkbenchNodeModel;
  readonly streamClient?: SnapshotStreamClient | undefined;
  readonly consoleStream?: SnapshotConsoleStreamView | undefined;
}

/** Orca-style live/completed per-node execution console + verified MCP connection proof. */
export function DagWorkbenchActivityTab({
  node,
  streamClient,
  consoleStream: providedStream,
}: DagWorkbenchActivityTabProps): ReactElement {
  const snapshotId = tryParseSnapshotId(node.snapshotId);
  const localStream = useSnapshotConsoleStream({
    client: streamClient,
    workspaceId: node.workspaceId ?? null,
    snapshotId,
    filter: node.snapshotFilter ?? null,
    enabled: providedStream === undefined && snapshotId !== null,
  });
  const consoleStream = providedStream ?? localStream;

  if (snapshotId === null && !consoleStream.hasBuffer) {
    return (
      <p
        data-testid="workbench-activity-empty"
        className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 text-xs text-[var(--muted-foreground)]"
      >
        이 노드에 연결된 실행 스냅샷이 아직 없습니다.
      </p>
    );
  }

  return (
    <div data-testid="workbench-activity-console" className="space-y-3">
      <McpConnectionProofStrip streamText={consoleStream.text} />
      <div className="max-h-[36rem] overflow-y-auto codex-scroll rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4">
        <StreamCatchupRenderer
          streamKey={consoleStream.streamKey}
          text={consoleStream.text}
          offset={consoleStream.offset}
          isCompleted={consoleStream.isCompleted}
          isStreaming={consoleStream.isStreaming}
          statusLabel={consoleStream.statusLabel}
          errorMessage={consoleStream.errorMessage}
          hideMcpProofStrip
        />
      </div>
    </div>
  );
}
