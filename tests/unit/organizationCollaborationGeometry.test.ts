import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  buildOrganizationRoundTable,
  detectEdgeTone,
  formatCompactEdgeBadge,
  formatReadableEdgePillLabel,
  isEdgeInFocus,
  type EdgeCurveGeometry,
} from '../../src/renderer/components/center/organization/organizationCollaborationGeometry';
import type {
  CollaborationDirectedEdge,
  CollaborationUnitNode,
} from '../../src/renderer/components/center/organization/organizationViewContracts';

const stubT = ((key: string, opts?: Readonly<Record<string, number>>) => {
  const count = typeof opts?.count === 'number' ? opts.count : 0;
  if (key === 'organization.collab.kindAccepted') return '승인';
  if (key === 'organization.collab.edgeSummaryDelivery') return `전달 ${String(count)}건`;
  if (key === 'organization.collab.edgeSummaryRequest') return `요청 ${String(count)}건`;
  return key;
}) as unknown as TFunction;

function makeUnit(
  unitId: string,
  kind: 'orchestrator' | 'team',
  displayName: string,
): CollaborationUnitNode {
  return {
    unitId,
    kind,
    teamId: kind === 'team' ? unitId : null,
    displayName,
    subtitle: '',
    modelLabel: 'Claude ×1 · AGY ×2',
    status: 'completed',
    workingCount: 0,
    memberCount: 3,
  };
}

function makeEdge(
  fromUnitId: string,
  toUnitId: string,
  dominantKind: 'delivery' | 'request',
  seq: number,
  summary: string,
): CollaborationDirectedEdge {
  return {
    edgeId: `${fromUnitId}->${toUnitId}`,
    fromUnitId,
    toUnitId,
    deliveryCount: dominantKind === 'delivery' ? 1 : 0,
    requestCount: dominantKind === 'request' ? 1 : 0,
    dominantKind,
    latestSummary: summary,
    inFlight: false,
    latestTimestampMs: 1_700_000_000_000 + seq * 1000,
    exchanges: [
      {
        id: `ex-${String(seq)}`,
        dagRunId: 'run-1',
        runTitle: 'Run 1',
        seq,
        kind: dominantKind,
        fromUnitId,
        fromUnitName: fromUnitId,
        fromMemberName: fromUnitId,
        toUnitId,
        toUnitName: toUnitId,
        toMemberName: toUnitId,
        toTeamId: toUnitId,
        toProfileId: null,
        summary,
        promptPreview: summary,
        sha256: null,
        inFlight: false,
        timestampMs: 1_700_000_000_000 + seq * 1000,
      },
    ],
  };
}

function requireGeo(
  geoMap: ReadonlyMap<string, EdgeCurveGeometry>,
  edgeId: string,
): EdgeCurveGeometry {
  const found = geoMap.get(edgeId);
  if (found === undefined) throw new Error(`Missing geometry for ${edgeId}`);
  return found;
}

describe('organizationCollaborationGeometry (Round-Table circular seats & curved chords)', () => {
  it('places Orchestrator at 12 o’clock, seats teams around a non-overlapping ring, and separates bidirectional chords', () => {
    const units: readonly CollaborationUnitNode[] = [
      makeUnit('orch', 'orchestrator', 'Team-Orchestrator'),
      makeUnit('research', 'team', '리서치팀'),
      makeUnit('quant', 'team', '퀀트팀'),
      makeUnit('ops', 'team', '운용팀'),
      makeUnit('risk', 'team', '리스크 관리팀'),
    ];
    const edges: readonly CollaborationDirectedEdge[] = [
      makeEdge('orch', 'research', 'request', 1, '3개 팀 병렬 배정'),
      makeEdge('research', 'quant', 'delivery', 2, '사전 동결 가설 반증 기준 인계'),
      makeEdge('quant', 'research', 'request', 3, '슬리피지 파라미터 재확인 요청'),
      makeEdge('risk', 'orch', 'delivery', 4, '@coordinator [accepted] 최종 심사 승인'),
    ];

    const { stage, geometryByEdgeId } = buildOrganizationRoundTable(units, edges, 880);
    const orchSeat = stage.seatById.get('orch');
    expect(orchSeat).toBeDefined();
    expect(orchSeat?.cx).toBeCloseTo(stage.orbit.cx, 1);

    // Every pair of seats around the Round Table must have zero bounding-box overlap
    for (let i = 0; i < stage.seats.length; i += 1) {
      for (let j = i + 1; j < stage.seats.length; j += 1) {
        const a = stage.seats[i];
        const b = stage.seats[j];
        if (a === undefined || b === undefined) continue;
        if (orchSeat !== undefined && b.id !== 'orch') {
          expect(orchSeat.cy).toBeLessThan(b.cy);
        }
        const overlapsX = a.x < b.right && a.right > b.x;
        const overlapsY = a.y < b.bottom && a.bottom > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }

    const forwardGeo = requireGeo(geometryByEdgeId, 'research->quant');
    const reverseGeo = requireGeo(geometryByEdgeId, 'quant->research');
    const approvalGeo = requireGeo(geometryByEdgeId, 'risk->orch');
    expect(forwardGeo.pathD).toContain(' Q ');
    expect(approvalGeo.tone).toBe('accepted');
    const badgeDist = Math.hypot(
      forwardGeo.labelX - reverseGeo.labelX,
      forwardGeo.labelY - reverseGeo.labelY,
    );
    expect(badgeDist).toBeGreaterThan(20);
  });

  it('formats compact step chips and strips [Team: ...] / @worker tags from readable summaries', () => {
    const acceptedEdge = makeEdge(
      'risk',
      'orch',
      'delivery',
      7,
      '@coordinator [accepted] 3개 팀 MCP 영수증 검증 완료 최종 승인',
    );
    expect(detectEdgeTone(acceptedEdge)).toBe('accepted');
    expect(formatCompactEdgeBadge(acceptedEdge)).toBe('#7');
    const label = formatReadableEdgePillLabel(stubT, acceptedEdge);
    expect(label).toContain('#7');
    expect(label).toContain('승인');
    expect(isEdgeInFocus(acceptedEdge, 'risk', null)).toBe(true);
    expect(isEdgeInFocus(acceptedEdge, 'quant', null)).toBe(false);

    const noisyEdge = makeEdge(
      'orch',
      'research',
      'request',
      2,
      '[Team: 리서치팀 | Role: 가설 검증관] `@worker-2` `@verifier-1` Alexandria 가설 반증 기준 요약',
    );
    const cleaned = formatReadableEdgePillLabel(stubT, noisyEdge);
    expect(cleaned).not.toContain('[Team:');
    expect(cleaned).not.toContain('@worker-2');
    expect(cleaned).toContain('#2 Alexandria');
  });
});
