// Domain decoders (consoleAuxDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectNumber, expectOptionalField, expectRecord, expectString, requireField } from '../../../shared/decode';
import { parseWorkspaceId } from '../../../shared/ids';
import { decodeAgentProfile } from '../profileDecoders';
import { WORKSPACE_SKILL_SCOPES } from './enumVocab';
import type { ClientSkillItem, CreateProfileResponse, DaemonLogFileSnapshot, DaemonLogsResponse, DaemonTraceEvent, DaemonTraceSnapshot, RetireProfileResponse, SkillPackageItem, SkillPackagesResponse, WorkspaceSkillMetadata, WorkspaceSkillsResponse } from '../types';

function decodeWorkspaceSkillMetadata(value: unknown, path: string): WorkspaceSkillMetadata {
  const rec = expectRecord(value, path);
  const relativeId = expectNonEmptyString(
    requireField(rec, 'relativeId', path),
    `${path}.relativeId`,
  );
  return {
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    scope: expectEnum(requireField(rec, 'scope', path), `${path}.scope`, WORKSPACE_SKILL_SCOPES),
    relativeId,
    identifier: relativeId,
  };
}

export function decodeWorkspaceSkillsResponse(value: unknown): WorkspaceSkillsResponse {
  const path = 'mixed.workspaceSkills';
  const rec = expectRecord(value, path);
  const rawWsId = requireField(rec, 'workspaceId', path);
  const workspaceId = expectNullable(rawWsId, `${path}.workspaceId`, (v, p) =>
    parseWorkspaceId(v, p),
  );
  const rawSkills = expectArray(requireField(rec, 'skills', path), `${path}.skills`);
  const truncated = expectBoolean(requireField(rec, 'truncated', path), `${path}.truncated`);
  return {
    workspaceId,
    skills: decodeArray(rawSkills, `${path}.skills`, decodeWorkspaceSkillMetadata),
    truncated,
  };
}

function decodeDaemonLogFileSnapshot(value: unknown, path: string): DaemonLogFileSnapshot {
  const rec = expectRecord(value, path);
  return {
    service: expectNonEmptyString(requireField(rec, 'service', path), `${path}.service`),
    logPath: expectString(requireField(rec, 'log_path', path), `${path}.log_path`),
    available: expectBoolean(requireField(rec, 'available', path), `${path}.available`),
    sizeBytes: expectInteger(requireField(rec, 'size_bytes', path), `${path}.size_bytes`, {
      min: 0,
    }),
    lines: decodeArray(
      expectArray(requireField(rec, 'lines', path), `${path}.lines`),
      `${path}.lines`,
      expectString,
    ),
  };
}

function decodeDaemonTraceEvent(value: unknown, path: string): DaemonTraceEvent {
  const rec = expectRecord(value, path);
  return {
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    startMs: expectNumber(requireField(rec, 'start_ms', path), `${path}.start_ms`),
    durationMs: expectNumber(requireField(rec, 'duration_ms', path), `${path}.duration_ms`),
    status: expectString(requireField(rec, 'status', path), `${path}.status`),
    httpStatus: expectNullable(
      requireField(rec, 'http_status', path),
      `${path}.http_status`,
      (v, p) => expectInteger(v, p),
    ),
    error: expectNullable(requireField(rec, 'error', path), `${path}.error`, expectString),
  };
}

function decodeDaemonTraceSnapshot(value: unknown, path: string): DaemonTraceSnapshot {
  const rec = expectRecord(value, path);
  return {
    traceId: expectNonEmptyString(requireField(rec, 'trace_id', path), `${path}.trace_id`),
    elapsedMs: expectNumber(requireField(rec, 'elapsed_ms', path), `${path}.elapsed_ms`),
    bffHttpStatus: expectInteger(
      requireField(rec, 'bff_http_status', path),
      `${path}.bff_http_status`,
    ),
    events: decodeArray(
      expectArray(requireField(rec, 'events', path), `${path}.events`),
      `${path}.events`,
      decodeDaemonTraceEvent,
    ),
  };
}

export function decodeDaemonLogsResponse(value: unknown): DaemonLogsResponse {
  const path = 'diagnostics.daemonLogs';
  const rec = expectRecord(value, path);
  return {
    logDirectory: expectString(requireField(rec, 'log_directory', path), `${path}.log_directory`),
    services: decodeArray(
      expectArray(requireField(rec, 'services', path), `${path}.services`),
      `${path}.services`,
      decodeDaemonLogFileSnapshot,
    ),
    recentTraces: decodeArray(
      expectArray(requireField(rec, 'recent_traces', path), `${path}.recent_traces`),
      `${path}.recent_traces`,
      decodeDaemonTraceSnapshot,
    ),
  };
}

const CLIENT_SKILL_KINDS = ['codex', 'antigravity'] as const;

function decodeClientSkillItem(value: unknown, path: string): ClientSkillItem {
  const rec = expectRecord(value, path);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    name: expectNonEmptyString(requireField(rec, 'name', path), `${path}.name`),
    client: expectEnum(requireField(rec, 'client', path), `${path}.client`, CLIENT_SKILL_KINDS),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    sourcePath: expectString(requireField(rec, 'source_path', path), `${path}.source_path`),
  };
}

function decodeSkillPackageItem(value: unknown, path: string): SkillPackageItem {
  const rec = expectRecord(value, path);
  return {
    packageId: expectNonEmptyString(
      requireField(rec, 'package_id', path),
      `${path}.package_id`,
    ),
    displayName: expectNonEmptyString(
      requireField(rec, 'display_name', path),
      `${path}.display_name`,
    ),
    description: expectString(requireField(rec, 'description', path), `${path}.description`),
    skillIds: decodeArray(
      expectArray(requireField(rec, 'skill_ids', path), `${path}.skill_ids`),
      `${path}.skill_ids`,
      expectString,
    ),
    updatedAtMs: expectInteger(
      requireField(rec, 'updated_at_ms', path),
      `${path}.updated_at_ms`,
      { min: 0 },
    ),
  };
}

export function decodeSkillPackagesResponse(value: unknown): SkillPackagesResponse {
  const path = 'console.skillPackages';
  const rec = expectRecord(value, path);
  return {
    packages: decodeArray(
      expectArray(requireField(rec, 'packages', path), `${path}.packages`),
      `${path}.packages`,
      decodeSkillPackageItem,
    ),
    storageDbPath: expectOptionalField(rec, 'storage_db_path', path, expectString),
    codexSkillsPath: expectOptionalField(rec, 'codex_skills_path', path, expectString),
    antigravitySkillsPath: expectOptionalField(
      rec,
      'antigravity_skills_path',
      path,
      expectString,
    ),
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
    profile: decodeAgentProfile(requireField(rec, 'profile', path), `${path}.profile`),
    created: expectBoolean(requireField(rec, 'created', path), `${path}.created`),
  };
}

export function decodeRetireProfileResponse(value: unknown): RetireProfileResponse {
  const path = 'orchestration.retireProfile';
  const rec = expectRecord(value, path);
  return {
    profile: decodeAgentProfile(requireField(rec, 'profile', path), `${path}.profile`),
  };
}
