import type {
  DagNodeView,
  DagRunMemberView,
  DagRunVerdictView,
  DagRunView,
} from '../../types/uiModels';
import { extractRosterNameFromNodeTitle } from '../dagNodeSubagentSlots';

export type NodeDeliverableFallback =
  | {
      readonly kind: 'verdict';
      readonly verdict: DagRunVerdictView;
    }
  | {
      readonly kind: 'events';
      readonly authorLabel: string;
      readonly markdown: string;
      readonly eventCount: number;
      readonly latestSeq: number | null;
    }
  | {
      readonly kind: 'turnReceipt';
      readonly turnsUsed: number;
      readonly latestSnapshotId: string | null;
      readonly workspaceMode: DagRunMemberView['workspaceMode'];
    };

function normalizeAuthorToken(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const normalized = raw.trim().toLowerCase().replace(/^@/, '');
  if (normalized.length === 0 || normalized === 'system') return null;
  return normalized;
}

function buildMemberAuthorTokens(
  selectedNode: DagNodeView,
  matchedMember: DagRunMemberView | undefined,
): ReadonlySet<string> {
  const tokens = new Set<string>();
  const candidates = [
    selectedNode.nodeId,
    matchedMember?.memberId,
    matchedMember?.rosterName,
    extractRosterNameFromNodeTitle(selectedNode.title),
  ];
  for (const candidate of candidates) {
    const normalized = normalizeAuthorToken(candidate);
    if (normalized !== null) {
      tokens.add(normalized);
    }
  }
  return tokens;
}

function resolveAuthoredEventsFallback(
  selectedNode: DagNodeView,
  matchedMember: DagRunMemberView | undefined,
  linkedDagRun: DagRunView,
): NodeDeliverableFallback | null {
  const authorTokens = buildMemberAuthorTokens(selectedNode, matchedMember);
  if (authorTokens.size === 0) return null;

  const authored = linkedDagRun.events
    .filter((evt) => {
      if (evt.authorKind === 'SYSTEM') return false;
      const authorToken = normalizeAuthorToken(evt.authorName);
      return authorToken !== null && authorTokens.has(authorToken) && evt.body.trim().length > 0;
    })
    .sort((a, b) => a.seq - b.seq);

  if (authored.length === 0) return null;
  const markdown = authored.map((evt) => evt.body.trim()).join('\n\n---\n\n');
  const handle = matchedMember?.rosterName ?? extractRosterNameFromNodeTitle(selectedNode.title);
  return {
    kind: 'events',
    authorLabel: handle !== null ? `@${handle}` : selectedNode.title,
    markdown,
    eventCount: authored.length,
    latestSeq: authored.at(-1)?.seq ?? null,
  };
}

function resolveTurnReceiptFallback(
  selectedNode: DagNodeView,
  matchedMember: DagRunMemberView | undefined,
  linkedDagRun: DagRunView,
): NodeDeliverableFallback | null {
  if (matchedMember === undefined) return null;
  if (matchedMember.turnsUsed <= 0 && linkedDagRun.state !== 'SETTLED') return null;
  const snapshotId =
    matchedMember.latestSnapshotId ??
    matchedMember.activeSnapshotId ??
    selectedNode.snapshotId ??
    null;
  return {
    kind: 'turnReceipt',
    turnsUsed: matchedMember.turnsUsed,
    latestSnapshotId: snapshotId,
    workspaceMode: matchedMember.workspaceMode,
  };
}

export function resolveNodeDeliverableFallback(params: {
  readonly streamText: string;
  readonly selectedNode: DagNodeView;
  readonly matchedMember: DagRunMemberView | undefined;
  readonly linkedDagRun: DagRunView | null | undefined;
}): NodeDeliverableFallback | null {
  const { streamText, selectedNode, matchedMember, linkedDagRun } = params;
  if (streamText.trim().length > 0 || linkedDagRun === null || linkedDagRun === undefined) {
    return null;
  }

  const latestVerdict = linkedDagRun.verdicts
    .filter((verdict) => verdict.verifierMemberId === selectedNode.nodeId)
    .at(-1);
  if (latestVerdict !== undefined) {
    return { kind: 'verdict', verdict: latestVerdict };
  }

  return (
    resolveAuthoredEventsFallback(selectedNode, matchedMember, linkedDagRun) ??
    resolveTurnReceiptFallback(selectedNode, matchedMember, linkedDagRun)
  );
}
