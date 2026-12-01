import { decodeArray, expectBoolean, expectEnum, expectInteger, expectNullable, expectRecord, expectString, requireField } from './decode';

export const LOCAL_MODULE_IDS = ['gateway', 'forge', 'orchestration', 'runner'] as const;
export type LocalModuleId = (typeof LOCAL_MODULE_IDS)[number];
export const LOCAL_MODULE_LABELS: Readonly<Record<LocalModuleId, string>> = {
  gateway: 'Gateway', forge: 'Forge', orchestration: 'Orchestration', runner: 'Runner',
};
export const LOCAL_MODULE_CHANNELS = {
  STATUS: 'heterarchy:local-modules:status',
  RESTART: 'heterarchy:local-modules:restart',
} as const;

export interface LocalModuleStatus {
  readonly module: LocalModuleId;
  readonly available: boolean;
  readonly healthy: boolean;
  readonly restarting: boolean;
  readonly pid: number | null;
  readonly reason: string;
}

export interface LocalModuleRestartResult {
  readonly module: LocalModuleId;
  readonly outcome: 'restarted' | 'cancelled' | 'failed';
  readonly message: string;
}

export function decodeLocalModuleId(value: unknown): LocalModuleId {
  return expectEnum(value, 'localModule', LOCAL_MODULE_IDS);
}

export function decodeLocalModuleStatuses(value: unknown): readonly LocalModuleStatus[] {
  return decodeArray(value, 'localModules', (item, path) => {
    const record = expectRecord(item, path);
    return {
      module: decodeLocalModuleId(requireField(record, 'module', path)),
      available: expectBoolean(requireField(record, 'available', path), `${path}.available`),
      healthy: expectBoolean(requireField(record, 'healthy', path), `${path}.healthy`),
      restarting: expectBoolean(requireField(record, 'restarting', path), `${path}.restarting`),
      pid: expectNullable(requireField(record, 'pid', path), `${path}.pid`,
        (pid, pidPath) => expectInteger(pid, pidPath, { min: 1 })),
      reason: expectString(requireField(record, 'reason', path), `${path}.reason`),
    };
  });
}

export function decodeLocalModuleRestartResult(value: unknown): LocalModuleRestartResult {
  const record = expectRecord(value, 'localModuleRestart');
  return {
    module: decodeLocalModuleId(record.module),
    outcome: expectEnum(record.outcome, 'localModuleRestart.outcome', ['restarted', 'cancelled', 'failed']),
    message: expectString(record.message, 'localModuleRestart.message'),
  };
}
