import { decodeArray, enumOf, expectArray, expectBoolean, expectInteger, expectNonEmptyString, expectNullable, expectNumber, expectOptionalField, expectRecord, expectString, field, nonNegativeInt, nullableField, requireField } from '../../../shared/decode';
import { parseWorkspaceId } from '../../../shared/ids';
import { decodeAgentProfile } from '../profileDecoders';
import { WORKSPACE_SKILL_SCOPES } from './enumVocab';
import type { ClientSkillItem, CreateProfileResponse, DaemonLogFileSnapshot, DaemonLogsResponse, DaemonTraceEvent, DaemonTraceSnapshot, RetireProfileResponse, SkillPackageItem, SkillPackagesResponse, WorkspaceSkillMetadata, WorkspaceSkillsResponse } from '../types';

function decodeWorkspaceSkillMetadata(value: unknown, path: string): WorkspaceSkillMetadata {
  const rec = expectRecord(value, path);
  const relativeId = field(rec, 'relativeId', path, expectNonEmptyString);
  return {
    name: field(rec, 'name', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    scope: field(rec, 'scope', path, enumOf(WORKSPACE_SKILL_SCOPES)),
    relativeId,
    identifier: relativeId,
  };
}

export function decodeWorkspaceSkillsResponse(value: unknown): WorkspaceSkillsResponse {
  const path = 'mixed.workspaceSkills';
  const rec = expectRecord(value, path);
  const rawWsId = requireField(rec, 'workspaceId', path);
  const workspaceId = expectNullable(rawWsId, `${path}.workspaceId`, parseWorkspaceId,
  );
  const rawSkills = field(rec, 'skills', path, expectArray);
  const truncated = field(rec, 'truncated', path, expectBoolean);
  return {
    workspaceId,
    skills: decodeArray(rawSkills, `${path}.skills`, decodeWorkspaceSkillMetadata),
    truncated,
  };
}

function decodeDaemonLogFileSnapshot(value: unknown, path: string): DaemonLogFileSnapshot {
  const rec = expectRecord(value, path);
  return {
    service: field(rec, 'service', path, expectNonEmptyString),
    logPath: field(rec, 'log_path', path, expectString),
    available: field(rec, 'available', path, expectBoolean),
    sizeBytes: field(rec, 'size_bytes', path, nonNegativeInt),
    lines: decodeArray(
      field(rec, 'lines', path, expectArray),
      `${path}.lines`,
      expectString,
    ),
  };
}

function decodeDaemonTraceEvent(value: unknown, path: string): DaemonTraceEvent {
  const rec = expectRecord(value, path);
  return {
    name: field(rec, 'name', path, expectString),
    startMs: field(rec, 'start_ms', path, expectNumber),
    durationMs: field(rec, 'duration_ms', path, expectNumber),
    status: field(rec, 'status', path, expectString),
    httpStatus: nullableField(rec, 'http_status', path, expectInteger),
    error: nullableField(rec, 'error', path, expectString),
  };
}

function decodeDaemonTraceSnapshot(value: unknown, path: string): DaemonTraceSnapshot {
  const rec = expectRecord(value, path);
  return {
    traceId: field(rec, 'trace_id', path, expectNonEmptyString),
    elapsedMs: field(rec, 'elapsed_ms', path, expectNumber),
    bffHttpStatus: field(rec, 'bff_http_status', path, expectInteger),
    events: decodeArray(
      field(rec, 'events', path, expectArray),
      `${path}.events`,
      decodeDaemonTraceEvent,
    ),
  };
}

export function decodeDaemonLogsResponse(value: unknown): DaemonLogsResponse {
  const path = 'diagnostics.daemonLogs';
  const rec = expectRecord(value, path);
  return {
    logDirectory: field(rec, 'log_directory', path, expectString),
    services: decodeArray(
      field(rec, 'services', path, expectArray),
      `${path}.services`,
      decodeDaemonLogFileSnapshot,
    ),
    recentTraces: decodeArray(
      field(rec, 'recent_traces', path, expectArray),
      `${path}.recent_traces`,
      decodeDaemonTraceSnapshot,
    ),
  };
}

const CLIENT_SKILL_KINDS = ['codex', 'antigravity'] as const;

function decodeClientSkillItem(value: unknown, path: string): ClientSkillItem {
  const rec = expectRecord(value, path);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    name: field(rec, 'name', path, expectNonEmptyString),
    client: field(rec, 'client', path, enumOf(CLIENT_SKILL_KINDS)),
    description: field(rec, 'description', path, expectString),
    sourcePath: field(rec, 'source_path', path, expectString),
  };
}

function decodeSkillPackageItem(value: unknown, path: string): SkillPackageItem {
  const rec = expectRecord(value, path);
  return {
    packageId: field(rec, 'package_id', path, expectNonEmptyString),
    displayName: field(rec, 'display_name', path, expectNonEmptyString),
    description: field(rec, 'description', path, expectString),
    skillIds: decodeArray(
      field(rec, 'skill_ids', path, expectArray),
      `${path}.skill_ids`,
      expectString,
    ),
    updatedAtMs: field(rec, 'updated_at_ms', path, nonNegativeInt),
  };
}

export function decodeSkillPackagesResponse(value: unknown): SkillPackagesResponse {
  const path = 'console.skillPackages';
  const rec = expectRecord(value, path);
  return {
    packages: decodeArray(
      field(rec, 'packages', path, expectArray),
      `${path}.packages`,
      decodeSkillPackageItem,
    ),
    storageDbPath: expectOptionalField(rec, 'storage_db_path', path, expectString),
    codexSkillsPath: expectOptionalField(rec, 'codex_skills_path', path, expectString),
    antigravitySkillsPath: expectOptionalField(rec, 'antigravity_skills_path', path, expectString),
    codexSkills: expectOptionalField(rec, 'codex_skills', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeClientSkillItem),
    ),
    antigravitySkills: expectOptionalField(rec, 'antigravity_skills', path, (inner, innerPath) =>
      decodeArray(expectArray(inner, innerPath), innerPath, decodeClientSkillItem),
    ),
  };
}

export function decodeCreateProfileResponse(value: unknown): CreateProfileResponse {
  const path = 'orchestration.createProfile';
  const rec = expectRecord(value, path);
  return {
    profile: field(rec, 'profile', path, decodeAgentProfile),
    created: field(rec, 'created', path, expectBoolean),
  };
}

export function decodeRetireProfileResponse(value: unknown): RetireProfileResponse {
  const path = 'orchestration.retireProfile';
  const rec = expectRecord(value, path);
  return {
    profile: field(rec, 'profile', path, decodeAgentProfile),
  };
}
