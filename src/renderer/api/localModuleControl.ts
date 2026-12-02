import { i18n } from '../i18n';
import { decodeLocalModuleRestartResult, decodeLocalModuleStatuses, type LocalModuleId, type LocalModuleRestartResult, type LocalModuleStatus } from '../../shared/localModules';

export async function fetchLocalModules(): Promise<readonly LocalModuleStatus[]> {
  const bridge = window.heterarchyDesktop;
  if (bridge?.getLocalModules === undefined) throw new Error(i18n.t('admin.moduleRestart.bridgeOutdated'));
  return decodeLocalModuleStatuses(await bridge.getLocalModules());
}

export async function restartLocalModule(module: LocalModuleId): Promise<LocalModuleRestartResult> {
  const bridge = window.heterarchyDesktop;
  if (bridge?.restartLocalModule === undefined) throw new Error(i18n.t('admin.moduleRestart.bridgeUnavailable'));
  return decodeLocalModuleRestartResult(await bridge.restartLocalModule(module));
}
