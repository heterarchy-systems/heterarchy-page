import type { RealtimeSyncState } from '../../stores/realtimeSyncStore';

export interface ResyncBannerView {
  readonly reason: string;
  readonly currentEpoch: number;
  readonly lastDeliveredSequence: number;
}

export function buildResyncBannerView(state: RealtimeSyncState): ResyncBannerView | null {
  if (!state.mutationsLocked) {
    return null;
  }
  const notice = state.resyncNotice;
  const reason =
    typeof notice?.reason === 'string'
      ? notice.reason
      : notice?.reason !== undefined
        ? `lag(${String(notice.reason.lag.missedEvents)})`
        : 'observation_gap';
  return {
    reason,
    currentEpoch: notice?.currentEpoch ?? 0,
    lastDeliveredSequence: notice?.lastDeliveredSequence ?? 0,
  };
}

/**
 * Singleflight / debounced coalescer for workspace detail refreshes triggered by SSE `state_changed`.
 *
 * Prevents concurrent HTTP storms during high-frequency Swarm/DAG event bursts and cancels stale
 * in-flight refreshes deterministically when switching workspaces or unmounting.
 */
export class CoalescedWorkspaceRefresher {
  private readonly debounceMs: number;
  private activeWorkspaceKey: string | null = null;
  private activeController: AbortController | null = null;
  private pendingTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private inFlight = false;
  private rerunRequested = false;
  private latestRun: ((signal: AbortSignal) => Promise<void>) | null = null;

  public constructor(debounceMs = 150) {
    this.debounceMs = Math.max(0, debounceMs);
  }

  public schedule(workspaceKey: string, run: (signal: AbortSignal) => Promise<void>): void {
    if (this.activeWorkspaceKey !== null && this.activeWorkspaceKey !== workspaceKey) {
      this.cancel();
    }
    this.activeWorkspaceKey = workspaceKey;
    this.latestRun = run;

    if (this.inFlight) {
      this.rerunRequested = true;
      return;
    }
    if (this.pendingTimer !== null) {
      return;
    }
    if (this.debounceMs === 0) {
      void this.flush(workspaceKey);
      return;
    }
    this.pendingTimer = globalThis.setTimeout(() => {
      this.pendingTimer = null;
      void this.flush(workspaceKey);
    }, this.debounceMs);
  }

  public cancel(): void {
    if (this.pendingTimer !== null) {
      globalThis.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.activeController !== null) {
      this.activeController.abort();
      this.activeController = null;
    }
    this.inFlight = false;
    this.rerunRequested = false;
    this.latestRun = null;
    this.activeWorkspaceKey = null;
  }

  private async flush(workspaceKey: string): Promise<void> {
    if (this.activeWorkspaceKey !== workspaceKey || this.latestRun === null) {
      return;
    }
    const run = this.latestRun;
    const controller = new AbortController();
    this.activeController = controller;
    this.inFlight = true;
    this.rerunRequested = false;

    try {
      await run(controller.signal);
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
        this.inFlight = false;
      }
      if (!controller.signal.aborted && this.shouldScheduleRerun(workspaceKey)) {
        this.rerunRequested = false;
        this.pendingTimer = globalThis.setTimeout(() => {
          this.pendingTimer = null;
          void this.flush(workspaceKey);
        }, this.debounceMs);
      }
    }
  }

  private shouldScheduleRerun(workspaceKey: string): boolean {
    return (
      this.rerunRequested &&
      this.activeWorkspaceKey === workspaceKey &&
      this.latestRun !== null
    );
  }
}
