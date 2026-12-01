import { decodeLocalModuleRestartResult, decodeLocalModuleStatuses, type LocalModuleId, type LocalModuleRestartResult, type LocalModuleStatus } from '../../shared/localModules';

export async function fetchLocalModules(): Promise<readonly LocalModuleStatus[]> {
  const bridge = window.heterarchyDesktop;
  if (bridge?.getLocalModules === undefined) throw new Error('데스크톱 앱을 최신 버전으로 다시 열면 모듈을 재기동할 수 있습니다.');
  return decodeLocalModuleStatuses(await bridge.getLocalModules());
}

export async function restartLocalModule(module: LocalModuleId): Promise<LocalModuleRestartResult> {
  const bridge = window.heterarchyDesktop;
  if (bridge?.restartLocalModule === undefined) throw new Error('데스크톱 재기동 기능을 사용할 수 없습니다.');
  return decodeLocalModuleRestartResult(await bridge.restartLocalModule(module));
}
