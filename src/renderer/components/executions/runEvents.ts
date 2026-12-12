import type { GatewayClient } from '../../api/gatewayClient';
import type { DagRun, DagRunEvent } from '../../api/types';

export interface RunEventWindow {
  readonly entries: readonly DagRunEvent[];
  readonly more: boolean;
}

/** Read contiguous run events. The cursor belongs to this run only, never to the SSE feed. */
export async function readRunEvents(
  client: Pick<GatewayClient, 'listDagRunEvents'>,
  run: DagRun,
  previous: readonly DagRunEvent[],
  signal: AbortSignal,
): Promise<RunEventWindow> {
  const entries = [...previous];
  let afterSeq = entries.at(-1)?.seq ?? 0;
  // Bound each interaction, including a server that never ends the feed.
  for (let page = 0; page < 4; page += 1) {
    const result = await client.listDagRunEvents(run.workspaceId, run.dagRunId, { afterSeq, limit: 64 }, signal);
    signal.throwIfAborted();
    const start = afterSeq;
    for (const event of result.events) {
      if (event.seq === afterSeq && event.eventId === entries.at(-1)?.eventId) continue;
      if (event.seq !== afterSeq + 1) throw new Error('Run event sequence gap');
      entries.push(event);
      afterSeq = event.seq;
    }
    if (!result.hasMore) return { entries, more: false };
    if (afterSeq <= start || result.nextAfterSeq !== afterSeq) throw new Error('Invalid run event cursor');
  }
  return { entries, more: true };
}
