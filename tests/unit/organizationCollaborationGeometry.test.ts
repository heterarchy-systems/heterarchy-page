import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  assignPeerEdgeLanes,
  buildEdgeGeometryMap,
  buildFallbackBoxMap,
  buildOrderedUnits,
  detectEdgeTone,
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

describe('organizationCollaborationGeometry (Option A planar layout & readable labels)', () => {
  it('routes upward approval reports to orchestrator side ports above the downward T-bus and keeps peer risers planar', () => {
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
      makeEdge('research', 'risk', 'delivery', 3, 'Alexandria 해시 증빙'),
      makeEdge('quant', 'ops', 'delivery', 4, 'lab_status 리비전 전달'),
      makeEdge('quant', 'risk', 'delivery', 5, '엔진 다이제스트 제출'),
      makeEdge('ops', 'risk', 'delivery', 6, '4개 팀 원장 보고'),
      makeEdge('risk', 'orch', 'delivery', 7, '@coordinator [accepted] 최종 심사 승인'),
    ];

    const { orchestrator, teams, slotByUnitId } = buildOrderedUnits(units);
    const { laneByEdgeId, laneCount } = assignPeerEdgeLanes(edges, slotByUnitId);
    expect(laneCount).toBe(3);

    const boxMap = buildFallbackBoxMap(orchestrator, teams, slotByUnitId);
    const geoMap = buildEdgeGeometryMap(edges, boxMap, slotByUnitId, laneByEdgeId);

    const dispatchGeo = requireGeo(geoMap, 'orch->research');
    const approvalGeo = requireGeo(geoMap, 'risk->orch');
    expect(dispatchGeo.tone).toBe('request');
    expect(approvalGeo.tone).toBe('accepted');
    expect(approvalGeo.labelY).toBeLessThan(dispatchGeo.labelY);

    const startX = (pathD: string): number => Number(pathD.split(' ')[1]);
    const endX = (pathD: string): number => {
      const tokens = pathD.trim().split(' ');
      return Number(tokens[tokens.length - 2]);
    };
    expect(startX(requireGeo(geoMap, 'research->risk').pathD)).toBeLessThan(
      startX(requireGeo(geoMap, 'research->quant').pathD),
    );
    expect(endX(requireGeo(geoMap, 'ops->risk').pathD)).toBeLessThan(
      endX(requireGeo(geoMap, 'quant->risk').pathD),
    );
    expect(endX(requireGeo(geoMap, 'quant->risk').pathD)).toBeLessThan(
      endX(requireGeo(geoMap, 'research->risk').pathD),
    );
  });

  it('formats concise #seq + summary labels instead of generic repeated counts and filters focus edges', () => {
    const acceptedEdge = makeEdge(
      'risk',
      'orch',
      'delivery',
      7,
      '@coordinator [accepted] 3개 팀 MCP 영수증 검증 완료 최종 승인',
    );
    expect(detectEdgeTone(acceptedEdge)).toBe('accepted');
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
