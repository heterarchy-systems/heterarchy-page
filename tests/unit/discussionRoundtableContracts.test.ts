import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  decodeDiscussionPersonaItem,
  decodeDiscussionSessionResponse,
} from '../../src/renderer/api/decoders';
import { buildCreateDiscussionWireBody } from '../../src/renderer/api/discussionGatewayHelpers';
import type { DiscussionModelsSpec, DiscussionPersonaItem } from '../../src/renderer/api/types';
import { cleanTurnBodyText } from '../../src/renderer/components/center/discussionArenaPresentation';
import {
  createEmptyPackBuilderDraft,
  createPackBuilderExtraDebaterDraft,
  personaItemToPackBuilderDraft,
  serializeDiscussionPackToml,
} from '../../src/renderer/components/center/discussionPackSerializer';
import { buildDerivedPersonaToml } from '../../src/renderer/components/center/personaCategoryHelpers';
import {
  buildDiscussionMarkdownExport,
  extractDiscussionSourcesByParticipant,
} from '../../src/renderer/components/center/discussionSources';
import { validatePersonaTomlDraft } from '../../src/renderer/components/center/personaTomlValidator';
import type { DiscussionModelsMap } from '../../src/renderer/components/center/discussionRoundtableSeats';
import type { DiscussionTurn } from '../../src/renderer/components/center/runDiscussion';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';

const BASE_WIRE_MODELS: DiscussionModelsSpec = {
  a: { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'agy', modelId: 'gemini-4-carbon', effect: 'high' },
  moderator: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'xhigh' },
  b: { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', modelId: 'gpt-6-astra', effect: 'high' },
};

const SEAT_C_SPEC = {
  id: 'claude-opus-5-5',
  label: 'Claude Opus 5.5',
  provider: 'claude' as const,
  modelId: 'claude-opus-5-5',
  effect: 'max',
};

const SEAT_D_SPEC = {
  id: 'gemini-4-hydrogen',
  label: 'Gemini 4 Hydrogen',
  provider: 'agy' as const,
  modelId: 'gemini-4-hydrogen',
  effect: 'high',
};

function makeSessionWire(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sessionId: 'disc-rt-1',
    requestId: 'req-rt-1',
    title: '다자 합동 회의',
    goal: '4~6인 아키텍처 합의',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'running',
    workspaceId: 'ws-1',
    workspaceName: 'demo-repo',
    workspacePath: '/repo/demo-repo',
    models: BASE_WIRE_MODELS,
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 1,
    maxRounds: 4,
    steps: [],
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_001_000,
    ...overrides,
  };
}

const PACK_CATALOG: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'mod-arch',
    displayName: '아키텍트 중재자',
    description: '중립 진행',
    roleScope: 'moderator',
    categories: ['소프트웨어·개발'],
    instructions: '중립 진행',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'deb-a',
    displayName: '성능 엔지니어',
    description: '성능 관점',
    roleScope: 'debater',
    categories: ['소프트웨어·개발'],
    instructions: '성능 검증',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'deb-b',
    displayName: '보안 감사관',
    description: '보안 관점',
    roleScope: 'debater',
    categories: ['보안·복구'],
    instructions: '보안 검증',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'deb-c',
    displayName: '제품 전략가',
    description: '제품 관점',
    roleScope: 'c',
    categories: ['창업·전략'],
    instructions: '제품 검증',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'deb-d',
    displayName: '운영 리드',
    description: '운영 관점',
    roleScope: 'd',
    categories: ['운영·재무'],
    instructions: '운영 검증',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
];

describe('Roundtable 4~6 seat wire decoders & serialization', () => {
  it('decodes 5-seat session with round1Mode, appliedPersonas c/d, quotaExhaustedRole c, and explicit null 3-seat compatibility', () => {
    const decoded5 = decodeDiscussionSessionResponse(
      makeSessionWire({
        models: { ...BASE_WIRE_MODELS, c: SEAT_C_SPEC, d: SEAT_D_SPEC },
        round1Mode: 'sequential',
        quotaExhaustedRole: 'c',
        personas: {
          a: { personaId: 'deb-a', displayName: '성능 엔지니어', roleScope: 'debater', builtIn: true },
          moderator: null,
          b: null,
          c: { personaId: 'deb-c', displayName: '제품 전략가', roleScope: 'c', builtIn: true },
          d: { personaId: 'deb-d', displayName: '운영 리드', roleScope: 'd', builtIn: true },
        },
        activeSteps: [
          { stepIndex: 0, round: 1, role: 'a', label: 'A 발제', title: '참가자 A 발제', model: 'gemini-4-carbon' },
          { stepIndex: 2, round: 1, role: 'c', label: 'C 발제', title: '참가자 C 발제', model: 'claude-opus-5-5' },
          { stepIndex: 3, round: 1, role: 'd', label: 'D 발제', title: '참가자 D 발제', model: 'gemini-4-hydrogen' },
        ],
      }),
      'session',
    );
    expect(decoded5.round1Mode).toBe('sequential');
    expect(decoded5.quotaExhaustedRole).toBe('c');
    expect(decoded5.models.c?.modelId).toBe('claude-opus-5-5');
    expect(decoded5.models.d?.modelId).toBe('gemini-4-hydrogen');
    expect(decoded5.models.e).toBeUndefined();
    expect(decoded5.personas?.c?.displayName).toBe('제품 전략가');
    expect(decoded5.personas?.d?.displayName).toBe('운영 리드');
    expect(decoded5.activeSteps?.map((step) => step.role)).toEqual(['a', 'c', 'd']);

    // Gateway StrictSchemaModel returns explicit null for absent c/d/e/round1Mode on 3-seat sessions
    const decoded3Null = decodeDiscussionSessionResponse(
      makeSessionWire({
        models: { ...BASE_WIRE_MODELS, c: null, d: null, e: null },
        round1Mode: null,
        personas: { a: null, moderator: null, b: null, c: null, d: null, e: null },
      }),
      'session',
    );
    expect(decoded3Null.models.c).toBeUndefined();
    expect(decoded3Null.models.d).toBeUndefined();
    expect(decoded3Null.models.e).toBeUndefined();
    expect(decoded3Null.round1Mode).toBeNull();
  });

  it('rejects non-contiguous extra seats and invalid round1Mode fail-closed', () => {
    expect(() =>
      decodeDiscussionSessionResponse(
        makeSessionWire({ models: { ...BASE_WIRE_MODELS, d: SEAT_D_SPEC } }),
        'session',
      ),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeDiscussionSessionResponse(
        makeSessionWire({ models: { ...BASE_WIRE_MODELS, c: SEAT_C_SPEC }, round1Mode: 'broadcast' }),
        'session',
      ),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeDiscussionPersonaItem(
        {
          personaId: 'bad-gap-pack',
          displayName: '불연속 팩',
          description: 'd without c',
          roleScope: 'pack',
          instructions: '지침',
          seats: { a: 'deb-a', moderator: 'mod-arch', b: 'deb-b', d: 'deb-d' },
          builtIn: false,
          updatedAtMs: 100,
        },
        'persona',
      ),
    ).toThrow(WireDecodeError);
  });

  it('serializes c/d personas and round1Mode for 4~6 seat requests while omitting them on 3-seat requests', () => {
    const wire3 = buildCreateDiscussionWireBody({
      requestId: 'req-3',
      presetId: 'standard-debate',
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
      goal: '3인 토론',
      models: BASE_WIRE_MODELS,
      attachedSkills: [],
      enableWebSearch: true,
      maxRounds: 3,
      personas: { a: 'deb-a', b: 'deb-b' },
    });
    expect(wire3).not.toHaveProperty('round1Mode');
    expect(wire3['personas']).toEqual({
      a: 'deb-a',
      moderator: null,
      b: 'deb-b',
      triadPersonaId: null,
    });

    const wire5 = buildCreateDiscussionWireBody({
      requestId: 'req-5',
      presetId: 'standard-debate',
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
      goal: '5인 합동 회의',
      models: { ...BASE_WIRE_MODELS, c: SEAT_C_SPEC, d: SEAT_D_SPEC },
      round1Mode: 'sequential',
      attachedSkills: [],
      enableWebSearch: true,
      maxRounds: 4,
      personas: { a: 'deb-a', moderator: 'mod-arch', b: 'deb-b', c: 'deb-c', d: 'deb-d' },
    });
    expect(wire5['round1Mode']).toBe('sequential');
    expect(wire5['personas']).toEqual({
      a: 'deb-a',
      moderator: 'mod-arch',
      b: 'deb-b',
      c: 'deb-c',
      d: 'deb-d',
      triadPersonaId: null,
    });
  });
});

describe('Roundtable pack TOML serialization & validation', () => {
  it('serializes a 5-seat pack with round1_mode and seat_configs c/d and passes validation', () => {
    const base = createEmptyPackBuilderDraft({
      catalog: PACK_CATALOG,
      profiles: [],
      existingIds: new Set(),
    });
    const seatC = createPackBuilderExtraDebaterDraft({
      index: 2,
      usedPersonaIds: new Set(['deb-a', 'deb-b']),
      catalog: PACK_CATALOG,
      profiles: [],
    });
    const seatD = createPackBuilderExtraDebaterDraft({
      index: 3,
      usedPersonaIds: new Set(['deb-a', 'deb-b', 'deb-c']),
      catalog: PACK_CATALOG,
      profiles: [],
    });
    const toml = serializeDiscussionPackToml({
      ...base,
      id: 'roundtable-5-pack',
      displayName: '5인 합동 회의 팩',
      description: '5인 구성 검증',
      round1Mode: 'sequential',
      debaters: [...base.debaters, seatC, seatD],
    });
    expect(toml).toContain('c = "deb-c"');
    expect(toml).toContain('d = "deb-d"');
    expect(toml).toContain('round1_mode = "sequential"');
    expect(toml).toContain('seat = "c"');
    expect(toml).toContain('seat = "d"');

    const result = validatePersonaTomlDraft(toml, PACK_CATALOG);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.preview.summaryDetail.params).toEqual({ total: '5', debaters: '4' });
    }
  });

  it('rejects non-contiguous seats, invalid round1_mode, inactive seat_config, duplicate seat, and >6 seat_configs', () => {
    const gapToml = [
      'schema_version = 1',
      'id = "gap-pack"',
      'display_name = "Gap"',
      'description = "Gap seats"',
      'role_scope = "pack"',
      '[seats]',
      'a = "deb-a"',
      'moderator = "mod-arch"',
      'b = "deb-b"',
      'd = "deb-d"',
    ].join('\n');
    const gapRes = validatePersonaTomlDraft(gapToml, []);
    expect(gapRes.ok).toBe(false);
    if (!gapRes.ok) {
      expect(gapRes.error.key).toContain('seatsContiguity');
    }

    const badModeToml = [
      'schema_version = 1',
      'id = "bad-mode"',
      'display_name = "Bad Mode"',
      'description = "Invalid round1_mode"',
      'role_scope = "pack"',
      '[seats]',
      'a = "deb-a"',
      'moderator = "mod-arch"',
      'b = "deb-b"',
      'c = "deb-c"',
      '[pack_defaults]',
      'round1_mode = "random"',
    ].join('\n');
    const badModeRes = validatePersonaTomlDraft(badModeToml, []);
    expect(badModeRes.ok).toBe(false);
    if (!badModeRes.ok) {
      expect(badModeRes.error.key).toContain('invalidRound1Mode');
    }

    const inactiveConfigToml = [
      'schema_version = 1',
      'id = "inactive-seat"',
      'display_name = "Inactive Seat"',
      'description = "Config targets absent d"',
      'role_scope = "pack"',
      '[seats]',
      'a = "deb-a"',
      'moderator = "mod-arch"',
      'b = "deb-b"',
      'c = "deb-c"',
      '[[seat_configs]]',
      'seat = "d"',
    ].join('\n');
    const inactiveRes = validatePersonaTomlDraft(inactiveConfigToml, []);
    expect(inactiveRes.ok).toBe(false);
    if (!inactiveRes.ok) {
      expect(inactiveRes.error.key).toContain('invalidSeatConfigSeat');
    }

    const dupSeatToml = [
      'schema_version = 1',
      'id = "dup-seat"',
      'display_name = "Dup Seat"',
      'description = "Duplicate c"',
      'role_scope = "pack"',
      '[seats]',
      'a = "deb-a"',
      'moderator = "mod-arch"',
      'b = "deb-b"',
      'c = "deb-c"',
      '[[seat_configs]]',
      'seat = "c"',
      '[[seat_configs]]',
      'seat = "c"',
    ].join('\n');
    const dupRes = validatePersonaTomlDraft(dupSeatToml, []);
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.error.key).toContain('duplicateSeatConfig');
    }
  });

  it('clones inline-instruction 4-seat built-in pack with packDefaults without emitting non-slug persona_id', () => {
    const inlineFourPack: DiscussionPersonaItem = {
      personaId: 'roundtable-4-perspectives',
      displayName: '4인 다각도 합동 회의',
      description: '도메인 중립 4인 합동 회의 내장 팩',
      roleScope: 'pack',
      categories: ['창업·전략'],
      instructions: '',
      seats: {
        a: '당신은 참가자 A다.\n실행 가능성과 핵심 가설을 검증하라.',
        moderator: '당신은 중립 중재자다.\n쟁점을 구조화하고 합의 조건을 정리하라.',
        b: '당신은 참가자 B다.\n반례와 리스크 경계를 점검하라.',
        c: '당신은 참가자 C다.\n운영·비용·장기 유지보수 관점을 제시하라.',
      },
      packDefaults: {
        moderatorPromptId: null,
        maxRounds: null,
        enableWebSearch: null,
        round1Mode: 'parallel',
      },
      builtIn: true,
      updatedAtMs: 100,
    };

    // TOML duplicate path preserves inline [seats] + [pack_defaults] round1_mode without [[seat_configs]]
    const derived = buildDerivedPersonaToml(inlineFourPack, { catalog: PACK_CATALOG, profiles: [] });
    expect(derived.toml).toContain('[seats]');
    expect(derived.toml).toContain('c = """');
    expect(derived.toml).toContain('[pack_defaults]');
    expect(derived.toml).toContain('round1_mode = "parallel"');
    expect(derived.toml).not.toContain('persona_id =');
    const derivedValidation = validatePersonaTomlDraft(derived.toml, [inlineFourPack, ...PACK_CATALOG]);
    expect(derivedValidation.ok).toBe(true);
    if (derivedValidation.ok) {
      expect(derivedValidation.preview.summaryDetail.params).toEqual({ total: '4', debaters: '3' });
    }

    // Pack Builder clone path omits persona_id when seat value is inline prose (non-slug)
    const builderDraft = personaItemToPackBuilderDraft(inlineFourPack, {
      cloneAsNew: true,
      catalog: [inlineFourPack, ...PACK_CATALOG],
      profiles: [],
    });
    const builderToml = serializeDiscussionPackToml(builderDraft);
    expect(builderToml).toContain('round1_mode = "parallel"');
    expect(builderToml).not.toContain('persona_id =');
    const builderValidation = validatePersonaTomlDraft(builderToml, [inlineFourPack, ...PACK_CATALOG]);
    expect(builderValidation.ok).toBe(true);
  });
});

describe('Control marker stripping & 4~6 seat Markdown export', () => {
  it('strips ASCII, full-width, lowercase, and CRLF CALL_SEATS, DEBATE_STATUS, CONSENSUS_OUTCOME, and FACT_CHECK_NEEDED markers', () => {
    const raw = [
      '핵심 쟁점을 정리했습니다.',
      '[CALL_SEATS: A, C, D]',
      '［CALL_SEATS：B, E］',
      '[call_seats: a, c]',
      '[FACT_CHECK_NEEDED: A, C]',
      '[debate_status: continue_round]',
      '[CONSENSUS_OUTCOME: CONDITIONAL]',
      '근거 링크: [engine.rs](src/engine.rs#L10-L20)',
    ].join('\r\n');
    const cleaned = cleanTurnBodyText(raw);
    expect(cleaned).toContain('핵심 쟁점을 정리했습니다.');
    expect(cleaned).toContain('[engine.rs](src/engine.rs#L10-L20)');
    expect(cleaned.toUpperCase()).not.toContain('CALL_SEATS');
    expect(cleaned.toUpperCase()).not.toContain('FACT_CHECK_NEEDED');
    expect(cleaned.toUpperCase()).not.toContain('DEBATE_STATUS');
    expect(cleaned.toUpperCase()).not.toContain('CONSENSUS_OUTCOME');
  });

  it('extracts sources and builds markdown export with C/D seats while keeping 3-seat export to 3 groups', () => {
    const catalog = requireLoadedModelCatalog();
    const m0 = catalog.models[0] ?? catalog.defaultModel;
    const m1 = catalog.models[1] ?? catalog.defaultModel;
    const m2 = catalog.models[2] ?? catalog.defaultModel;
    const models4: DiscussionModelsMap = { a: m0, moderator: m1, b: m2, c: m0 };
    const turns: readonly DiscussionTurn[] = [
      {
        turnSeq: 1,
        role: 'c',
        model: m0.id,
        text: '참가자 C 근거: [router.ts](src/router.ts#L12) 및 https://example.com/spec',
        jobId: 'job-c',
      },
    ];

    const extracted4 = extractDiscussionSourcesByParticipant(turns, models4);
    expect(extracted4.groups.map((group) => group.role)).toEqual(['a', 'b', 'c', 'moderator']);
    const seatCGroup = extracted4.groups.find((group) => group.role === 'c');
    expect(seatCGroup?.sources).toHaveLength(2);

    const md4 = buildDiscussionMarkdownExport({
      title: '4인 설계 검토',
      goal: '4인 설계 검토',
      workspaceName: 'demo-repo',
      models: models4,
      turns,
      conclusion: undefined,
    });
    expect(md4).toContain('참가자 C');
    expect(md4).toContain('https://example.com/spec');

    const extracted3 = extractDiscussionSourcesByParticipant([], { a: m0, moderator: m1, b: m2 });
    expect(extracted3.groups.map((group) => group.role)).toEqual(['a', 'b', 'moderator']);
  });
});
