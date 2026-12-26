import type { DagRunRoleKindValue } from '../types/uiModels';
import type { WorkbenchRoleBucket } from './workbenchTypes';

export const ROLE_TO_BUCKET: Readonly<Record<DagRunRoleKindValue, WorkbenchRoleBucket>> = {
  RESEARCHER: 'RESEARCHER',
  COORDINATOR: 'COORDINATOR',
  WORKER: 'WORKER',
  HELPER: 'WORKER',
  REVIEWER: 'REVIEWER',
  VERIFIER: 'VERIFIER',
  MONITOR: 'VERIFIER',
  SYNTHESIZER: 'SYNTHESIZER',
};

export const ROLE_LABEL_KEYS = {
  COORDINATOR: 'dag.workbench.roleCoordinator',
  RESEARCHER: 'dag.workbench.roleResearcher',
  WORKER: 'dag.workbench.roleWorker',
  REVIEWER: 'dag.workbench.roleReviewer',
  VERIFIER: 'dag.workbench.roleVerifier',
  SYNTHESIZER: 'dag.workbench.roleSynthesizer',
} as const satisfies Readonly<Record<WorkbenchRoleBucket, string>>;
